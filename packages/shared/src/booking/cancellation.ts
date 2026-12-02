export type CancellationPolicyType = "weekday" | "holiday" | "custom";
export type CancellationPenaltyBase = "deposit" | "total";

export interface CancellationPolicyTier {
  id: string;
  minDaysBefore: number;
  maxDaysBefore: number | null;
  penaltyPercent: number;
  refundPercent: number;
  penaltyBase?: CancellationPenaltyBase;
  allowFreeTransfer?: boolean;
  title: string;
  description: string;
}

export interface TourCancellationTiersConfig {
  weekday?: CancellationPolicyTier[];
  holiday?: CancellationPolicyTier[];
}

export const WEEKDAY_CANCELLATION_TIERS: CancellationPolicyTier[] = [
  {
    id: "free_transfer",
    minDaysBefore: 20,
    maxDaysBefore: null,
    penaltyPercent: 0,
    refundPercent: 100,
    penaltyBase: "total",
    allowFreeTransfer: true,
    title: "Trước ngày khởi hành từ 20 ngày trở lên",
    description: "Được chuyển sang các tuyến du lịch khác trước ngày khởi hành 20 ngày: Không mất chi phí",
  },
  {
    id: "deposit_half",
    minDaysBefore: 15,
    maxDaysBefore: 19,
    penaltyPercent: 50,
    refundPercent: 100,
    penaltyBase: "deposit",
    allowFreeTransfer: true,
    title: "Từ 15 đến 19 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 50% tiền cọc tour",
  },
  {
    id: "deposit_full",
    minDaysBefore: 12,
    maxDaysBefore: 14,
    penaltyPercent: 100,
    refundPercent: 100,
    penaltyBase: "deposit",
    allowFreeTransfer: true,
    title: "Từ 12 đến 14 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 100% tiền cọc tour",
  },
  {
    id: "total_50",
    minDaysBefore: 8,
    maxDaysBefore: 11,
    penaltyPercent: 50,
    refundPercent: 50,
    penaltyBase: "total",
    title: "Từ 08 đến 11 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 50% trên giá tour du lịch",
  },
  {
    id: "total_70",
    minDaysBefore: 5,
    maxDaysBefore: 7,
    penaltyPercent: 70,
    refundPercent: 30,
    penaltyBase: "total",
    title: "Từ 05 đến 07 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 70% trên giá tour du lịch",
  },
  {
    id: "total_90",
    minDaysBefore: 2,
    maxDaysBefore: 4,
    penaltyPercent: 90,
    refundPercent: 10,
    penaltyBase: "total",
    title: "Từ 02 đến 04 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 90% trên giá tour du lịch",
  },
  {
    id: "no_refund",
    minDaysBefore: 0,
    maxDaysBefore: 1,
    penaltyPercent: 100,
    refundPercent: 0,
    penaltyBase: "total",
    title: "Trong vòng 1 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 100% trên giá tour du lịch",
  },
];

export const HOLIDAY_CANCELLATION_TIERS: CancellationPolicyTier[] = [
  {
    id: "free_transfer",
    minDaysBefore: 30,
    maxDaysBefore: null,
    penaltyPercent: 0,
    refundPercent: 100,
    penaltyBase: "total",
    allowFreeTransfer: true,
    title: "Trước ngày khởi hành từ 30 ngày trở lên",
    description: "Được chuyển sang các tuyến du lịch khác trước ngày khởi hành 30 ngày: Không mất chi phí",
  },
  {
    id: "deposit_half",
    minDaysBefore: 25,
    maxDaysBefore: 29,
    penaltyPercent: 50,
    refundPercent: 100,
    penaltyBase: "deposit",
    allowFreeTransfer: true,
    title: "Từ 25 đến 29 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 50% tiền cọc tour",
  },
  {
    id: "deposit_full",
    minDaysBefore: 20,
    maxDaysBefore: 24,
    penaltyPercent: 100,
    refundPercent: 100,
    penaltyBase: "deposit",
    allowFreeTransfer: true,
    title: "Từ 20 đến 24 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 100% tiền cọc tour",
  },
  {
    id: "total_50",
    minDaysBefore: 17,
    maxDaysBefore: 19,
    penaltyPercent: 50,
    refundPercent: 50,
    penaltyBase: "total",
    title: "Từ 17 đến 19 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 50% trên giá tour du lịch",
  },
  {
    id: "total_70",
    minDaysBefore: 8,
    maxDaysBefore: 16,
    penaltyPercent: 70,
    refundPercent: 30,
    penaltyBase: "total",
    title: "Từ 08 đến 16 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 70% trên giá tour du lịch",
  },
  {
    id: "total_90",
    minDaysBefore: 2,
    maxDaysBefore: 7,
    penaltyPercent: 90,
    refundPercent: 10,
    penaltyBase: "total",
    title: "Từ 02 đến 07 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 90% trên giá tour du lịch",
  },
  {
    id: "no_refund",
    minDaysBefore: 0,
    maxDaysBefore: 1,
    penaltyPercent: 100,
    refundPercent: 0,
    penaltyBase: "total",
    title: "Trong vòng 1 ngày trước ngày khởi hành",
    description: "Chi phí hủy tour 100% trên giá tour du lịch",
  },
];

export const DEFAULT_CANCELLATION_TIERS: CancellationPolicyTier[] = WEEKDAY_CANCELLATION_TIERS;

export function formatTierRangeLabel(tier: CancellationPolicyTier): string {
  if (tier.maxDaysBefore === null) {
    return `≥ ${tier.minDaysBefore} ngày`;
  }
  if (tier.minDaysBefore <= 0 && (tier.maxDaysBefore ?? 0) <= 1) {
    return tier.maxDaysBefore === 1 ? "≤ 1 ngày" : "< 24 giờ";
  }
  if (tier.minDaysBefore === tier.maxDaysBefore) {
    return `${tier.minDaysBefore} ngày`;
  }
  return `${String(tier.minDaysBefore).padStart(2, "0")} - ${String(tier.maxDaysBefore).padStart(2, "0")} ngày`;
}

export function formatTierPenaltyLabel(tier: CancellationPolicyTier): string {
  if (tier.penaltyPercent === 0) return "Miễn phí (0%)";
  return tier.penaltyBase === "deposit"
    ? `Phạt ${tier.penaltyPercent}% cọc`
    : `Phạt ${tier.penaltyPercent}% đơn`;
}

export function formatCancellationTiersText(tiers: CancellationPolicyTier[]): string {
  const sorted = [...tiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  return sorted
    .map((tier) => {
      if (tier.penaltyPercent === 0 && tier.allowFreeTransfer) {
        return `- Được chuyển sang các tuyến du lịch khác trước ngày khởi hành ${tier.minDaysBefore} ngày: Không mất chi phí.`;
      }
      const action = tier.allowFreeTransfer
        ? "Nếu hủy hoặc chuyển sang các chuyến du lịch khác"
        : "Nếu hủy chuyến du lịch";
      const range =
        tier.maxDaysBefore === null
          ? `từ ${tier.minDaysBefore} ngày trở lên trước ngày khởi hành`
          : tier.minDaysBefore <= 0 && (tier.maxDaysBefore ?? 0) <= 1
            ? "trong vòng 1 ngày trước ngày khởi hành"
            : `trong vòng từ ${String(tier.minDaysBefore).padStart(2, "0")}-${String(tier.maxDaysBefore).padStart(2, "0")} ngày trước ngày khởi hành`;
      const fee =
        tier.penaltyBase === "deposit"
          ? `Chi phí hủy tour ${tier.penaltyPercent}% tiền cọc tour.`
          : `Chi phí hủy tour ${tier.penaltyPercent}% trên giá tour du lịch.`;
      return `- ${action} ${range}: ${fee}`;
    })
    .join("\n");
}

export const DEFAULT_WEEKDAY_POLICY_TEXT = formatCancellationTiersText(WEEKDAY_CANCELLATION_TIERS);
export const DEFAULT_HOLIDAY_POLICY_TEXT = formatCancellationTiersText(HOLIDAY_CANCELLATION_TIERS);

export function resolveScheduleCancellationTiers(params: {
  policyType?: string | null;
  scheduleTiers?: CancellationPolicyTier[] | null;
  tourTiersConfig?: TourCancellationTiersConfig | null;
}): { policyType: CancellationPolicyType; tiers: CancellationPolicyTier[] } {
  const rawType = params.policyType;
  const policyType: CancellationPolicyType =
    rawType === "holiday" || rawType === "custom" ? rawType : "weekday";

  if (policyType === "custom" && Array.isArray(params.scheduleTiers) && params.scheduleTiers.length > 0) {
    return { policyType, tiers: params.scheduleTiers };
  }
  if (policyType === "holiday") {
    const customHoliday = params.tourTiersConfig?.holiday;
    return {
      policyType,
      tiers: Array.isArray(customHoliday) && customHoliday.length > 0 ? customHoliday : HOLIDAY_CANCELLATION_TIERS,
    };
  }
  const customWeekday = params.tourTiersConfig?.weekday;
  return {
    policyType: "weekday",
    tiers: Array.isArray(customWeekday) && customWeekday.length > 0 ? customWeekday : WEEKDAY_CANCELLATION_TIERS,
  };
}

export interface CancellationEstimate {
  daysRemaining: number;
  hoursRemaining: number;
  isDeparted: boolean;
  isGracePeriod: boolean;
  tier: CancellationPolicyTier;
  paidAmount: number;
  depositPercent: number;
  depositAmount: number;
  penaltyAmount: number;
  refundAmount: number;
  canCancelInstantly: boolean;
  canRequestRefund: boolean;
}

export function calculateCancellationEstimate(params: {
  startDate: string | Date;
  totalAmount: number | string | any;
  isPaid: boolean;
  now?: Date;
  bookedAt?: string | Date | null;
  cutOffHours?: number | null;
  depositPercent?: number | null;
  tiers?: CancellationPolicyTier[];
}): CancellationEstimate {
  const now = params.now || new Date();
  const start = new Date(params.startDate);
  const paidAmount = Math.max(0, Math.round(Number(params.totalAmount) || 0));
  const depositPercent = Math.min(100, Math.max(0, Math.round(Number(params.depositPercent ?? 50))));
  const depositAmount = Math.round((paidAmount * depositPercent) / 100);

  const diffMs = start.getTime() - now.getTime();
  const hoursRemaining = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60)));
  const isDeparted = diffMs <= 0;
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

  const tiers = params.tiers?.length ? params.tiers : DEFAULT_CANCELLATION_TIERS;
  const sortedDesc = [...tiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  let matchedTier = sortedDesc[sortedDesc.length - 1];
  if (!isDeparted && diffMs >= 24 * 60 * 60 * 1000) {
    matchedTier =
      sortedDesc.find((t) => t.minDaysBefore > 0 && diffMs >= t.minDaysBefore * 86400000) ||
      matchedTier;
  }

  const cutOffHours = Math.max(1, Number(params.cutOffHours ?? 24));
  let isGracePeriod = false;
  if (params.isPaid && !isDeparted && params.bookedAt) {
    const bookedDate = new Date(params.bookedAt);
    const sinceBookedMs = now.getTime() - bookedDate.getTime();
    if (
      Number.isFinite(bookedDate.getTime()) &&
      sinceBookedMs >= 0 &&
      sinceBookedMs <= 24 * 60 * 60 * 1000 &&
      diffMs >= cutOffHours * 60 * 60 * 1000
    ) {
      isGracePeriod = true;
    }
  }

  let penaltyAmount = 0;
  if (!isGracePeriod) {
    const baseAmount = matchedTier.penaltyBase === "deposit" ? depositAmount : paidAmount;
    penaltyAmount = Math.min(
      paidAmount,
      Math.round((baseAmount * matchedTier.penaltyPercent) / 100),
    );
  }
  const refundAmount = Math.max(0, paidAmount - penaltyAmount);

  return {
    daysRemaining,
    hoursRemaining,
    isDeparted,
    isGracePeriod,
    tier: matchedTier,
    paidAmount,
    depositPercent,
    depositAmount,
    penaltyAmount,
    refundAmount,
    canCancelInstantly: !params.isPaid && !isDeparted,
    canRequestRefund: params.isPaid && !isDeparted,
  };
}

export interface CancelBookingPayload {
  reason: string;
  travelerIds?: number[];
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  estimatedRefundAmount?: number;
}

export const CANCELLATION_REASONS = [
  "Bận việc gia đình đột xuất",
  "Lý do sức khỏe / y tế cá nhân",
  "Thay đổi kế hoạch nghỉ phép / công việc",
  "Đặt nhầm ngày hoặc thông tin chuyến đi",
  "Thời tiết không thuận lợi",
  "Lý do khác",
];

export const ADMIN_OPERATOR_CANCEL_REASONS = [
  "Thời tiết xấu / Bão lũ thiên tai bất khả kháng",
  "Không đủ số lượng khách tối thiểu để khởi hành đoàn",
  "Hãng hàng không hủy chuyến / Trục trặc phương tiện vận tải",
  "Điểm đến gặp sự cố an ninh / Dịch bệnh bất khả kháng",
  "Trục trặc kỹ thuật và an toàn vận hành tour",
  "Lý do vận hành khác từ công ty",
];

export const ADMIN_CUSTOMER_CANCEL_REASONS = [
  "Khách hàng yêu cầu hủy qua hotline / tin nhắn",
  "Khách có việc đột xuất / sức khỏe không tham gia được",
  "Khách thay đổi kế hoạch nghỉ phép / công việc",
  "Khách yêu cầu dời ngày / chuyển sang tour khác",
  "Lý do cá nhân khác của khách hàng",
];

export const ADMIN_CANCELLATION_REASONS = [
  "Khách hàng yêu cầu hủy qua hotline / tin nhắn",
  "Khách có việc đột xuất / sức khỏe không tham gia được",
  "Tour bị hủy do thời tiết xấu / bất khả kháng",
  "Không đủ số lượng khách tối thiểu để khởi hành",
  "Khách yêu cầu đổi ngày / chuyển sang tour khác",
  "Lý do kỹ thuật hoặc điều hành vận hành",
  "Lý do khác",
];

export const ADMIN_PENDING_CANCEL_REASONS = [
  "Quá thời hạn 12h giữ chỗ chưa thanh toán",
  "Khách hàng liên hệ báo hủy / không tham gia",
  "Không liên lạc được với khách hàng để xác nhận",
  "Khách đặt nhầm thông tin hoặc trùng đơn",
  "Khách yêu cầu đổi lịch trình / chuyển tour khác",
  "Lý do khác",
];

export const POPULAR_VIETNAMESE_BANKS = [
  "Vietcombank (VCB)",
  "MB Bank (MB)",
  "Techcombank (TCB)",
  "VietinBank (CTG)",
  "BIDV",
  "Agribank",
  "ACB",
  "VPBank",
  "TPBank",
  "Sacombank",
  "VIB",
  "HDBank",
  "SHB",
  "OCB",
  "MSB",
  "SeABank",
  "Khác",
];
