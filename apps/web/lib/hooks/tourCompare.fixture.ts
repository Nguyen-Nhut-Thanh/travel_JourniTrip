import type { TourCompareResult } from "shared";

export const comparisonFixture: TourCompareResult = {
  tours: [1, 2].map(id => ({ tour_id: id, name: id === 1 ? "Khám phá văn hóa miệt vườn và chợ nổi miền Tây" : "Núi Bà Đen và Hồ Dầu Tiếng", code: `T${id}`,
    image_url: id === 1 ? "/images/blog/related-phu-quoc.jpg" : "/images/blog/related-ninh-binh.jpg", price: id === 1 ? 2_890_000 : 2_790_000, price_basis: "schedule", duration: "2 ngày 1 đêm",
    duration_days: 2, duration_nights: 1, departure_name: "Cần Thơ", departure_date: "2099-12-10T01:00:00Z", schedule_id: id,
    remaining_seats: 20, bookable: true, booking_link: `/booking?tourId=${id}&scheduleId=${id}`, link: `/tours/${id}` })),
  criteria_matrix: [
    { key: "price", criterion: "Giá người lớn", values: { 1: "2.890.000 đ / khách", 2: "2.790.000 đ / khách" }, is_different: true, missing_tour_ids: [], best_tour_ids: [2] },
    { key: "transport", criterion: "Di chuyển", values: { 1: "Xe du lịch", 2: "Xe du lịch" }, is_different: false, missing_tour_ids: [] },
    { key: "hotel", criterion: "Lưu trú", values: { 1: "Khách sạn Hoa (3 sao)", 2: "Chưa cập nhật" }, is_different: true, missing_tour_ids: [2] },
    { key: "duration", criterion: "Thời gian", values: { 1: "2 ngày 1 đêm", 2: "2 ngày 1 đêm" }, is_different: false, missing_tour_ids: [] },
    { key: "departure", criterion: "Lịch khởi hành", values: { 1: "10/12/2099\nTừ Cần Thơ", 2: "10/12/2099\nTừ Cần Thơ" }, is_different: false, missing_tour_ids: [] },
    { key: "cuisine", criterion: "Ăn uống", values: { 1: "Ẩm thực miền Tây theo lịch trình", 2: "Ăn theo chương trình" }, is_different: true, missing_tour_ids: [] },
    { key: "experiences", criterion: "Điểm nhấn hành trình", values: { 1: "Ngày 1: Khám phá chợ nổi và miệt vườn\nNgày 2: Trải nghiệm văn hóa sông nước", 2: "Ngày 1: Tham quan Núi Bà Đen\nNgày 2: Khám phá Hồ Dầu Tiếng" }, is_different: true, missing_tour_ids: [] },
    { key: "included", criterion: "Giá bao gồm", values: { 1: "Xe du lịch\nLưu trú 1 đêm\nBữa ăn theo lịch trình\nVé tham quan\nHướng dẫn viên", 2: "Xe du lịch\nVé tham quan\nĂn theo chương trình" }, is_different: true, missing_tour_ids: [] },
    { key: "excluded", criterion: "Chi phí cần lưu ý", values: { 1: "Chi tiêu cá nhân, các bữa ăn ngoài chương trình", 2: "Chi tiêu cá nhân, dịch vụ ngoài chương trình" }, is_different: true, missing_tour_ids: [] },
  ],
  verdict: { summary: "Giá chênh 100.000 đ/khách. Hai tour cùng thời lượng 2 ngày.", best_for: [1, 2].map(id => ({
    tour_id: id, tour_name: `Tour ${id}`, recommendation: "Chọn theo tuyến điểm bạn quan tâm.", strengths: ["Lịch trình được công bố."], considerations: [],
  })) },
  key_tradeoff: "Cùng số ngày, hãy đối chiếu điểm tham quan và dịch vụ bao gồm.",
  analysis_source: "catalog", compared_at: "2099-12-01T01:00:00Z",
};
