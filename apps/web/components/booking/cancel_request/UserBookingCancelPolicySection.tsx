"use client";

import { Clock } from "lucide-react";
import { formatVND } from "@/lib/utils/currency";
import {
  DEFAULT_CANCELLATION_TIERS,
  formatTierPenaltyLabel,
  formatTierRangeLabel,
  type CancellationEstimate,
  type CancellationPolicyTier,
} from "shared";
import type { BookingCancelPolicyTheme } from "@/lib/booking/client/useBookingCancelPolicy";

export interface BookingCancelPolicySectionProps {
  estimate: CancellationEstimate;
  isPaid: boolean;
  totalAmount: number;
  theme: BookingCancelPolicyTheme;
  refundLabel?: string;
  tiers?: CancellationPolicyTier[];
  policyType?: string;
  className?: string;
}

export function BookingCancelPolicySection({
  estimate,
  isPaid,
  totalAmount,
  theme,
  refundLabel = "Số tiền thực nhận",
  tiers,
  policyType,
  className = "",
}: BookingCancelPolicySectionProps) {
  const activeTiers = tiers?.length ? tiers : DEFAULT_CANCELLATION_TIERS;
  const policyLabel =
    policyType === "holiday"
      ? "Chính sách Lễ, Tết"
      : policyType === "custom"
        ? "Chính sách riêng"
        : "Chính sách Ngày thường";
  return (
    <div className={`space-y-4 ${className}`}>
      {/* Thẻ đếm ngược thời gian & 3 ô phân tích chi phí */}
      <div
        className={`rounded-[14px] border ${theme.cardBorder} ${theme.cardBg} p-4.5 shadow-2xs space-y-3.5`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className={`flex items-center gap-1.5 font-bold ${theme.timeColor}`}>
            <Clock size={16} className={theme.clockColor} />
            {estimate.daysRemaining > 0
              ? `Còn ${estimate.daysRemaining} ngày trước giờ khởi hành`
              : "Tour khởi hành trong vòng 24h hoặc đã qua ngày"}
          </span>
          <span className={`rounded-full px-3 py-1 font-extrabold ${theme.penaltyPill}`}>
            {theme.penaltyPillText}
          </span>
        </div>

        {/* Bảng phân tích chi phí 4 ô (có tiền cọc quy định) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          {/* Ô 1: Đã thanh toán / Giá trị đơn */}
          <div className="rounded-lg bg-white/95 p-3 border border-slate-200/80 shadow-2xs">
            <span className="block text-[11px] text-slate-500 font-medium truncate">
              {isPaid ? "Đã thanh toán" : "Giá trị đơn"}
            </span>
            <span className="block text-xs sm:text-sm font-extrabold text-slate-800 mt-0.5">
              {formatVND(isPaid ? estimate.paidAmount : totalAmount)}
            </span>
          </div>

          {/* Ô 2: Tiền cọc quy định */}
          <div className="rounded-lg bg-amber-50/80 p-3 border border-amber-200/80 shadow-2xs text-amber-900">
            <span className="block text-[11px] font-medium truncate">
              Tiền cọc ({estimate.depositPercent}%)
            </span>
            <span className="block text-xs sm:text-sm font-extrabold text-amber-700 mt-0.5">
              {formatVND(estimate.depositAmount)}
            </span>
          </div>

          {/* Ô 3: Phí hủy */}
          <div
            className={`rounded-lg p-3 border shadow-2xs ${
              isPaid && estimate.penaltyAmount > 0
                ? "bg-rose-50/90 border-rose-200 text-rose-700"
                : "bg-white/95 border-slate-200/80 text-slate-700"
            }`}
          >
            <span className="block text-[11px] font-medium truncate">
              {!isPaid || estimate.isGracePeriod
                ? "Phí hủy (0%)"
                : estimate.tier.penaltyBase === "deposit"
                  ? `Phí hủy (${estimate.tier.penaltyPercent}% cọc)`
                  : `Phí hủy (${estimate.tier.penaltyPercent}% đơn)`}
            </span>
            <span
              className={`block text-xs sm:text-sm font-extrabold mt-0.5 ${
                isPaid && estimate.penaltyAmount > 0
                  ? "text-rose-600"
                  : "text-slate-800"
              }`}
            >
              {isPaid && estimate.penaltyAmount > 0
                ? `-${formatVND(estimate.penaltyAmount)}`
                : "0 đ"}
            </span>
          </div>

          {/* Ô 4: Số tiền thực nhận */}
          <div className="rounded-lg bg-emerald-50/95 p-3 border border-emerald-300 shadow-2xs text-emerald-800">
            <span className="block text-[11px] font-bold truncate">
              {isPaid ? refundLabel : "Cần thanh toán"}
            </span>
            <span className="block text-xs sm:text-sm font-black text-emerald-600 mt-0.5">
              {formatVND(isPaid ? estimate.refundAmount : 0)}
            </span>
          </div>
        </div>

        {/* Diễn giải lưu ý / chính sách áp dụng */}
        <p className={`text-[11px] leading-relaxed p-2.5 rounded-lg border ${theme.ruleBg}`}>
          <strong>Lưu ý:</strong>{" "}
          {!isPaid
            ? "Đơn hàng chưa thanh toán nên có thể hủy bất cứ lúc nào mà không mất bất kỳ khoản phí nào."
            : estimate.isGracePeriod
              ? "Đơn hàng đang trong thời gian ân hạn 24 giờ kể từ lúc thanh toán (và còn trước hạn chốt nhận khách) nên được hỗ trợ hủy miễn phí 100%."
              : `${estimate.tier.description}.${estimate.tier.allowFreeTransfer ? " Hỗ trợ chuyển sang tuyến du lịch khác miễn phí nếu còn đủ thời gian theo quy định." : ""}`}
        </p>
      </div>

      {/* BẢNG QUY ĐỊNH HOÀN HỦY TOUR */}
      <div className="rounded-[14px] border border-[#e1edfc] bg-slate-50/60 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Bảng quy định hoàn hủy ({policyLabel})
          </span>
          {!isPaid && (
            <span className="text-[10px] font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded-full">
              Chưa thanh toán: Miễn phí hủy
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 text-center text-[10px]">
          {activeTiers.map((tier) => {
            const isCurrent = !estimate.isGracePeriod && tier.id === estimate.tier.id;
            return (
              <div
                key={tier.id}
                className={`rounded-lg p-2 border transition ${
                  isCurrent
                    ? theme.activeTierClass
                    : "bg-white border-slate-200 text-slate-600 opacity-75"
                }`}
              >
                <span className="block font-semibold">
                  {formatTierRangeLabel(tier)}
                </span>
                <span
                  className={`block font-black mt-0.5 ${
                    tier.penaltyPercent === 0
                      ? "text-emerald-600"
                      : tier.penaltyPercent === 100 && tier.penaltyBase !== "deposit"
                      ? "text-rose-600"
                      : "text-amber-700"
                  }`}
                >
                  {formatTierPenaltyLabel(tier)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

