import type { TourCompareAnalysis, TourCompareItemSummary, TourCompareMatrixRow } from "shared";

export const MISSING_COMPARE_VALUE = "Chưa cập nhật";
const vnd = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

export function compareText(value: string | null | undefined, limit = 1200): string {
  const text = (value ?? "").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?\s*>|<\/(?:p|div|li|h[1-6])>/gi, "\n").replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .split("\n").map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text;
}

export type CompareTourData = {
  tour_id: number;
  name: string;
  code: string;
  price: number | null;
  price_basis: TourCompareItemSummary["price_basis"];
  duration: string;
  duration_days: number;
  departure: string;
  departure_date: string | null;
  bookable: boolean;
  summary: string;
  best_for: string;
  destinations: string[];
  transport: string;
  hotel: string;
  cuisine: string;
  itinerary_summary: string[];
  included: string[];
  excluded: string[];
};

export function buildComparisonMatrix(tours: CompareTourData[]): TourCompareMatrixRow[] {
  const prices = tours.filter(t => t.price_basis === "schedule" && t.price != null);
  const lowest = prices.length > 1 ? Math.min(...prices.map(t => t.price!)) : null;
  const fields: [string, string, (tour: CompareTourData) => string][] = [
    ["price", "Giá người lớn", t => t.price == null ? "" : `${vnd.format(t.price)} / khách${t.price_basis === "reference" ? " (tham khảo)" : ""}`],
    ["duration", "Thời gian", t => t.duration],
    ["departure", "Lịch khởi hành", t => t.departure_date
      ? `${new Date(t.departure_date).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}\nTừ ${t.departure}`
      : "Chưa có lịch còn nhận khách"],
    ["transport", "Di chuyển", t => t.transport],
    ["hotel", "Lưu trú", t => t.hotel],
    ["cuisine", "Ăn uống", t => t.cuisine],
    ["experiences", "Điểm nhấn hành trình", t => t.itinerary_summary.length ? t.itinerary_summary.join("\n") : t.destinations.join(" → ") || t.summary],
    ["included", "Giá bao gồm", t => t.included.join("\n")],
    ["excluded", "Chi phí cần lưu ý", t => t.excluded.join("\n")],
  ];
  return fields.map(([key, criterion, get]) => {
    const values = Object.fromEntries(tours.map(t => [t.tour_id, get(t) || MISSING_COMPARE_VALUE]));
    const normalize = (text: string) => text.toLocaleLowerCase("vi-VN").replace(/\s+/g, " ").trim();
    return {
      key, criterion, values,
      is_different: new Set(Object.values(values).map(normalize)).size > 1,
      missing_tour_ids: tours.filter(t => !get(t)).map(t => t.tour_id),
      best_tour_ids: key === "price" && lowest != null ? prices.filter(t => t.price === lowest).map(t => t.tour_id) : [],
    };
  });
}

export function buildCatalogAnalysis(tours: CompareTourData[]): TourCompareAnalysis {
  const priced = tours.filter(t => t.bookable && t.price != null);
  const low = priced.length > 1 ? Math.min(...priced.map(t => t.price!)) : null;
  const high = priced.length > 1 ? Math.max(...priced.map(t => t.price!)) : null;
  const minDays = Math.min(...tours.map(t => t.duration_days));
  const maxDays = Math.max(...tours.map(t => t.duration_days));
  const priceSummary = low != null && high != null
    ? high > low ? `Giá người lớn chênh ${vnd.format(high - low)}/khách giữa các lịch được so sánh.` : "Các lịch đang mở bán có cùng giá người lớn."
    : "Cần xác nhận giá cho các tour chưa có lịch mở bán.";
  const durationSummary = minDays === maxDays ? `Các tour cùng thời lượng ${minDays} ngày.`
    : `Thời lượng từ ${minDays} đến ${maxDays} ngày; chọn theo quỹ thời gian của bạn.`;
  return {
    verdict: {
      summary: `${priceSummary} ${durationSummary}`,
      best_for: tours.map(t => {
        const strengths: string[] = [];
        const considerations: string[] = [];
        if (low != null && high != null && high > low && t.bookable && t.price === low) strengths.push(`Giá thấp nhất trong nhóm: ${vnd.format(t.price)}/khách.`);
        if (t.duration_days === minDays && minDays < maxDays) strengths.push(`Chuyến đi gọn trong ${t.duration_days} ngày.`);
        if (t.destinations.length) strengths.push(`Tuyến điểm: ${t.destinations.slice(0, 3).join(" → ")}.`);
        if (low != null && t.bookable && t.price != null && t.price > low) considerations.push(`Cao hơn lựa chọn thấp nhất ${vnd.format(t.price - low)}/khách.`);
        if (!t.bookable) considerations.push("Chưa có lịch khởi hành còn nhận khách; cần liên hệ trước khi đặt.");
        if (!t.hotel) considerations.push("Thông tin lưu trú chưa được công bố.");
        if (!t.excluded.length) considerations.push("Chi phí ngoài giá tour chưa được cập nhật; nên xác nhận trước khi đặt.");
        return {
          tour_id: t.tour_id, tour_name: t.name,
          recommendation: t.best_for || (t.bookable && t.price === low && low !== high
            ? "Phù hợp khi bạn ưu tiên tiết kiệm tiền tour."
            : t.duration_days === minDays && minDays < maxDays ? "Phù hợp nếu bạn có ít ngày cho chuyến đi."
              : "Chọn nếu tuyến điểm và các dịch vụ được công bố phù hợp với nhu cầu của bạn."),
          strengths: strengths.slice(0, 3), considerations: considerations.slice(0, 3),
        };
      }),
    },
    key_tradeoff: `${priceSummary} ${minDays < maxDays ? "Tour dài hơn cần thêm thời gian; giá cao hơn chưa đủ để kết luận dịch vụ tốt hơn." : "Cùng thời lượng, nên ưu tiên tuyến điểm, lưu trú và những khoản đã bao gồm trong giá."}`,
  };
}
