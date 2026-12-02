import { resolveScheduleCancellationTiers, type CancellationPolicyTier, type TourCancellationTiersConfig } from "shared";
import { BookingWorkflow } from "./booking-workflow";
import { calculateBookingTourPrice } from "./helpers/booking-tour-price";
import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import type { BookingCancellationMeta, BookingPayload } from "shared";
import { BOOKING_EXTRAS, applyDiscount, isValidCitizenId, isValidEmail, isValidVietnamesePhone, membershipDiscount, membershipPrice, voucherAudienceAllows, voucherAudienceLabel } from "shared";
import {
  customerCrewBooking,
  formatCurrency,
  mergeBookingNote,
  priceBookingExtras,
  sendBookingNotification,
} from "./helpers";
import { MembershipService } from "../membership/membership.service";
import { maxBookingPoints, MEMBERSHIP_POINTS_POLICY } from 'shared';
import { holdBookingPoints, settleBookingPoints, lockWallet, reconcileWallet } from '../membership/helpers/membership.wallet';
import { getAccountUserId } from "../../common/auth/account-user";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { MailService } from "../../infrastructure/mail/mail.service";

export const BOOKING_PAYMENT_TIMEOUT_MINUTES = 15;

@Injectable()
export class BookingsService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(BookingsService.name);
    private sweepIntervalRef?: NodeJS.Timeout;

    constructor(
        private readonly prisma: PrismaService,
        private readonly mailService: MailService,
        private readonly membership: MembershipService,
    ) { }

    onModuleInit() {
        void this.cancelExpiredPendingBookings();
        this.sweepIntervalRef = setInterval(() => {
            void this.cancelExpiredPendingBookings();
        }, 60_000);
    }

    onModuleDestroy() {
        if (this.sweepIntervalRef) {
            clearInterval(this.sweepIntervalRef);
        }
    }

    /**
     * Tự động quét và hủy các đơn hàng chờ thanh toán (pending) quá hạn 15 phút hoặc đợt khởi hành đã đến/qua ngày
     */
    async cancelExpiredPendingBookings(olderThanMinutes = BOOKING_PAYMENT_TIMEOUT_MINUTES): Promise<number> {
        await new BookingWorkflow(this.prisma, this.mailService).expireHolds().catch(error => this.logger.error(error));
        const threshold = new Date(Date.now() - olderThanMinutes * 60 * 1000);
        const now = new Date();

        try {
            const expiredBookings = await this.prisma.bookings.findMany({
                where: {
                    status: 'pending',
                    OR: [
                        { created_at: { lte: threshold } },
                        { tour_schedules: { start_date: { lte: now } } },
                    ],
                },
                include: {
                    tour_schedules: {
                        select: {
                            tour_schedule_id: true,
                            start_date: true,
                            booked_count: true,
                            tours: {
                                select: {
                                    name: true,
                                },
                            },
                        },
                    },
                },
                take: 100,
            });

            if (!expiredBookings.length) return 0;

            let cancelledCount = 0;

            for (const b of expiredBookings) {
                const totalGuests = (b.adult_count || 0) + (b.child_count || 0) + (b.infant_count || 0);
                const isDeparted = b.tour_schedules && b.tour_schedules.start_date <= now;
                const cancelMeta: BookingCancellationMeta = {
                    ...((b.cancellation_meta as object) || {}),
                    seatsReleased: true,
                    benefitsReleased: true,
                    type: isDeparted ? 'expired_departure' : 'expired_15m',
                    actor: 'Hệ thống tự động',
                    title: isDeparted
                        ? 'Tự động hủy đơn do chưa thanh toán trước giờ khởi hành'
                        : 'Hủy tự động do hết hạn thanh toán (quá 15 phút)',
                    reason: isDeparted
                        ? 'Hệ thống tự động hủy đơn giữ chỗ do chưa thanh toán trước thời điểm khởi hành.'
                        : `Hệ thống tự động hủy đơn do quá thời hạn thanh toán ${olderThanMinutes} phút.`,
                    cancelledAt: new Date().toISOString(),
                    time: new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
                };

                try {
                    await this.prisma.$transaction(async (tx) => {
                        const updated = await tx.bookings.updateMany({
                            where: { booking_id: b.booking_id, status: 'pending' },
                            data: {
                                status: 'cancelled',
                                cancellation_meta: cancelMeta as any,
                            },
                        });

                        if (updated.count !== 1) return;
                        await settleBookingPoints(tx, b, false);

                        // Giảm booked_count trên schedule để nhả chỗ cho khách khác
                        if (totalGuests > 0 && b.tour_schedule_id) {
                            const released = await tx.tour_schedules.updateMany({ where: { tour_schedule_id: b.tour_schedule_id, booked_count: { gte: totalGuests } }, data: { booked_count: { decrement: totalGuests } } });
                            if (released.count !== 1) throw new BadRequestException("Số chỗ không khớp, cần đối soát.");
                        }

                        // Hoàn trả voucher nếu có
                        if (b.voucher_id) {
                            await tx.vouchers.updateMany({
                                where: { voucher_id: b.voucher_id, used_count: { gt: 0 } },
                                data: { used_count: { decrement: 1 } },
                            });
                        }

                        // Hoàn trả ưu đãi đợt khởi hành nếu có
                        if (b.tour_schedule_id && (b.membership_snapshot as any)?.promoType === 'schedule_promotion') {
                            const promoGuests = (b.adult_count || 0) + (b.child_count || 0);
                            if (promoGuests > 0) {
                                await tx.schedule_promotions.updateMany({
                                    where: { tour_schedule_id: b.tour_schedule_id, used_slots: { gt: 0 } },
                                    data: { used_slots: { decrement: promoGuests } },
                                });
                            }
                        }

                        // Đánh dấu payment pending thành expired
                        await tx.payments.updateMany({
                            where: { booking_id: b.booking_id, status: 'pending' },
                            data: { status: 'expired' },
                        });

                        // Gửi thông báo đến trang Thông báo trong tài khoản của khách
                        await sendBookingNotification(tx, {
                            type: isDeparted ? 'departed_cancelled' : 'timeout_cancelled',
                            userId: b.user_id,
                            bookingId: b.booking_id,
                            tourName: b.tour_schedules?.tours?.name || 'Tour',
                        });

                        cancelledCount++;
                    });
                } catch (err) {
                    this.logger.error(`Lỗi khi tự động hủy booking #${b.booking_id}: ${err instanceof Error ? err.message : err}`);
                }
            }

            if (cancelledCount > 0) {
                this.logger.log(`Đã tự động hủy ${cancelledCount} đơn đặt tour pending quá hạn 15 phút / quá giờ khởi hành.`);
            }

            return cancelledCount;
        } catch (error) {
            this.logger.error(`Lỗi trong cancelExpiredPendingBookings: ${error instanceof Error ? error.message : error}`);
            return 0;
        }
    }
    getExtraServices() {
        return BOOKING_EXTRAS;
    }
    async customerForStaff(userId: number) {
        const user = await this.prisma.users.findUnique({ where: { user_id: userId }, select: { full_name: true, phone: true, accounts: { select: { email: true, status: true } } } });
        if (!user || user.accounts.status !== 1) throw new NotFoundException('Không tìm thấy khách hàng đang hoạt động.');
        return { full_name: user.full_name, phone: user.phone, email: user.accounts.email };
    }
    async createForCustomer(userId: number, dto: BookingPayload) {
        await this.customerForStaff(userId);
        return this.createBooking({ ...dto, user_id: userId });
    }
    async createForAccount(accountId: number, dto: BookingPayload) {
        return this.createBooking({ ...dto, user_id: await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng.") });
    }
    async listForAccount(accountId: number) { return this.getMyBookings(await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng.")); }
    async statsForAccount(accountId: number) { return this.getBookingStats(await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng.")); }
    async detailForAccount(id: number, accountId: number) { return this.getBookingDetail(id, await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng.")); }
    async cancelForAccount(id: number, accountId: number, dto?: any) { return this.requestCancel(id, await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng."), dto); }

    async checkScheduleConflictsForAccount(
        accountId: number | undefined,
        tourScheduleId: number,
        travelers: Array<{ fullName: string; idNumber?: string }>,
    ) {
        let currentUserId: number | undefined = undefined;
        if (accountId) {
            try {
                currentUserId = await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng.");
            } catch {
                currentUserId = undefined;
            }
        }
        return this.checkScheduleConflicts(tourScheduleId, travelers, currentUserId);
    }

    async checkScheduleConflicts(
        tourScheduleId: number,
        travelers: Array<{ fullName: string; idNumber?: string }>,
        currentUserId?: number,
    ) {
        if (!tourScheduleId || !Array.isArray(travelers) || travelers.length === 0) {
            return { hasConflict: false, conflicts: [] };
        }
        const currentSchedule = await this.prisma.tour_schedules.findUnique({
            where: { tour_schedule_id: tourScheduleId },
            include: { tours: { select: { name: true, duration_days: true } } },
        });
        if (!currentSchedule || !currentSchedule.start_date) {
            return { hasConflict: false, conflicts: [] };
        }

        const currentStart = new Date(currentSchedule.start_date);
        const durationDays = currentSchedule.tours?.duration_days || 1;
        const currentEnd = currentSchedule.end_date
            ? new Date(currentSchedule.end_date)
            : new Date(currentStart.getTime() + Math.max(durationDays - 1, 0) * 86400000);

        const idMap = new Map<string, string>();
        for (const t of travelers) {
            if (t?.idNumber && typeof t.idNumber === 'string') {
                const clean = t.idNumber.trim();
                if (clean) idMap.set(clean, t.fullName?.trim() || 'Hành khách');
            }
        }
        const idNumbers = Array.from(idMap.keys());
        if (idNumbers.length === 0) {
            return { hasConflict: false, conflicts: [] };
        }

        const existingRecords = await this.prisma.booking_travelers.findMany({
            where: {
                id_number: { in: idNumbers },
                bookings: {
                    status: { notIn: ['cancelled', 'rejected'] },
                    tour_schedule_id: { not: tourScheduleId },
                },
            },
            include: {
                bookings: {
                    include: {
                        tour_schedules: {
                            include: {
                                departure_location: true,
                                tour_schedule_transports: {
                                    include: { transports: true },
                                    take: 1,
                                },
                                tours: {
                                    select: {
                                        tour_id: true,
                                        code: true,
                                        name: true,
                                        duration_days: true,
                                        duration_nights: true,
                                        tour_type: true,
                                        rating_avg: true,
                                        rating_count: true,
                                        tour_destinations: {
                                            include: { locations: true },
                                            orderBy: { visit_order: 'asc' },
                                            take: 1,
                                        },
                                        tour_images: {
                                            orderBy: [{ is_cover: 'desc' }, { sort_order: 'asc' }],
                                            take: 1,
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        });

        const conflicts: Array<{
            travelerName: string;
            gender?: string | null;
            birthday?: Date | string | null;
            idNumber: string;
            tourName: string;
            startDate: string;
            endDate: string;
            bookingId: number;
            tourCode?: string;
            destinationName?: string;
            tourType?: string;
            durationDays?: number;
            durationNights?: number;
            transportName?: string;
            imageUrl?: string;
            ratingAvg?: number;
            ratingCount?: number;
            price?: number;
            isSameAccount?: boolean;
        }> = [];
        const seen = new Set<string>();

        const toVnDateStr = (date: Date) => {
            const d = new Date(date);
            const day = String(d.getDate()).padStart(2, '0');
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const year = d.getFullYear();
            return `${day}/${month}/${year}`;
        };

        const curS = currentStart.toISOString().slice(0, 10);
        const curE = currentEnd.toISOString().slice(0, 10);

        for (const record of existingRecords) {
            const schedule = record.bookings?.tour_schedules;
            if (!schedule || !schedule.start_date) continue;

            const oldStart = new Date(schedule.start_date);
            const oldDays = schedule.tours?.duration_days || 1;
            const oldEnd = schedule.end_date
                ? new Date(schedule.end_date)
                : new Date(oldStart.getTime() + Math.max(oldDays - 1, 0) * 86400000);

            const oldS = oldStart.toISOString().slice(0, 10);
            const oldE = oldEnd.toISOString().slice(0, 10);

            if (curS <= oldE && oldS <= curE) {
                const key = `${record.id_number}_${record.booking_id}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    const tour = schedule.tours;
                    const destinationName =
                        tour?.tour_destinations?.[0]?.locations?.name ||
                        schedule.departure_location?.name ||
                        undefined;
                    const imageUrl =
                        schedule.cover_image_url ||
                        tour?.tour_images?.[0]?.image_url ||
                        undefined;
                    const transportName =
                        schedule.tour_schedule_transports?.[0]?.transports?.name ||
                        undefined;

                    const isSameAccount = Boolean(
                        currentUserId && record.bookings?.user_id === currentUserId,
                    );

                    conflicts.push({
                        travelerName: record.full_name || idMap.get(record.id_number!) || 'Hành khách',
                        gender: isSameAccount ? record.gender || null : null,
                        birthday: isSameAccount && record.dob ? toVnDateStr(record.dob) : null,
                        idNumber: record.id_number!,
                        tourName: tour?.name || 'Tour đã đặt',
                        startDate: toVnDateStr(oldStart),
                        endDate: toVnDateStr(oldEnd),
                        bookingId: isSameAccount ? record.booking_id : 0,
                        tourCode: isSameAccount ? tour?.code : undefined,
                        destinationName,
                        tourType: tour?.tour_type || undefined,
                        durationDays: tour?.duration_days ?? oldDays,
                        durationNights: tour?.duration_nights ?? Math.max(0, oldDays - 1),
                        transportName,
                        imageUrl,
                        ratingAvg: tour?.rating_avg ? Number(tour.rating_avg) : undefined,
                        ratingCount: tour?.rating_count ?? undefined,
                        price: isSameAccount && schedule.price ? Number(schedule.price) : undefined,
                        isSameAccount,
                    });
                }
            }
        }

        return {
            hasConflict: conflicts.length > 0,
            conflicts,
        };
    }

    async createBooking(dto: any) {
        const requestedPoints = dto.points_to_use ?? 0;
        if (!Number.isSafeInteger(requestedPoints) || requestedPoints < 0 || requestedPoints > 2_147_483_647) throw new BadRequestException('Số điểm sử dụng không hợp lệ.');
        if (!Number.isInteger(dto.tour_schedule_id) || dto.tour_schedule_id < 1 ||
            !Number.isInteger(dto.adult_count) || dto.adult_count < 1 ||
            !Number.isInteger(dto.child_count) || dto.child_count < 0 ||
            !Number.isInteger(dto.infant_count) || dto.infant_count < 0) {
            throw new BadRequestException("Số lượng hành khách không hợp lệ.");
        }
        if ([dto.contact_name, dto.contact_phone, dto.contact_email].some(value => typeof value !== "string" || !value.trim())) {
            throw new BadRequestException("Vui lòng điền đầy đủ thông tin liên hệ.");
        }
        if (!isValidVietnamesePhone(dto.contact_phone)) {
            throw new BadRequestException("Số điện thoại không đúng định dạng (VD: 0912345678).");
        }
        if (!isValidEmail(dto.contact_email)) {
            throw new BadRequestException("Email không đúng định dạng (VD: example@domain.com).");
        }
        if (dto.contact_id_card && !isValidCitizenId(dto.contact_id_card)) {
            throw new BadRequestException("Số căn cước công dân người liên hệ phải gồm 9 hoặc 12 chữ số.");
        }
        if (dto.payment_method !== "vnpay")
            throw new BadRequestException("Phương thức thanh toán chưa được hỗ trợ.");
        if (!Array.isArray(dto.travelers))
            throw new BadRequestException("Danh sách hành khách không hợp lệ.");
        if (dto.travelers.length !== dto.adult_count + dto.child_count + dto.infant_count ||
            ["adult", "child", "infant"].some(type => dto.travelers.filter((t: any) => t.type === type).length !== dto[`${type}_count`])) {
            throw new BadRequestException("Danh sách hành khách phải khớp số lượng từng loại khách.");
        }
        for (const traveler of dto.travelers) {
            if (!["male", "female"].includes(traveler.gender) || !["adult", "child", "infant"].includes(traveler.type) || typeof traveler.fullName !== "string") {
                throw new BadRequestException("Thông tin hành khách không hợp lệ.");
            }
            if (traveler.birthday && (!/^\d{4}-\d{2}-\d{2}$/.test(traveler.birthday) ||
                Number.isNaN(Date.parse(traveler.birthday)) || new Date(traveler.birthday).toISOString().slice(0, 10) !== traveler.birthday || new Date(traveler.birthday) > new Date())) {
                throw new BadRequestException("Ngày sinh không hợp lệ.");
            }
            if (traveler.idNumber && !isValidCitizenId(traveler.idNumber)) {
                throw new BadRequestException(`Số căn cước công dân của "${traveler.fullName || 'hành khách'}" phải gồm 9 hoặc 12 chữ số.`);
            }
        }

        // Kiểm tra xung đột lịch trình nếu chưa được xác nhận bởi người dùng
        const conflictCheck = await this.checkScheduleConflicts(
            dto.tour_schedule_id,
            dto.travelers.map((t: any, idx: number) => ({
                fullName: t.fullName,
                idNumber: t.idNumber || (idx === 0 ? dto.contact_id_card : undefined),
            })),
            dto.user_id,
        );
        if (conflictCheck.hasConflict && !dto.confirmed_schedule_conflict) {
            const first = conflictCheck.conflicts[0];
            throw new BadRequestException({
                message: `Hành khách ${first.travelerName} (CCCD: ${first.idNumber}) hiện đang có tour "${first.tourName}" đi từ ${first.startDate} đến ${first.endDate}. Vui lòng xác nhận trước khi tiếp tục đặt tour.`,
                hasConflict: true,
                conflicts: conflictCheck.conflicts,
            });
        }
        const member = await this.membership.syncUser(dto.user_id);
        const booking = await this.prisma.$transaction(async (tx: any) => {
            await tx.$queryRaw`SELECT tour_schedule_id FROM tour_schedules WHERE tour_schedule_id = ${dto.tour_schedule_id} FOR UPDATE`;
            // Acquire the wallet lock before checking availability; all reservations share it.
            let availablePoints = 0;
            if (requestedPoints) {
                await lockWallet(tx, dto.user_id);
                availablePoints = (await reconcileWallet(tx, dto.user_id)).balance;
            }
            const schedule = await tx.tour_schedules.findUnique({
                where: { tour_schedule_id: dto.tour_schedule_id },
                include: {
                    departure_location: true,
                    pickup_points: { orderBy: { sort_order: 'asc' } },
                    tour_schedule_prices: true,
                    tour_schedule_hotels: { include: { hotel_room_types: true } },
                    flash_deals: {
                        where: {
                            status: 1,
                            start_date: { lte: new Date() },
                            end_date: { gte: new Date() },
                        },
                    },
                    schedule_promotions: true,
                    tours: {
                        select: {
                            tour_id: true,
                            tour_type: true,
                            name: true,
                            status: true,
                            cut_off_hours: true,
                            has_local_costume: true,
                            cancellation_tiers: true,
                        },
                    },
                },
            });
            if (!schedule || schedule.status !== 1) {
                throw new BadRequestException('Lịch trình không tồn tại hoặc đã bị ẩn.');
            }
            if (!schedule.tours || schedule.tours.status !== 1) {
                throw new BadRequestException('Tour này hiện đang tạm ẩn và không nhận đặt mới.');
            }
            if (new Date(schedule.start_date).getTime() - Date.now() < (schedule.tours.cut_off_hours ?? 24) * 3600000) {
                throw new BadRequestException('Lịch đã vào thời gian chốt nhận khách.');
            }
            const pickup = schedule.pickup_points.find((point: { pickup_point_id: number }) => point.pickup_point_id === dto.pickup_point_id);
            if ((schedule.pickup_points.length > 0 && !pickup) || (dto.pickup_point_id != null && !pickup)) {
                throw new BadRequestException('Vui lòng chọn điểm đón thuộc đúng chuyến khởi hành.');
            }
            const totalGuests = dto.adult_count + dto.child_count + dto.infant_count;
            if (schedule.quota - schedule.booked_count < totalGuests) {
                throw new BadRequestException('Không đủ chỗ cho số khách yêu cầu. Có thể vừa có người khác đặt trước chỗ cuối. Vui lòng chọn lịch khác.');
            }
            const {
                adultPrice, childPrice, infantPrice, baseAdultPrice, baseChildPrice, subtotal, promoDiscount,
                activeSchedulePromo, appliedPromoType, appliedPromoTitle, appliedGiftDescription,
            } = calculateBookingTourPrice(schedule, {
                adults: dto.adult_count,
                children: dto.child_count,
                infants: dto.infant_count,
            });
            const singleRoomCount = dto.single_room_count ?? (dto.room_type === "single" ? 1 : 0);
            const maxSingleRooms = (dto.adult_count || 0) + (dto.child_count || 0);
            if (!Number.isInteger(singleRoomCount) || singleRoomCount < 0 || singleRoomCount > maxSingleRooms) {
                throw new BadRequestException("Số phòng đơn không hợp lệ.");
            }
            const singleRoomUnit =
                schedule.single_room_surcharge !== undefined &&
                schedule.single_room_surcharge !== null
                    ? Number(schedule.single_room_surcharge)
                    : Number(
                        schedule.tour_schedule_prices?.find((p: any) =>
                            ["SINGLE_ROOM", "single_room"].includes(p.passenger_type),
                        )?.price ?? 0,
                    );
            const singleRoomSurcharge = singleRoomUnit * singleRoomCount;
            const extras = priceBookingExtras(dto.additional_service_ids, totalGuests);
            if (Array.isArray(dto.costume_rentals) && dto.costume_rentals.length > 0) {
                if (!schedule.tours.has_local_costume) {
                    throw new BadRequestException('Tour này không hỗ trợ thuê trang phục địa phương.');
                }
                const rentalRequests: Array<{ costume_id: number; quantity: number }> = dto.costume_rentals
                    .map((item: { costume_id: number; quantity?: number }) => ({
                        costume_id: Number(item.costume_id),
                        quantity: Math.max(1, Math.floor(Number(item.quantity ?? 1))),
                    }))
                    .filter((item: { costume_id: number; quantity: number }) => Number.isSafeInteger(item.costume_id) && item.costume_id > 0);
                if (rentalRequests.length > 0) {
                    const dbCostumes = await tx.tour_costumes.findMany({
                        where: {
                            tour_id: schedule.tours.tour_id,
                            is_active: true,
                            costume_id: { in: rentalRequests.map((r) => r.costume_id) },
                        },
                    });
                    const costumeMap = new Map<number, (typeof dbCostumes)[number]>(
                        dbCostumes.map((c: (typeof dbCostumes)[number]) => [c.costume_id, c]),
                    );
                    for (const req of rentalRequests) {
                        const costume = costumeMap.get(req.costume_id);
                        if (!costume) {
                            throw new BadRequestException('Trang phục địa phương đã chọn không tồn tại hoặc tạm ngưng áp dụng.');
                        }
                        const unitPrice = Number(costume.rental_price ?? 0);
                        const amount = unitPrice * req.quantity;
                        extras.items.push({
                            id: `costume_${costume.costume_id}`,
                            item_type: 'costume_rental',
                            costume_id: costume.costume_id,
                            name: `Thuê trang phục: ${costume.name}`,
                            costume_name: costume.name,
                            image_url: costume.image_url,
                            rental_duration: costume.rental_duration || '1 ngày',
                            pricing_unit: 'bộ',
                            unit_price: unitPrice,
                            quantity: req.quantity,
                            amount,
                        } as any);
                        extras.total += amount;
                    }
                }
            }
            let discountAmount = 0;
            let voucherId = null;
            let voucherUsageLimit = 0;
            if (dto.voucher_code) {
                const voucher = await tx.vouchers.findFirst({
                    where: {
                        code: String(dto.voucher_code).trim().toUpperCase(),
                        OR: [{ owner_user_id: null }, { owner_user_id: dto.user_id }],
                        status: 1,
                        start_date: { lte: new Date() },
                        expiry_date: { gte: new Date() },
                    },
                });
                if (voucher && !voucherAudienceAllows(voucher.eligible_tiers, member.tier.id)) {
                    throw new BadRequestException(`Voucher chỉ áp dụng cho: ${voucherAudienceLabel(voucher.eligible_tiers)}.`);
                }
                if (voucher) {
                    const userUsedCount = await tx.bookings.count({
                        where: {
                            user_id: dto.user_id,
                            voucher_id: voucher.voucher_id,
                            status: { notIn: ['cancelled', 'rejected'] },
                        },
                    });
                    const maxPerUser = voucher.usage_limit_per_user ?? 1;
                    if (userUsedCount >= maxPerUser) {
                        throw new BadRequestException(`Bạn đã sử dụng hết lượt cho mã giảm giá này (tối đa ${maxPerUser} lần/tài khoản).`);
                    }

                    if (voucher.applicable_scope === 'tour_type' && voucher.applicable_tour_types.length > 0) {
                        if (!voucher.applicable_tour_types.includes(schedule.tours.tour_type)) {
                            const typeLabels: Record<string, string> = {
                                domestic: 'Tour trong nước',
                                outbound: 'Tour nước ngoài',
                                international: 'Tour quốc tế',
                            };
                            const allowed = voucher.applicable_tour_types.map((t: string) => typeLabels[t] || t).join(', ');
                            throw new BadRequestException(`Mã giảm giá này chỉ áp dụng cho: ${allowed}.`);
                        }
                    } else if (voucher.applicable_scope === 'specific_tours' && voucher.applicable_tour_ids.length > 0) {
                        if (!voucher.applicable_tour_ids.includes(schedule.tours.tour_id)) {
                            throw new BadRequestException('Mã giảm giá này chỉ áp dụng cho một số tour nhất định.');
                        }
                    }
                }
                if (voucher && voucher.used_count < voucher.usage_limit && subtotal >= Number(voucher.min_order_value)) {
                    discountAmount = membershipDiscount({ discount_type: voucher.discount_type, discount_value: Number(voucher.discount_value), min_order_value: Number(voucher.min_order_value), max_discount_amount: voucher.max_discount_amount === null ? null : Number(voucher.max_discount_amount) }, subtotal);
                    voucherId = voucher.voucher_id;
                    voucherUsageLimit = voucher.usage_limit;
                }
                else {
                    throw new BadRequestException("Mã giảm giá không còn hợp lệ. Vui lòng áp dụng lại.");
                }
            }
            discountAmount = Math.min(Math.max(discountAmount, 0), subtotal);
            const voucherDiscount = discountAmount;
            const { tourDiscount, serviceDiscount } = membershipPrice(member.tier, subtotal, extras.total, voucherDiscount);
            discountAmount += tourDiscount + serviceDiscount;
            const beforePoints = Math.max(subtotal + singleRoomSurcharge + extras.total - discountAmount, 0);
            if (requestedPoints > maxBookingPoints(beforePoints, availablePoints)) throw new BadRequestException('Số điểm vượt số dư khả dụng hoặc giới hạn 30% giá trị đơn sau ưu đãi.');
            const pointsDiscount = requestedPoints * MEMBERSHIP_POINTS_POLICY.valueVnd;
            discountAmount += pointsDiscount;
            const totalAmount = beforePoints - pointsDiscount;
            const roomSelection = {
                type: dto.room_type === 'single' ? 'single' : 'shared',
                surcharge: singleRoomSurcharge,
                single_room_count: singleRoomCount,
            };
            const promoNote = activeSchedulePromo
                ? `[ƯU ĐÃI ĐỢT KHỞI HÀNH]: ${appliedPromoTitle}${appliedGiftDescription ? ` (Quà tặng: ${appliedGiftDescription})` : ''}`
                : '';
            const mergedNote = [promoNote, dto.note?.trim()].filter(Boolean).join('\n\n');
            const depositPercent = Math.min(100, Math.max(0, Math.round(Number(schedule.deposit_percent ?? 50))));
            const depositAmount = Math.round((totalAmount * depositPercent) / 100);
            const resolvedPolicy = resolveScheduleCancellationTiers({
                policyType: schedule.cancellation_policy_type,
                scheduleTiers: schedule.cancellation_tiers as CancellationPolicyTier[] | null,
                tourTiersConfig: schedule.tours.cancellation_tiers as TourCancellationTiersConfig | null,
            });
            const createdBooking = await tx.bookings.create({
                data: {
                    user_id: dto.user_id,
                    tour_schedule_id: dto.tour_schedule_id,
                    departure_name: schedule.departure_location.name,
                    pickup_point_id: pickup?.pickup_point_id ?? null,
                    ...(pickup ? { pickup_snapshot: { name: pickup.name, address: pickup.address, pickup_at: pickup.pickup_at.toISOString(), note: pickup.note } } : {}),
                    contact_name: dto.contact_name,
                    contact_phone: dto.contact_phone,
                    contact_email: dto.contact_email,
                    adult_count: dto.adult_count,
                    child_count: dto.child_count,
                    infant_count: dto.infant_count,
                    adult_unit_price: adultPrice,
                    child_unit_price: childPrice,
                    infant_unit_price: infantPrice,
                    discount_amount: discountAmount,
                    total_amount: totalAmount,
                    status: 'pending',
                    cancellation_meta: {
                        policyVersion: 3,
                        policyType: resolvedPolicy.policyType,
                        depositPercent,
                        depositAmount,
                        policyTiers: resolvedPolicy.tiers as any,
                    },
                    note: mergedNote,
                    room_selection: roomSelection,
                    contact_id_card: dto.contact_id_card?.trim() || null,
                    voucher_id: voucherId,
                    additional_services: extras.items,
                    membership_snapshot: {
                        programVersion: member.programVersion,
                        pointsUsed: requestedPoints, pointsDiscount,
                        tier: member.tier.id, name: member.tier.name,
                        pointMultiplier: member.tier.pointMultiplier,
                        priorityReservation: member.tier.priorityReservation,
                        tourDiscountPercent: member.tier.tourDiscountPercent,
                        serviceDiscountPercent: member.tier.serviceDiscountPercent,
                        tourDiscount, serviceDiscount, voucherDiscount,
                        originalAdultPrice: baseAdultPrice,
                        originalChildPrice: baseChildPrice,
                        promoType: appliedPromoType,
                        promoTitle: appliedPromoTitle || null,
                        promoDiscount,
                        promoGift: appliedGiftDescription || null,
                    },
                    services_total: extras.total,
                },
            });
            await holdBookingPoints(tx, createdBooking);
            if (dto.travelers?.length) {
                await tx.booking_travelers.createMany({
                    data: dto.travelers.map((t: any, idx: number) => ({
                        booking_id: createdBooking.booking_id,
                        full_name: t.fullName,
                        gender: t.gender,
                        dob: t.birthday ? new Date(t.birthday) : null,
                        id_number: t.idNumber ? String(t.idNumber).trim() : (idx === 0 && dto.contact_id_card ? String(dto.contact_id_card).trim() : null),
                        traveler_type: t.type.toUpperCase(),
                    })),
                });
            }
            const reserved = await tx.tour_schedules.updateMany({
                where: { tour_schedule_id: dto.tour_schedule_id, status: 1, booked_count: { lte: schedule.quota - totalGuests } },
                data: { booked_count: { increment: totalGuests } },
            });
            if (reserved.count !== 1)
                throw new BadRequestException("Không đủ chỗ cho số khách yêu cầu. Có thể vừa có người khác đặt trước chỗ cuối. Vui lòng chọn lịch khác.");
            if (activeSchedulePromo) {
                const promoGuests = dto.adult_count + dto.child_count;
                await tx.schedule_promotions.update({
                    where: { tour_schedule_id: dto.tour_schedule_id },
                    data: { used_slots: { increment: promoGuests } },
                });
            }
            if (voucherId) {
                const consumed = await tx.vouchers.updateMany({ where: { voucher_id: voucherId, used_count: { lt: voucherUsageLimit }, status: 1, start_date: { lte: new Date() }, expiry_date: { gt: new Date() }, AND: [{ OR: [{ owner_user_id: null }, { owner_user_id: dto.user_id }] }, { OR: [{ eligible_tiers: { isEmpty: true } }, { eligible_tiers: { has: member.tier.id } }] }] }, data: { used_count: { increment: 1 } } });
                if (consumed.count !== 1)
                    throw new BadRequestException("Mã giảm giá đã hết lượt sử dụng.");
            }
            return {
                ...createdBooking,
                tour_name: schedule.tours?.name || 'Tour',
                start_date: schedule.start_date,
            };
        });
        await this.mailService.sendBookingCreatedEmail({
            email: booking.contact_email,
            contactName: booking.contact_name,
            bookingId: booking.booking_id,
            tourName: booking.tour_name,
            startDate: booking.start_date,
            totalAmount: Number(booking.total_amount),
        }).catch(() => { new Logger("BookingsService").warn("Không thể gửi email xác nhận; đơn đặt tour đã được lưu."); });

        // Gửi thông báo đến trang Thông báo trong tài khoản của khách
        await sendBookingNotification(this.prisma, {
            type: 'created',
            userId: booking.user_id,
            bookingId: booking.booking_id,
            tourName: booking.tour_name,
            totalAmount: Number(booking.total_amount),
        });

        return booking;
    }
    async getMyBookings(userId: any) {
        await this.cancelExpiredPendingBookings();
        const bookings = await this.prisma.bookings.findMany({
            where: { user_id: userId },
            include: {
                tour_schedules: {
                    include: {
                        departure_location: {
                            select: { name: true },
                        },
                        tours: {
                            include: {
                                tour_images: {
                                    where: { is_cover: 1 },
                                    take: 1,
                                },
                            },
                        },
                    },
                },
                payments: {
                    select: {
                        payment_id: true,
                        status: true,
                        amount: true,
                        method: true,
                        created_at: true,
                    },
                    orderBy: { created_at: 'desc' },
                },
                reviews: {
                    select: {
                        review_id: true,
                        tour_id: true,
                        booking_id: true,
                        rating: true,
                        title: true,
                        comment: true,
                        images: true,
                        status: true,
                        created_at: true,
                    },
                },
            },
            orderBy: { created_at: 'desc' },
        });
        return bookings.map(customerCrewBooking);
    }
    async getBookingStats(userId: any) {
        await this.cancelExpiredPendingBookings();
        const [total, pending, upcoming] = await Promise.all([
            this.prisma.bookings.count({ where: { user_id: userId } }),
            this.prisma.bookings.count({
                where: { user_id: userId, status: 'pending' },
            }),
            this.prisma.bookings.count({
                where: {
                    user_id: userId,
                    status: { in: ['pending', 'paid', 'cancel_requested', 'cancel_proposed'] },
                    tour_schedules: {
                        start_date: { gte: new Date() },
                    },
                },
            }),
        ]);
        const favorites = await this.prisma.favorites.count({
            where: { user_id: userId },
        });
        return {
            totalBookings: total,
            pendingPayments: pending,
            upcomingTrips: upcoming,
            totalFavorites: favorites,
        };
    }
    async getBookingDetail(bookingId: any, userId: any) {
        await this.cancelExpiredPendingBookings();
        const booking = await this.prisma.bookings.findFirst({
            where: { booking_id: bookingId, user_id: userId },
            include: {
                tour_schedules: {
                    include: {
                        tour_schedule_prices: true,
                        flash_deals: true,
                        schedule_promotions: true,
                        departure_location: { select: { name: true } },
                        crew: {
                            include: {
                                user: {
                                    select: {
                                        user_id: true,
                                        full_name: true,
                                        phone: true,
                                        accounts: { select: { email: true } },
                                    },
                                },
                            },
                        },
                        tours: {
                            include: {
                                tour_images: { where: { is_cover: 1 }, take: 1 },
                                departure_locations: {
                                    select: {
                                        name: true,
                                    },
                                },
                            },
                        },
                    },
                },
                booking_travelers: true,
                payments: true,
                vouchers: true,
            },
        });
        return booking ? customerCrewBooking(booking) : null;
    }
    async requestCancel(bookingId: number, userId: number, dto: any) {
        return new BookingWorkflow(this.prisma, this.mailService).requestCancel(bookingId, userId, typeof dto === 'string' ? { reason: dto } : dto);
    }

    async resolveProposalForAccount(bookingId: number, accountId: number, dto: any) {
        return new BookingWorkflow(this.prisma, this.mailService).resolve(bookingId, await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng."), dto);
    }
    async updateRefundBankForAccount(id: number, accountId: number, dto: any) {
        return new BookingWorkflow(this.prisma, this.mailService).updateRefundBank(id, await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng."), dto);
    }
    async withdrawCancelForAccount(id: number, accountId: number) {
        return new BookingWorkflow(this.prisma, this.mailService).withdrawCancel(id, await getAccountUserId(this.prisma, accountId, "Không tìm thấy người dùng."));
    }
}
