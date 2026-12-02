import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { TourAdminPayload, TourCostumePayload, TourListParams, TourScheduleTemplate } from 'shared';
import { matchesAdminTourSearch } from 'shared';
import { requireFields } from "../../common/validation/payload";
import { PrismaService } from '../../infrastructure/database/prisma.service';
import type { Prisma } from '@prisma/client';
import {
  ensureMutableFieldChangeAllowed,
  getTourCountries,
  normalizeAmenities,
  normalizeCutOffHours,
  normalizeDestinationIds,
  normalizePolicyEntries,
  normalizeTourDuration,
  normalizeTourImages,
  normalizeTourSummary,
  tourCountrySelect,
} from "./helpers";
@Injectable()
export class ToursAdminService {
    constructor(private readonly prisma: PrismaService) { }
    private async validateRoute(tx: Prisma.TransactionClient, ids: number[], tourId?: number) {
        const count = await tx.locations.count({ where: { location_id: { in: ids }, level_id: 5 } });
        if (count !== ids.length) throw new BadRequestException('Tuyến tour chỉ được chọn tỉnh/thành phố.');
        if (tourId) {
            const row = await tx.tour_schedule_templates.findUnique({ where: { tour_id: tourId } });
            const template = row?.data as unknown as TourScheduleTemplate | undefined;
            const places = template ? [...template.attraction_ids, ...template.itinerary.flatMap(day => (day.activities || []).flatMap(activity => activity.location_id ? [activity.location_id] : []))] : [];
            if (places.length && await tx.locations.count({ where: { location_id: { in: places }, parent_id: { notIn: ids } } })) throw new BadRequestException('Tỉnh/thành đang có điểm tham quan trong mẫu lịch trình. Hãy cập nhật mẫu trước khi thay đổi tuyến tour.');
        }
        if (tourId && await tx.tour_schedule_attractions.count({ where: {
            schedule: { tour_id: tourId }, location: { parent_id: { notIn: ids } },
        } })) throw new BadRequestException('Tỉnh/thành đang có điểm tham quan được chọn cho chuyến. Hãy bỏ các điểm liên quan trong lịch khởi hành trước khi đổi tuyến tour.');
        if (tourId && await tx.itinerary_activities.count({ where: {
            itinerary: { tour_schedules: { tour_id: tourId } },
            location: { is: { parent_id: { notIn: ids } } },
        } })) throw new BadRequestException('Tỉnh/thành đang có điểm tham quan trong lịch trình. Hãy bỏ các điểm liên quan khỏi lịch trình trước khi thay đổi tuyến tour.');
    }
    private async getTourOrThrow(id: number) {
        const tour = await this.prisma.tours.findUnique({
            where: { tour_id: id },
        });
        if (!tour) {
            throw new NotFoundException('Tour not found');
        }
        return tour;
    }
    private async getTourWithAdminRelationsOrThrow(id: number) {
        const tour = await this.prisma.tours.findUnique({
            where: { tour_id: id },
            include: {
                tour_amenities: { orderBy: { sort_order: 'asc' } },
                tour_destinations: {
                    include: {
                        locations: true,
                    },
                    orderBy: { visit_order: 'asc' },
                },
                tour_images: {
                    orderBy: { sort_order: 'asc' },
                },
                tour_schedules: {
                    select: {
                        tour_schedule_id: true,
                        _count: {
                            select: {
                                bookings: true,
                            },
                        },
                    },
                },
                departure_locations: true,
                transports: true,
                tour_policies: {
                    orderBy: { policy_id: 'asc' },
                },
                tour_costumes: {
                    where: { is_active: true },
                    orderBy: { costume_id: 'asc' },
                },
                ai_metadata: true,
            },
        });
        if (!tour) {
            throw new NotFoundException('Tour not found');
        }
        return tour;
    }
    private async countTourBookings(scheduleIds: number[]) {
        if (scheduleIds.length === 0) {
            return 0;
        }
        return this.prisma.bookings.count({
            where: { tour_schedule_id: { in: scheduleIds } },
        });
    }
    async detail(id: number) {
        const tour = await this.getTourWithAdminRelationsOrThrow(id);
        return {
            tour: {
                ...tour,
                base_price: Number(tour.base_price),
                single_room_surcharge: Number(tour.single_room_surcharge ?? 0),
                tour_costumes: (tour.tour_costumes || []).map((c) => ({
                    ...c,
                    rental_price: Number(c.rental_price ?? 0),
                })),
            },
        };
    }
    async list(params: TourListParams) {
        const where: Record<string, unknown> = {};
        if (params.status === '0' || params.status === '1') {
            where.status = Number(params.status);
        }
        const items = await this.prisma.tours.findMany({
            where,
            orderBy: { updated_at: 'desc' },
            select: {
                tour_id: true,
                code: true,
                name: true,
                duration_days: true,
                tour_type: true,
                base_price: true,
                single_room_surcharge: true,
                status: true,
                updated_at: true,
                duration_nights: true,
                summary: true,
                tour_destinations: {
                    select: { locations: { select: tourCountrySelect } },
                },
                tour_schedules: {
                    select: { tour_schedule_id: true, code: true, _count: { select: { bookings: { where: { status: { not: 'cancelled' } } } } } },
                },
                tour_images: {
                    orderBy: { sort_order: 'asc' },
                    take: 1,
                    select: {
                        image_url: true,
                    },
                },
            },
        });
        return {
            items: items.map(({ tour_destinations, tour_schedules, ...tour }) => ({
                ...tour,
                countries: getTourCountries(tour_destinations),
                schedule_summaries: tour_schedules.map(({ tour_schedule_id, code }) => ({ tour_schedule_id, code })),
                booked_count: tour_schedules.reduce((count, schedule) => count + schedule._count.bookings, 0),
            })).filter(tour => matchesAdminTourSearch(tour, params.search ?? "")),
        };
    }
    private normalizeCostumes(costumes?: TourCostumePayload[]) {
        if (costumes === undefined) return undefined;
        if (!Array.isArray(costumes)) {
            throw new BadRequestException('Danh sách trang phục địa phương không hợp lệ.');
        }
        return costumes.map((item, idx) => {
            const name = String(item.name ?? '').trim();
            const imageUrl = String(item.image_url ?? '').trim();
            const price = Number(item.rental_price ?? 0);
            if (!name) throw new BadRequestException(`Trang phục #${idx + 1}: Vui lòng nhập tên trang phục.`);
            if (!imageUrl) throw new BadRequestException(`Trang phục "${name}": Vui lòng tải lên ảnh trang phục.`);
            if (!Number.isFinite(price) || price < 0) {
                throw new BadRequestException(`Trang phục "${name}": Giá thuê phải là số không âm.`);
            }
            const clothType = item.cloth_type && ['overall', 'upper', 'lower'].includes(item.cloth_type)
                ? item.cloth_type
                : 'overall';
            return {
                costume_id: typeof item.costume_id === 'number' && item.costume_id > 0 ? item.costume_id : undefined,
                name,
                description: item.description ? String(item.description).trim() : null,
                image_url: imageUrl,
                rental_price: price,
                rental_duration: item.rental_duration ? String(item.rental_duration).trim() : '1 ngày',
                cloth_type: clothType,
            };
        });
    }

    async create(body: TourAdminPayload) {
        const images = normalizeTourImages(body.images);
        const duration = normalizeTourDuration(body.duration_days, body.duration_nights === undefined ? 0 : body.duration_nights);
        const cutOffHours = normalizeCutOffHours(body.cut_off_hours);
        const summary = normalizeTourSummary(body.summary);
        const amenities = body.tour_amenities === undefined ? [] : normalizeAmenities(body.tour_amenities);
        const hasLocalCostume = Boolean(body.has_local_costume);
        const costumes = this.normalizeCostumes(body.costumes);
        requireFields(body as Record<string, unknown>, [
            'code',
            'name',
            'description',
            'duration_days',
            'departure_location',
            'transport_id',
        ]);
        try {
            return await this.prisma.$transaction(async (tx) => {
                const tour = await tx.tours.create({
                    data: {
                        code: String(body.code).trim(),
                        name: String(body.name).trim(),
                        summary: summary ?? null,
                        description: String(body.description),
                        duration_days: duration.days,
                        duration_nights: duration.nights,
                        base_price: Number(body.base_price ?? 0),
                        single_room_surcharge: Number(body.single_room_surcharge ?? 0),
                        cut_off_hours: cutOffHours ?? 24,
                        tour_type: body.tour_type ?? 'domestic',
                        departure_location: Number(body.departure_location),
                        transport_id: Number(body.transport_id),
                        status: body.status != null ? Number(body.status) : 1,
                        has_local_costume: hasLocalCostume,
                        cancellation_tiers: body.cancellation_tiers !== undefined ? (body.cancellation_tiers as any) : undefined,
                        tour_amenities: { create: amenities },
                    },
                });
                const policyEntries = normalizePolicyEntries(body.policy_contents);
                if (policyEntries.length > 0) {
                    await tx.tour_policies.createMany({
                        data: policyEntries.map((entry) => ({
                            tour_id: tour.tour_id,
                            policy_type: entry.policy_type,
                            content: entry.content,
                        })),
                    });
                }
                const destinationIds = normalizeDestinationIds(body.destinations);
                await this.validateRoute(tx, destinationIds);
                if (destinationIds.length > 0) {
                    await tx.tour_destinations.createMany({
                        data: destinationIds.map((locationId, index) => ({
                            tour_id: tour.tour_id,
                            location_id: locationId,
                            visit_order: index + 1,
                        })),
                    });
                }
                if (images && images.length > 0) {
                    await tx.tour_images.createMany({
                        data: images.map((url, index) => ({
                            tour_id: tour.tour_id,
                            image_url: url,
                            is_cover: index === 0 ? 1 : 0,
                            sort_order: index + 1,
                        })),
                    });
                }
                if (hasLocalCostume && costumes && costumes.length > 0) {
                    await tx.tour_costumes.createMany({
                        data: costumes.map((c) => ({
                            tour_id: tour.tour_id,
                            name: c.name,
                            description: c.description,
                            image_url: c.image_url,
                            rental_price: c.rental_price,
                            rental_duration: c.rental_duration,
                            cloth_type: c.cloth_type,
                            is_active: true,
                        })),
                    });
                }
                if (body.vibes && Array.isArray(body.vibes) && body.vibes.length > 0) {
                    await tx.tour_ai_metadata.create({
                        data: {
                            tour_id: tour.tour_id,
                            vibes: body.vibes.map((v) => String(v).trim()).filter(Boolean),
                        },
                    });
                }
                return tour;
            });
        }
        catch (error) {
            const prismaError = error as {
                code?: string;
            };
            if (prismaError.code === 'P2002') {
                throw new BadRequestException('Mã tour đã tồn tại trên hệ thống.');
            }
            if (prismaError.code === 'P2003') {
                throw new BadRequestException('Điểm khởi hành hoặc phương tiện không hợp lệ.');
            }
            throw error;
        }
    }
    async update(id: number, body: TourAdminPayload) {
        const images = normalizeTourImages(body.images);
        const cutOffHours = normalizeCutOffHours(body.cut_off_hours);
        const summary = normalizeTourSummary(body.summary);
        const costumes = this.normalizeCostumes(body.costumes);
        const amenities = body.tour_amenities === undefined ? undefined : normalizeAmenities(body.tour_amenities);
        const tour = await this.prisma.tours.findUnique({
            where: { tour_id: id },
            include: {
                tour_schedules: {
                    select: { tour_schedule_id: true },
                },
                tour_destinations: {
                    select: { location_id: true },
                    orderBy: { visit_order: 'asc' },
                },
            },
        });
        if (!tour) {
            throw new NotFoundException('Tour không tồn tại');
        }
        const duration = body.duration_days !== undefined || body.duration_nights !== undefined
            ? normalizeTourDuration(body.duration_days === undefined ? tour.duration_days : body.duration_days, body.duration_nights === undefined ? tour.duration_nights : body.duration_nights)
            : undefined;
        const scheduleIds = tour.tour_schedules.map((schedule) => schedule.tour_schedule_id);
        const totalBookings = await this.countTourBookings(scheduleIds);
        if (totalBookings > 0) {
            const lockedFields: Array<keyof TourAdminPayload> = [
                'code',
                'name',
                'duration_days',
                'duration_nights',
                'tour_type',
            ];
            for (const field of lockedFields) {
                ensureMutableFieldChangeAllowed(field, tour[field as keyof typeof tour], body[field], totalBookings);
            }
            if (Array.isArray(body.destinations)) {
                const currentDestinations = tour.tour_destinations
                    .map((item) => item.location_id)
                    .sort((a, b) => a - b);
                const nextDestinations = normalizeDestinationIds(body.destinations).sort((a, b) => a - b);
                const destinationsChanged = currentDestinations.length !== nextDestinations.length ||
                    currentDestinations.some((value, index) => value !== nextDestinations[index]);
                if (destinationsChanged) {
                    throw new BadRequestException('Không thể thay đổi danh sách điểm đến vì tour này đã có booking.');
                }
            }
        }
        try {
            return await this.prisma.$transaction(async (tx) => {
                const updatedTour = await tx.tours.update({
                    where: { tour_id: id },
                    data: {
                        name: body.name ?? undefined,
                        summary,
                        description: body.description ?? undefined,
                        duration_days: duration?.days,
                        duration_nights: duration?.nights,
                        base_price: body.base_price != null ? Number(body.base_price) : undefined,
                        single_room_surcharge: body.single_room_surcharge != null ? Number(body.single_room_surcharge) : undefined,
                        cut_off_hours: cutOffHours,
                        tour_type: body.tour_type ?? undefined,
                        departure_location: body.departure_location != null
                            ? Number(body.departure_location)
                            : undefined,
                        transport_id: body.transport_id != null ? Number(body.transport_id) : undefined,
                        has_local_costume: body.has_local_costume !== undefined ? Boolean(body.has_local_costume) : undefined,
                        cancellation_tiers: body.cancellation_tiers !== undefined ? (body.cancellation_tiers as any) : undefined,
                        tour_amenities: amenities === undefined ? undefined : {
                            deleteMany: {},
                            create: amenities,
                        },
                    },
                });
                if (body.policy_contents && typeof body.policy_contents === 'object') {
                    await tx.tour_policies.deleteMany({
                        where: { tour_id: id },
                    });
                    const policyEntries = normalizePolicyEntries(body.policy_contents);
                    if (policyEntries.length > 0) {
                        await tx.tour_policies.createMany({
                            data: policyEntries.map((entry) => ({
                                tour_id: id,
                                policy_type: entry.policy_type,
                                content: entry.content,
                            })),
                        });
                    }
                }
                if (Array.isArray(body.destinations)) {
                    const destinationIds = normalizeDestinationIds(body.destinations);
                    await this.validateRoute(tx, destinationIds, id);
                    await tx.tour_destinations.deleteMany({ where: { tour_id: id } });
                    await tx.tour_destinations.createMany({
                        data: destinationIds.map((locationId, index) => ({
                            tour_id: id,
                            location_id: locationId,
                            visit_order: index + 1,
                        })),
                    });
                }
                if (images !== undefined) {
                    await tx.tour_images.deleteMany({ where: { tour_id: id } });
                    await tx.tour_images.createMany({
                        data: images.map((url, index) => ({
                            tour_id: id,
                            image_url: url,
                            is_cover: index === 0 ? 1 : 0,
                            sort_order: index + 1,
                        })),
                    });
                }
                if (costumes !== undefined) {
                    const keepIds = costumes
                        .map((c) => c.costume_id)
                        .filter((cid): cid is number => cid !== undefined);
                    await tx.tour_costumes.updateMany({
                        where: {
                            tour_id: id,
                            ...(keepIds.length > 0 ? { costume_id: { notIn: keepIds } } : {}),
                        },
                        data: { is_active: false },
                    });
                    for (const c of costumes) {
                        if (c.costume_id) {
                            await tx.tour_costumes.updateMany({
                                where: { costume_id: c.costume_id, tour_id: id },
                                data: {
                                    name: c.name,
                                    description: c.description,
                                    image_url: c.image_url,
                                    rental_price: c.rental_price,
                                    rental_duration: c.rental_duration,
                                    cloth_type: c.cloth_type,
                                    is_active: true,
                                },
                            });
                        } else {
                            await tx.tour_costumes.create({
                                data: {
                                    tour_id: id,
                                    name: c.name,
                                    description: c.description,
                                    image_url: c.image_url,
                                    rental_price: c.rental_price,
                                    rental_duration: c.rental_duration,
                                    cloth_type: c.cloth_type,
                                    is_active: true,
                                },
                            });
                        }
                    }
                }
                if (body.vibes !== undefined && Array.isArray(body.vibes)) {
                    const cleanVibes = body.vibes.map((v) => String(v).trim()).filter(Boolean);
                    await tx.tour_ai_metadata.upsert({
                        where: { tour_id: id },
                        create: {
                            tour_id: id,
                            vibes: cleanVibes,
                        },
                        update: {
                            vibes: cleanVibes,
                        },
                    });
                }
                return updatedTour;
            });
        }
        catch (error) {
            const prismaError = error as {
                code?: string;
            };
            if (prismaError.code === 'P2002') {
                throw new BadRequestException('Mã tour đã tồn tại trên hệ thống.');
            }
            if (prismaError.code === 'P2003') {
                throw new BadRequestException('Thông tin điểm đến hoặc phương tiện không hợp lệ.');
            }
            throw error;
        }
    }
    async toggleStatus(id: number) {
        const tour = await this.getTourOrThrow(id);
        const nextStatus = tour.status === 1 ? 0 : 1;
        return this.prisma.tours.update({
            where: { tour_id: id },
            data: { status: nextStatus },
            select: { tour_id: true, status: true },
        });
    }
    async deleteTour(id: number) {
        if (await this.prisma.schedule_crew.count({ where: { schedule: { tour_id: id } } })) throw new BadRequestException('Cần gỡ phân công nhân sự của các chuyến trước khi xóa tour.');
        const tour = await this.prisma.tours.findUnique({
            where: { tour_id: id },
            include: {
                tour_schedules: {
                    select: { tour_schedule_id: true },
                },
            },
        });
        if (!tour) {
            throw new NotFoundException('Tour không tồn tại');
        }
        const scheduleIds = tour.tour_schedules.map((schedule) => schedule.tour_schedule_id);
        const bookingsCount = await this.countTourBookings(scheduleIds);
        if (bookingsCount > 0) {
            throw new BadRequestException('Không thể xóa tour vì đã có lịch khởi hành phát sinh booking.');
        }
        return this.prisma.$transaction(async (tx) => {
            if (scheduleIds.length > 0) {
                await tx.tour_schedules.deleteMany({
                    where: { tour_schedule_id: { in: scheduleIds } },
                });
            }
            await tx.favorites.deleteMany({ where: { tour_id: id } });
            await tx.reviews.deleteMany({ where: { tour_id: id } });
            await tx.tour_destinations.deleteMany({ where: { tour_id: id } });
            await tx.tour_images.deleteMany({ where: { tour_id: id } });
            await tx.tour_policies.deleteMany({ where: { tour_id: id } });
            return tx.tours.delete({
                where: { tour_id: id },
            });
        });
    }
}
