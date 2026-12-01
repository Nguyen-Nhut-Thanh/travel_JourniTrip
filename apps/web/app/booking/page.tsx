"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { BookingMemberVouchers } from "@/components/vouchers/checkout_vouchers/UserBookingMemberVouchers";
import { getMembership } from "@/lib/membership/client/api";
import { getMemberDetails } from "@/lib/membership/admin/api";
import { BookingConflictModal } from "@/components/booking/create_booking/UserBookingConflictModal";
import { isValidCitizenId, isValidEmail, isValidVietnamesePhone, membershipPrice, type MembershipTier, type ScheduleConflict } from "shared";
import type { PaymentMethod, TravelerForm, TravelerType, UserProfileLite, VoucherValidationResult, } from "shared";

import { BookingContactForm } from "@/components/booking/create_booking/UserBookingContactForm";
import { BookingExtraServices } from "@/components/booking/create_booking/UserBookingExtraServices";
import { UserBookingCostumeRentals } from "@/components/booking/create_booking/UserBookingCostumeRentals";
import { UserBookingPointsPayment } from "@/components/booking/create_booking/UserBookingPointsPayment";
import { maxBookingPoints, MEMBERSHIP_POINTS_POLICY } from "shared";
import { BookingOrderSummary } from "@/components/booking/create_booking/UserBookingOrderSummary";
import { BookingPassengerCounts } from "@/components/booking/create_booking/UserBookingPassengerCounts";
import { BookingPickupPointSection } from "@/components/booking/create_booking/UserBookingPickupPointSection";
import { BookingTourInfoCard } from "@/components/booking/create_booking/UserBookingTourInfoCard";
import { BookingTravelersList } from "@/components/booking/create_booking/UserBookingTravelersList";
import { BookingVoucherAndPayment } from "@/components/vouchers/checkout_vouchers/UserBookingVoucherAndPayment";
import InlineNotice from "@/components/common/dialogs_and_feedback/media/InlineNotice";

import { fetchMe, getToken } from "@/lib/auth/client/session";
import { useToast } from "@/lib/notifications/useToast";
import { getStaffBookingCustomer, createBooking, createPaymentUrl, getBookingExtraServices, validatePublicVoucher, checkBookingConflicts } from "@/lib/booking/client/api";
import { getPublicTourDetail } from "@/lib/tours/client/api";
import { parseBirthday, validateTravelerAge } from "@/lib/booking/client/birthday";
import { getSingleRoomSurchargeTotal, getUnitPrice } from "@/lib/booking/client/pricing";
import { resolveBookingDeparture, resolvePickupPoint } from '@/lib/booking/client/departure';
import { buildTravelers, syncTravelers } from "@/lib/booking/client/travelers";
import type { BookingExtraService, PublicTourDetail, TourSchedule } from "shared";

function getSingleRoomSurcharge(schedule: TourSchedule | null) {
  return getSingleRoomSurchargeTotal(schedule);
}

function BookingContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tourId = searchParams.get("tourId");
  const customerId = Number(searchParams.get("customerId")) || undefined;
  const scheduleIdParam = searchParams.get("scheduleId");
  const pickupPointIdParam = searchParams.get('pickupPointId');

  const [loading, setLoading] = useState(true);
  const [memberTier, setMemberTier] = useState<MembershipTier | null>(null);
  const [memberPoints, setMemberPoints] = useState(0);
  const [requestedPoints, setRequestedPoints] = useState(0);
  const [membershipError, setMembershipError] = useState(false);
  const [membershipLoading, setMembershipLoading] = useState(true);
  const [membershipRevision, setMembershipRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (!customerId && !getToken()) { setMemberTier(null); setMembershipLoading(false); return; }
    setMemberTier(null); setMemberPoints(0); setRequestedPoints(0); setMembershipLoading(true); setMembershipError(false);
    (customerId ? getMemberDetails(customerId) : getMembership()).then(result => { if (active) { setMemberTier(result.tier); setMemberPoints(result.pointsBalance ?? 0); } }).catch(() => { if (active) setMembershipError(true); }).finally(() => { if (active) setMembershipLoading(false); });
    return () => { active = false; };
  }, [customerId, membershipRevision]);
  const [tour, setTour] = useState<PublicTourDetail | null>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<TourSchedule | null>(
    null,
  );
  const [adultCount, setAdultCount] = useState(1);
  const [pickupPointId, setPickupPointId] = useState<number | "">("");
  const [editingPickup, setEditingPickup] = useState(false);
  const [childCount, setChildCount] = useState(0);
  const [infantCount, setInfantCount] = useState(0);
  const [singleRoomSelections, setSingleRoomSelections] = useState<boolean[]>([
    false,
  ]);
  const [travelers, setTravelers] = useState<TravelerForm[]>(
    buildTravelers(1, 0, 0),
  );
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactErrors, setContactErrors] = useState<{
    name?: string;
    phone?: string;
    email?: string;
  }>({});
  const [conflictList, setConflictList] = useState<ScheduleConflict[]>([]);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [note, setNote] = useState("");
  const [voucherCode, setVoucherCode] = useState("");
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherPickerOpen, setVoucherPickerOpen] = useState(false);
  const voucherRequest = useRef(0);
  const [voucherResult, setVoucherResult] =
    useState<VoucherValidationResult | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("vnpay");
  const toast = useToast();
  const [travelerErrors, setTravelerErrors] = useState<
    Record<number, { fullName?: string; idNumber?: string; birthday?: string }>
  >({});
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitTone, setSubmitTone] = useState<"error" | "success">("success");
  const [submitting, setSubmitting] = useState(false);
  const submitInFlight = useRef(false);
  const createdBookingId = useRef<number | null>(null);
  const [extraServices, setExtraServices] = useState<BookingExtraService[]>([]);
  const [selectedExtraIds, setSelectedExtraIds] = useState<string[]>([]);
  const [selectedCostumes, setSelectedCostumes] = useState<Record<number, number>>({});
  const [extrasLoading, setExtrasLoading] = useState(true);
  const [extrasError, setExtrasError] = useState(false);
  async function loadExtras() {
    setExtrasLoading(true); setExtrasError(false);
    try { setExtraServices(await getBookingExtraServices()); }
    catch { setExtrasError(true); }
    finally { setExtrasLoading(false); }
  }
  useEffect(() => { void loadExtras(); }, []);

  useEffect(() => {
    if (!tourId) {
      setLoading(false);
      return;
    }

    let active = true;

    const loadData = async () => {
      try {
        setLoading(true);
        const [tourData, me] = await Promise.all([
          getPublicTourDetail(tourId),
          customerId ? getStaffBookingCustomer(customerId) : fetchMe(),
        ]);

        if (!active) return;

        const { schedule, pickup } = resolveBookingDeparture(tourData.tour_schedules || [], scheduleIdParam, pickupPointIdParam);

        setTour(tourData);
        setSelectedSchedule(schedule);
        setPickupPointId(pickup?.pickup_point_id ?? '');
        setEditingPickup(false);

        if (me) {
          const profile = me as UserProfileLite;
          setContactName(profile.full_name || "");
          setContactEmail(profile.email || "");
          setContactPhone(profile.phone || "");
        }
      } catch {
        if (!active) return;
        setTour(null);
        setSelectedSchedule(null);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void loadData();

    return () => {
      active = false;
    };
  }, [scheduleIdParam, pickupPointIdParam, tourId, customerId]);

  useEffect(() => {
    setTravelers((current) =>
      syncTravelers(current, adultCount, childCount, infantCount),
    );
  }, [adultCount, childCount, infantCount]);

  useEffect(() => {
    const totalAllowed = adultCount + childCount;
    setSingleRoomSelections((current) =>
      Array.from({ length: totalAllowed }, (_, index) => current[index] ?? false),
    );
  }, [adultCount, childCount]);

  const pricing = useMemo(() => {
    const adultUnitPrice = getUnitPrice(selectedSchedule, "adult");
    const childUnitPrice = getUnitPrice(selectedSchedule, "child");
    const infantUnitPrice = getUnitPrice(selectedSchedule, "infant");
    const singleRoomUnitPrice = getSingleRoomSurcharge(selectedSchedule);
    const singleRoomCount = singleRoomSelections.filter(Boolean).length;
    const singleRoomSurcharge = singleRoomUnitPrice * singleRoomCount;
    const subtotal =
      adultUnitPrice * adultCount +
      childUnitPrice * childCount +
      infantUnitPrice * infantCount;
    const voucherDiscount = voucherResult?.discountAmount || 0;
    const extrasTotal = extraServices.filter(service => selectedExtraIds.includes(service.id))
      .reduce((total, service) => total + service.unit_price * (service.pricing_unit === "guest" ? adultCount + childCount + infantCount : 1), 0);
    const costumesTotal = (tour?.tour_costumes || []).reduce((total, costume) => {
      const qty = selectedCostumes[costume.costume_id] || 0;
      return total + Number(costume.rental_price ?? 0) * qty;
    }, 0);
    const servicesTotal = extrasTotal + costumesTotal;
    const { tourDiscount, serviceDiscount } = membershipPrice(memberTier, subtotal, servicesTotal, voucherDiscount);
    const beforePoints = Math.max(subtotal + singleRoomSurcharge + servicesTotal - voucherDiscount - tourDiscount - serviceDiscount, 0);
    const pointsUsed = Math.min(requestedPoints, maxBookingPoints(beforePoints, memberPoints));
    const pointsDiscount = pointsUsed * MEMBERSHIP_POINTS_POLICY.valueVnd;
    const discount = voucherDiscount + tourDiscount + serviceDiscount + pointsDiscount;
    const total = beforePoints - pointsDiscount;

    return {
      adultUnitPrice,
      childUnitPrice,
      infantUnitPrice,
      singleRoomUnitPrice,
      singleRoomCount,
      singleRoomSurcharge,
      subtotal,
      discount,
      total,
      servicesTotal,
      voucherDiscount, tourDiscount, serviceDiscount, pointsUsed, pointsDiscount, beforePoints, membershipName: memberTier?.name,
    };
  }, [
    adultCount,
    childCount,
    infantCount,
    selectedSchedule,
    singleRoomSelections,
    voucherResult,
    extraServices,
    selectedExtraIds,
    selectedCostumes,
    tour?.tour_costumes,
    memberTier, memberPoints, requestedPoints,
  ]);

  const seatsLeft = useMemo(() => {
    if (!selectedSchedule) return 0;
    return Math.max(selectedSchedule.quota - selectedSchedule.booked_count, 0);
  }, [selectedSchedule]);

  const totalGuests = adultCount + childCount + infantCount;

  useEffect(() => {
    voucherRequest.current++;
    setVoucherResult(null);
    setVoucherError(null);
    setVoucherLoading(false);
  }, [pricing.subtotal, selectedSchedule?.tour_schedule_id]);

  const handleApplyVoucher = async (selectedCode = voucherCode) => {
    const requestId = ++voucherRequest.current;
    setVoucherCode(selectedCode);
    if (!selectedCode.trim()) {
      setVoucherError("Nhập mã giảm giá trước khi áp dụng.");
      setVoucherResult(null);
      return false;
    }

    try {
      setVoucherLoading(true);
      setVoucherError(null);
      const data = await validatePublicVoucher(
        selectedCode.trim(),
        pricing.subtotal,
        customerId,
        tour?.tour_id,
      );
      if (requestId !== voucherRequest.current) return false;
      setVoucherResult({
        voucher_id: data.voucher_id,
        code: data.code,
        discountAmount: Number(data.discount_amount || 0),
        finalAmount:
          data.final_amount != null ? Number(data.final_amount) : undefined,
      });
      return true;
    } catch (error) {
      if (requestId !== voucherRequest.current) return false;
      const message =
        error instanceof Error ? error.message : "Không thể áp dụng mã giảm giá.";
      setVoucherResult(null);
      setVoucherError(message);
      return false;
    } finally {
      if (requestId === voucherRequest.current) setVoucherLoading(false);
    }
  };

  const updateTraveler = (
    index: number,
    field: keyof TravelerForm,
    value: string,
  ) => {
    setTravelers((current) =>
      current.map((traveler, travelerIndex) =>
        travelerIndex === index ? { ...traveler, [field]: value } : traveler,
      ),
    );
    if (travelerErrors[index]?.[field as "fullName" | "idNumber" | "birthday"]) {
      setTravelerErrors((prev) => {
        if (!prev[index]) return prev;
        const copy = { ...prev };
        const tCopy = { ...copy[index] };
        delete tCopy[field as "fullName" | "idNumber" | "birthday"];
        if (Object.keys(tCopy).length === 0) {
          delete copy[index];
        } else {
          copy[index] = tCopy;
        }
        return copy;
      });
    }
    if (submitTone === "error") {
      setSubmitMessage(null);
    }
  };

  const updateSingleRoomSelection = (adultIndex: number, checked: boolean) => {
    setSingleRoomSelections((current) =>
      current.map((item, index) => (index === adultIndex ? checked : item)),
    );
  };

  const handleCountChange = (type: TravelerType, delta: number) => {
    if (delta > 0 && totalGuests >= seatsLeft) {
      setSubmitTone("error");
      const msg = `Tour hiện tại chỉ còn ${seatsLeft} chỗ trống.`;
      setSubmitMessage(msg);
      toast.warning(msg);
      return;
    }

    if (submitTone === "error" && submitMessage) {
      setSubmitMessage(null);
    }

    if (type === "adult") {
      setAdultCount((current) => Math.max(1, current + delta));
      return;
    }

    if (type === "child") {
      setChildCount((current) => Math.max(0, current + delta));
      return;
    }

    setInfantCount((current) => Math.max(0, current + delta));
  };

  const executeBooking = async (confirmedConflict: boolean) => {
    if (!selectedSchedule || !tour) return;
    try {
      submitInFlight.current = true;
      setSubmitting(true);
      setSubmitMessage(null);

      const data = await createBooking(
        {
          tour_schedule_id: selectedSchedule.tour_schedule_id,
          pickup_point_id: pickupPointId || undefined,
          contact_name: contactName,
          contact_phone: contactPhone,
          contact_email: contactEmail,
          confirmed_schedule_conflict: confirmedConflict,
          adult_count: adultCount,
          child_count: childCount,
          infant_count: infantCount,
          travelers: travelers.map((traveler) => ({
            ...traveler,
            idNumber: traveler.idNumber?.trim() || undefined,
            birthday: parseBirthday(traveler.birthday) || "",
          })),
          note,
          voucher_code: voucherResult?.code,
          payment_method: paymentMethod,
          room_type: pricing.singleRoomCount > 0 ? "single" : "shared",
          single_room_surcharge: pricing.singleRoomSurcharge,
          single_room_count: pricing.singleRoomCount,
          additional_service_ids: selectedExtraIds,
          costume_rentals: Object.entries(selectedCostumes)
            .filter(([, qty]) => qty > 0)
            .map(([id, quantity]) => ({ costume_id: Number(id), quantity })),
          points_to_use: pricing.pointsUsed,
        },
        customerId,
      );
      const savedId = Number(data.booking_id || data.id);
      if (Number.isSafeInteger(savedId) && savedId > 0) createdBookingId.current = savedId;

      if (data && customerId) {
        router.push("/admin/chats");
        return;
      }
      if (data) {
        setSubmitTone("success");
        setSubmitMessage("Đặt tour thành công! Đang khởi tạo thanh toán...");

        sessionStorage.removeItem("booking_draft");

        if (paymentMethod === "vnpay" && (data.booking_id || data.id)) {
          const bId = Number(data.booking_id || data.id);

          try {
            const payData = await createPaymentUrl(bId);

            if (payData.paymentUrl) {
              window.location.href = payData.paymentUrl;
              return;
            } else {
              throw new Error("Không nhận được URL thanh toán");
            }
          } catch {
            setSubmitTone("error");
            setSubmitMessage(
              "Đơn đặt tour đã được lưu. Bạn có thể thanh toán VNPay tại trang chi tiết đơn.",
            );
            router.replace(`/booking/${bId}`);
            return;
          }
        }

        setSubmitMessage(
          "Đặt tour thành công! Cảm ơn bạn. Đang chuyển hướng...",
        );
        setTimeout(() => {
          router.push("/account");
        }, 2000);
      }
    } catch (error: any) {
      if (error?.conflicts?.length) {
        setConflictList(error.conflicts);
        setConflictModalOpen(true);
        return;
      }
      setSubmitTone("error");
      const errorMsg =
        error instanceof Error ? error.message : "Không thể đặt tour. Vui lòng thử lại.";
      setSubmitMessage(errorMsg);
      toast.error(errorMsg);
    } finally {
      submitInFlight.current = false;
      setSubmitting(false);
    }
  };

  const showErrorAndScroll = (message: string, targetId?: string) => {
    setSubmitTone("error");
    setSubmitMessage(message);
    toast.error(message);
    if (targetId) {
      setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          if (
            el instanceof HTMLInputElement ||
            el instanceof HTMLTextAreaElement ||
            el instanceof HTMLSelectElement ||
            el instanceof HTMLButtonElement
          ) {
            el.focus();
          } else {
            const input = el.querySelector<HTMLElement>("input, select, textarea, button");
            if (input) input.focus();
          }
        }
      }, 70);
    }
  };

  const handleSubmitBooking = async () => {
    if (createdBookingId.current) { router.push(`/booking/${createdBookingId.current}`); return; }
    if (submitInFlight.current) return;
    if (membershipLoading || membershipError || voucherLoading) return;
    if (!selectedSchedule || !tour) return;

    if (selectedSchedule.pickup_points?.length && !pickupPointId) {
      showErrorAndScroll("Vui lòng chọn điểm đón trước khi đặt tour.", "booking-pickup");
      return;
    }

    if (seatsLeft < totalGuests) {
      showErrorAndScroll(
        "Số khách đang vượt quá chỗ trống của lịch khởi hành này.",
        "booking-passengers",
      );
      return;
    }

    // 1. Kiểm tra tính hợp lệ của thông tin liên hệ
    const nextErrors: { name?: string; phone?: string; email?: string } = {};
    if (!contactName.trim()) nextErrors.name = "Vui lòng nhập họ và tên liên hệ.";
    if (!contactPhone.trim()) nextErrors.phone = "Vui lòng nhập số điện thoại.";
    else if (!isValidVietnamesePhone(contactPhone)) nextErrors.phone = "Số điện thoại không đúng định dạng (VD: 0912345678).";
    if (!contactEmail.trim()) nextErrors.email = "Vui lòng nhập email nhận xác nhận.";
    else if (!isValidEmail(contactEmail)) nextErrors.email = "Email không đúng định dạng (VD: example@domain.com).";

    setContactErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      const targetId = firstKey === "name" ? "contact-name" : firstKey === "phone" ? "contact-phone" : "contact-email";
      const msg = nextErrors[firstKey as keyof typeof nextErrors] || "Vui lòng kiểm tra và điền chính xác thông tin liên hệ.";
      showErrorAndScroll(msg, targetId);
      return;
    }

    // 2. Kiểm tra thông tin từng hành khách (Họ tên, Ngày sinh, CCCD)
    const newTravelerErrors: Record<number, { fullName?: string; idNumber?: string; birthday?: string }> = {};
    let firstTravelerError: { message: string; targetId: string } | null = null;

    for (let index = 0; index < travelers.length; index += 1) {
      const traveler = travelers[index];
      const tErrors: { fullName?: string; idNumber?: string; birthday?: string } = {};

      if (!traveler.fullName.trim()) {
        tErrors.fullName = `Vui lòng nhập họ và tên cho hành khách ${index + 1}.`;
        if (!firstTravelerError) {
          firstTravelerError = {
            message: `Vui lòng nhập họ và tên cho hành khách ${index + 1}.`,
            targetId: `traveler-${index}-name`,
          };
        }
      }

      const ageValidation = validateTravelerAge(
        traveler.birthday,
        traveler.type,
        selectedSchedule?.start_date,
      );
      if (!ageValidation.valid) {
        tErrors.birthday = ageValidation.message || "Ngày sinh không phù hợp với độ tuổi.";
        if (!firstTravelerError) {
          firstTravelerError = {
            message: `Hành khách ${index + 1} (${traveler.fullName || (traveler.type === "adult" ? "Người lớn" : traveler.type === "child" ? "Trẻ em" : "Em bé")}): ${ageValidation.message}`,
            targetId: `traveler-${index}-birthday`,
          };
        }
      }

      if (traveler.type === "adult") {
        const travelerId = traveler.idNumber?.trim() || "";
        if (!travelerId) {
          tErrors.idNumber = "Cần có số CCCD.";
          if (!firstTravelerError) {
            firstTravelerError = {
              message: `Hành khách ${index + 1} (${traveler.fullName || "người lớn"}) cần có số CCCD.`,
              targetId: `traveler-${index}-id`,
            };
          }
        } else if (!isValidCitizenId(travelerId)) {
          tErrors.idNumber = "Số CCCD phải gồm 9 hoặc 12 chữ số.";
          if (!firstTravelerError) {
            firstTravelerError = {
              message: `Số CCCD của hành khách ${index + 1} (${traveler.fullName}) phải gồm 9 hoặc 12 chữ số.`,
              targetId: `traveler-${index}-id`,
            };
          }
        }
      }

      if (Object.keys(tErrors).length > 0) {
        newTravelerErrors[index] = tErrors;
      }
    }

    setTravelerErrors(newTravelerErrors);

    if (firstTravelerError) {
      showErrorAndScroll(firstTravelerError.message, firstTravelerError.targetId);
      return;
    }

    const token = getToken();
    if (!token) {
      toast.info("Vui lòng đăng nhập để tiếp tục đặt tour.");
      router.push(
        `/login?callbackUrl=${encodeURIComponent(
          `/booking?tourId=${tour.tour_id}&scheduleId=${selectedSchedule.tour_schedule_id}`,
        )}`,
      );
      return;
    }

    // 3. Kiểm tra trùng lịch khởi hành giữa các tour
    try {
      const conflictRes = await checkBookingConflicts({
        tour_schedule_id: selectedSchedule.tour_schedule_id,
        travelers: travelers.map((t) => ({
          fullName: t.fullName,
          idNumber: t.idNumber?.trim() || undefined,
        })),
      });

      if (conflictRes.hasConflict && conflictRes.conflicts.length > 0) {
        setConflictList(conflictRes.conflicts);
        setConflictModalOpen(true);
        return;
      }
    } catch {
      // Nếu check endpoint có lỗi, createBooking phía server vẫn sẽ bắt và ném conflict
    }

    await executeBooking(false);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb]">
        <Loader2 className="h-10 w-10 animate-spin text-sky-600" />
      </div>
    );
  }

  if (!tour || !selectedSchedule) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb] px-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-8 py-10 text-center shadow-sm">
          <p className="text-lg font-semibold text-slate-900">
            Không có dữ liệu booking phù hợp.
          </p>
          <Link
            href="/tours"
            className="mt-4 inline-flex rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white"
          >
            Quay lại danh sách tour
          </Link>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#f5fbfc] pb-16">
      <div className="bg-[#f5fbfc]">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex min-w-0 items-center gap-2 overflow-hidden text-sm font-medium text-slate-500">
          <Link href="/" className="shrink-0 transition hover:text-sky-700">
            Trang chủ
          </Link>
          <span className="shrink-0">/</span>
          <Link
            href="/tours"
            className="shrink-0 transition hover:text-sky-700"
          >
            Tour
          </Link>
          <span className="shrink-0">/</span>
          <Link
            href={`/tours/${tour.tour_id}`}
            className="truncate transition hover:text-sky-700"
          >
            {tour.name}
          </Link>
          <span className="shrink-0">/</span>
          <span className="shrink-0 text-slate-800">Booking</span>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className="space-y-6">
            <BookingTourInfoCard
              adultUnitPrice={pricing.adultUnitPrice}
              tour={tour}
              selectedSchedule={selectedSchedule}
              seatsLeft={seatsLeft}
            />

            {!getToken() && (
              <InlineNotice tone="error">
                Bạn chưa đăng nhập. Trang này vẫn cho phép nhập thông tin trước,
                nhưng để giữ chỗ và thanh toán bạn sẽ cần đăng nhập.
              </InlineNotice>
            )}

            {submitMessage && (
              <InlineNotice tone={submitTone}>{submitMessage}</InlineNotice>
            )}

            <div id="booking-passengers">
              <BookingPassengerCounts
                schedules={tour.tour_schedules || []}
                selectedSchedule={selectedSchedule}
                onScheduleChange={(schedule) => {
                  if (schedule.tour_schedule_id === selectedSchedule.tour_schedule_id) return;
                  setSelectedSchedule(schedule);
                  setPickupPointId(resolvePickupPoint(schedule)?.pickup_point_id ?? '');
                  setEditingPickup(false);
                  setVoucherResult(null);
                  setVoucherError(null);
                  setSubmitMessage(null);
                }}
                adultCount={adultCount}
                childCount={childCount}
                infantCount={infantCount}
                totalGuests={totalGuests}
                adultUnitPrice={pricing.adultUnitPrice}
                childUnitPrice={pricing.childUnitPrice}
                infantUnitPrice={pricing.infantUnitPrice}
                onCountChange={handleCountChange}
              />
            </div>

            <BookingContactForm
              contactName={contactName}
              contactPhone={contactPhone}
              contactEmail={contactEmail}
              note={note}
              errors={contactErrors}
              onContactNameChange={(val) => {
                setContactName(val);
                setContactErrors((prev) => ({ ...prev, name: undefined }));
                if (!travelers[0]?.fullName || travelers[0]?.fullName === contactName) {
                  updateTraveler(0, "fullName", val);
                }
              }}
              onContactPhoneChange={(val) => {
                setContactPhone(val);
                setContactErrors((prev) => ({ ...prev, phone: undefined }));
              }}
              onContactEmailChange={(val) => {
                setContactEmail(val);
                setContactErrors((prev) => ({ ...prev, email: undefined }));
              }}
              onNoteChange={setNote}
            />

            <BookingPickupPointSection
              selectedSchedule={selectedSchedule}
              pickupPointId={pickupPointId}
              editingPickup={editingPickup}
              onToggleEditingPickup={() => setEditingPickup((v) => !v)}
              onSelectPickupPoint={(pointId) => {
                setPickupPointId(pointId);
                setEditingPickup(false);
              }}
            />

            <BookingTravelersList
              travelers={travelers}
              selectedSchedule={selectedSchedule}
              singleRoomSelections={singleRoomSelections}
              singleRoomUnitPrice={pricing.singleRoomUnitPrice}
              getUnitPrice={getUnitPrice}
              onUpdateTraveler={updateTraveler}
              onUpdateSingleRoomSelection={updateSingleRoomSelection}
              travelerErrors={travelerErrors}
            />

            <BookingExtraServices services={extraServices} selectedIds={selectedExtraIds} onChange={setSelectedExtraIds}
              loading={extrasLoading} error={extrasError} onRetry={() => void loadExtras()} />

            <UserBookingCostumeRentals
              tour={tour}
              selected={selectedCostumes}
              onChange={setSelectedCostumes}
            />

            {membershipError && <InlineNotice tone="error">Không thể tải ưu đãi hội viên. <button type="button" onClick={() => setMembershipRevision(value => value + 1)} className="underline">Thử lại</button></InlineNotice>}
            {voucherPickerOpen && getToken() && !customerId && <BookingMemberVouchers subtotal={pricing.subtotal} total={pricing.total} disabled={voucherLoading || submitting} selectedCode={voucherResult?.code ?? null} selectionError={voucherError} onSelect={handleApplyVoucher} onClose={() => setVoucherPickerOpen(false)} />}

            <UserBookingPointsPayment balance={memberPoints} amount={pricing.beforePoints} points={pricing.pointsUsed} disabled={submitting || membershipLoading || membershipError} onChange={setRequestedPoints} />
            <BookingVoucherAndPayment
              voucherCode={voucherCode}
              voucherLoading={voucherLoading}
              voucherResult={voucherResult}
              voucherError={voucherError}
              paymentMethod={paymentMethod}
              onVoucherCodeChange={(code) => {
                voucherRequest.current++;
                setVoucherLoading(false);
                setVoucherCode(code);
                setVoucherError(null);
                setVoucherResult(null);
              }}
              onApplyVoucher={() => void handleApplyVoucher()}
              onOpenAvailableVouchers={getToken() && !customerId ? () => { setVoucherError(null); setVoucherPickerOpen(true); } : undefined}
              availableVouchersOpen={voucherPickerOpen}
              onPaymentMethodChange={setPaymentMethod}
              memberTier={memberTier}
              pricing={pricing}
            />
          </section>

          <BookingOrderSummary
            tour={tour}
            selectedSchedule={selectedSchedule}
            adultCount={adultCount}
            childCount={childCount}
            infantCount={infantCount}
            totalGuests={totalGuests}
            pricing={pricing}
            submitting={submitting || membershipLoading || membershipError || voucherLoading}
            onSubmitBooking={handleSubmitBooking}
          />
        </div>
      </div>
      </div>

      <BookingConflictModal
        open={conflictModalOpen}
        onClose={() => {
          setConflictModalOpen(false);
          const el = document.getElementById("booking-passengers");
          if (el) {
            el.scrollIntoView({ behavior: "smooth" });
          }
          toast.info("Đã quay lại trang thông tin hành khách để kiểm tra.");
        }}
        onConfirm={async () => {
          setConflictModalOpen(false);
          await executeBooking(true);
        }}
        conflicts={conflictList || []}
        currentTour={tour}
        currentSchedule={selectedSchedule}
        unitPrice={pricing.adultUnitPrice}
      />
    </main>
  );
}

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb]">
          <Loader2 className="h-10 w-10 animate-spin text-sky-600" />
        </div>
      }
    >
      <BookingContent />
    </Suspense>
  );
}
