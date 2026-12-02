import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ValidationPipe } from "@nestjs/common";
import type { TourIntent } from "shared";
import { AiChatService } from "../src/modules/ai-chat/ai-chat.service";
import { AiChatTours } from "../src/modules/ai-chat/ai-chat-tours.service";
import { directIntent, isIndependentTourSearch, normalizeInterpretedIntent, parseTourCategoryQuestion } from "../src/modules/ai-chat/ai-chat-intent";
import { AiChatDto, AiChatImageDto } from "../src/modules/ai-chat/ai-chat.dto";

const intent = (changes: Partial<TourIntent> = {}): TourIntent => ({
  ...directIntent, themes: [], intent: "search", ...changes,
});
function schedule(id = 1, tourId = id, changes: Record<string, any> = {}) {
  return {
    tour_schedule_id: id, start_date: new Date(`2099-12-${String(Math.min(id, 28)).padStart(2, "0")}T01:00:00Z`),
    status: 1, quota: 30, booked_count: 0, price: 3_000_000, cover_image_url: null,
    departure_location: { name: "Hồ Chí Minh", slug: "ho-chi-minh" },
    flash_deals: null, schedule_promotions: null,
    tour_schedule_prices: [{ passenger_type: "CHILD", price: 1_500_000 }],
    tours: {
      tour_id: tourId, status: 1, name: `Tour Đà Lạt ${tourId}`, code: `DL${tourId}`, tour_type: "domestic",
      summary: "Tour gia đình", description: "", best_for: "gia đình", best_time: "", cut_off_hours: 24,
      duration_days: 3, duration_nights: 2, rating_avg: 4.5, rating_count: 10, transports: null,
      tour_images: [], tour_destinations: [{ locations: { name: "Đà Lạt", slug: "da-lat", locations: null } }],
    }, ...changes,
  };
}
function engine(rows = [schedule()]) {
  const queries: any[] = [];
  const prisma = {
    tour_schedules: {
      fields: { booked_count: "booked_count" },
      findMany: async (query: any) => {
        queries.push(query);
        const where = query.where;
        let found = rows.filter(row => row.status === where.status && row.tours.status === 1
          && (where.tour_id === undefined || row.tours.tour_id === where.tour_id)
          && (where.tour_schedule_id === undefined || row.tour_schedule_id === where.tour_schedule_id)
          && row.start_date >= where.start_date.gte && (!where.start_date.lt || row.start_date < where.start_date.lt)
          && row.quota > row.booked_count
          && (!where.tours.duration_days || row.tours.duration_days === where.tours.duration_days)
          && (!where.tours.tour_type || (typeof where.tours.tour_type === "string"
            ? row.tours.tour_type === where.tours.tour_type : where.tours.tour_type.in.includes(row.tours.tour_type))))
          .sort((a, b) => a.start_date.getTime() - b.start_date.getTime() || a.tour_schedule_id - b.tour_schedule_id);
        if (query.cursor) found = found.slice(found.findIndex(row => row.tour_schedule_id === query.cursor.tour_schedule_id) + query.skip);
        return found.slice(0, query.take);
      },
    },
    tour_itineraries: { findMany: async () => rows.map(row => ({
      tour_schedule_id: row.tour_schedule_id, title: "Tham quan Đồi chè Cầu Đất", content: "", activities: [],
    })) },
  };
  const vouchers = {
    getPublicHomeVouchers: async () => ({ vouchers: [] }),
    validatePublicVoucher: async () => { throw new Error("Unexpected voucher validation"); },
  };
  const tours = new AiChatTours(prisma as any);
  const chat = new AiChatService(tours, vouchers as any);
  const interpret = (answer: Partial<TourIntent>) => {
    (chat as any).interpret = async () => intent(answer);
  };
  return { chat, tours, queries, interpret, vouchers };
}

test("a new outbound search with guest counts never quotes the old domestic selection", async () => {
  const outbound = schedule(2);
  outbound.tours.tour_type = "outbound";
  const app = engine([schedule(), outbound]);
  app.interpret({ tour_type: "outbound", adults: 2 });
  const response = await app.chat.ask({ message: "Tìm tour nước ngoài cho 2 người lớn", tourReference: { tourId: 1, scheduleId: 1 } });
  assert.deepEqual(response.tours.map(t => t.id), [2]);
  assert.equal(response.context?.intent, "search");
  assert.equal(app.queries[0].where.tour_id, undefined);
});

test("refining a budget keeps destination and party, replacing conflicting budget fields", () => {
  const result = normalizeInterpretedIntent("Dưới 5 triệu thì sao", intent({
    context_mode: "refine", max_per_person: 5_000_000, budget_type: "under",
  }), intent({ destination: "Đà Lạt", target_budget: 8_000_000, adults: 2, children: 1 }));
  assert.equal(result.destination, "Đà Lạt");
  assert.equal(result.adults, 2);
  assert.equal(result.children, 1);
  assert.equal(result.target_budget, null);
  assert.equal(result.use_selected_tour, false);
});

test("new searches do not inherit the old party or voucher", () => {
  const result = normalizeInterpretedIntent("Tìm tour khác", intent(), intent({ adults: 4, children: 2, voucher_code: "OLD" }));
  assert.equal(result.adults, null);
  assert.equal(result.voucher_code, null);
});

test("repeating an unpriced outbound query releases the earlier 10m budget across turns", async () => {
  const domestic = schedule(1, 1, { price: 8_990_000 });
  const outbound = schedule(2, 2, { price: 20_000_000 });
  outbound.tours.tour_type = "outbound";
  outbound.tours.name = "Khám phá Nhật Bản";
  outbound.tours.tour_destinations = [{ locations: { name: "Nhật Bản", slug: "nhat-ban", locations: null } }];
  const app = engine([domestic, outbound]);
  app.interpret({ target_budget: 10_000_000, budget_type: "around" });
  let response = await app.chat.ask({ message: "Tìm tour khoảng 10tr" });
  assert.deepEqual(response.tours.map(tour => tour.id), [1]);

  app.interpret({ context_mode: "refine", tour_type: "outbound", target_budget: 10_000_000, budget_type: "around" });
  response = await app.chat.ask({ message: "Tìm tour nước ngoài khoảng 10tr", context: response.context,
    recentTours: response.recentTours, tourReference: response.tourReference });
  assert.equal(response.tours.length, 0);

  for (const message of ["tour nước ngoài có ko", "z có tour nước ngoài ko", "Tìm tour nước ngoài"]) {
    response = await app.chat.ask({ message, context: response.context,
      previousQuestions: ["Tìm tour khoảng 10tr", "Tìm tour nước ngoài khoảng 10tr"],
      recentTours: response.recentTours, tourReference: response.tourReference });
    assert.deepEqual(response.tours.map(tour => tour.id), [2], message);
    assert.equal(response.context?.context_mode, "new");
    assert.equal(response.context?.target_budget, null);
    assert.equal(response.context?.max_per_person, null);
    assert.equal(response.context?.max_total, null);
  }
});

test("a new complete search does not send old filters, questions or selection to the model", async () => {
  const app = engine();
  let received: any[] = [];
  (app.chat as any).interpret = async (...args: any[]) => {
    received = args;
    return intent({ context_mode: "refine", destination: "Đà Lạt", target_budget: 10_000_000, budget_type: "around" });
  };
  const response = await app.chat.ask({ message: "Tìm tour Đà Lạt", context: intent({ target_budget: 10_000_000 }),
    previousQuestions: ["Tour khoảng 10tr"], recentTours: [{ tourId: 99, scheduleId: 99 }], tourReference: { tourId: 99 } });
  assert.deepEqual(received.slice(1), [[], 0, false, undefined]);
  assert.equal(response.context?.context_mode, "new");
  assert.equal(response.context?.target_budget, null);
  assert.deepEqual(response.tours.map(tour => tour.id), [1]);
});

test("a real date refinement still keeps the outbound scope and budget", async () => {
  const nearby = schedule(1, 1, { price: 9_000_000 });
  const expensive = schedule(2, 2, { price: 20_000_000 });
  nearby.tours.tour_type = expensive.tours.tour_type = "outbound";
  const app = engine([nearby, expensive]);
  const context = intent({ tour_type: "outbound", target_budget: 10_000_000, budget_type: "around" });
  app.interpret({ context_mode: "refine", departure_from: "2099-12-01", departure_until: "2099-12-31" });
  const response = await app.chat.ask({ message: "Tháng sau thì sao", context });
  assert.equal(response.context?.target_budget, 10_000_000);
  assert.equal(response.context?.tour_type, "outbound");
  assert.deepEqual(response.tours.map(tour => tour.id), [1]);
});

test("simple category questions clear every stale filter and need no model", async () => {
  for (const [message, tour_type] of [["z có tour nước ngoài ko", "outbound"],
    ["có tour quốc tế không", "outbound"], ["tour nội địa có ko", "domestic"]] as const) {
    const row = schedule(1, 1, { price: 20_000_000 });
    row.tours.tour_type = tour_type;
    const app = engine([row]);
    (app.chat as any).interpret = () => { throw new Error("Category availability must not call AI"); };
    const response = await app.chat.ask({ message, tourReference: { tourId: 999, scheduleId: 999 },
      context: intent({ destination: "Nơi khác", departure: "Nơi khác", tour_name: "Tour cũ", duration_days: 1,
        departure_from: "2099-12-31", departure_until: "2099-12-31", adults: 100, children: 100,
        themes: ["không liên quan"], voucher_code: "OLD", target_budget: 10_000_000, budget_type: "around" }) });
    assert.deepEqual(response.tours.map(tour => tour.id), [1]);
    assert.deepEqual(response.context, intent({ tour_type }));
  }
});

test("category parsing never discards explicitly stated filters or tour follow-ups", () => {
  for (const message of ["Tour nước ngoài khoảng 10tr", "Tour nước ngoài 3 ngày", "Tour nước ngoài này",
    "Visa tour nước ngoài", "Tour nước ngoài cùng ngân sách đó", "Tour nước ngoài khởi hành tháng sau"]) {
    assert.equal(parseTourCategoryQuestion(message), null, message);
  }
  for (const message of ["Tour này có gì?", "Tour nước ngoài cùng ngân sách đó", "Tháng sau thì sao", "Visa tour nước ngoài"]) {
    assert.equal(isIndependentTourSearch(message), false, message);
  }
});

test("an explicit same-budget reference keeps its price constraint when asking for outbound tours", async () => {
  const nearby = schedule(1, 1, { price: 9_000_000 });
  const expensive = schedule(2, 2, { price: 20_000_000 });
  nearby.tours.tour_type = expensive.tours.tour_type = "outbound";
  const app = engine([nearby, expensive]);
  app.interpret({ context_mode: "refine", tour_type: "outbound" });
  const response = await app.chat.ask({ message: "Tour nước ngoài cùng ngân sách đó",
    context: intent({ target_budget: 10_000_000, budget_type: "around" }) });
  assert.equal(response.context?.target_budget, 10_000_000);
  assert.deepEqual(response.tours.map(tour => tour.id), [1]);
});

test("additive follow-up uses final interpreted party, not the number in 'thêm 1'", async () => {
  const app = engine();
  app.interpret({ intent: "quote", context_mode: "followup", use_selected_tour: true, adults: 3, children: 1 });
  const response = await app.chat.ask({ message: "Thêm 1 người lớn", tourReference: { tourId: 1, scheduleId: 1 }, context: intent({ adults: 2, children: 1 }) });
  assert.match(response.reply, /Người lớn: 3/);
  assert.match(response.reply, /Trẻ em: 1/);
  assert.match(response.reply, /10\.500\.000/);
});

test("group-budget clarification persists and remains a search after counts arrive", async () => {
  const app = engine();
  app.interpret({ max_total: 8_000_000, destination: "Đà Lạt" });
  const first = await app.chat.ask({ message: "Tour Đà Lạt dưới 8 triệu cho cả nhóm" });
  assert.equal(first.nextAction, "party");
  app.interpret({ context_mode: "refine", adults: 2, children: 1 });
  const second = await app.chat.ask({ message: "2 người lớn, 1 trẻ em", context: first.context });
  assert.equal(second.context?.max_total, 8_000_000);
  assert.equal(second.context?.intent, "search");
  assert.equal(second.tours.length, 1);
});

test("greeting needs no model and preserves the selected tour and search list", async () => {
  const app = engine();
  (app.chat as any).interpret = () => { throw new Error("Must not call the model"); };
  const reference = { tourId: 1, scheduleId: 1 };
  const response = await app.chat.ask({ message: "Xin chào", tourReference: reference, recentTours: [reference], context: intent({ destination: "Đà Lạt" }) });
  assert.deepEqual(response.tourReference, reference);
  assert.deepEqual(response.recentTours, [reference]);
  assert.equal(response.context?.destination, "Đà Lạt");
  assert.equal(app.queries.length, 0);
});

test("offers quick action needs no model", async () => {
  const app = engine();
  (app.chat as any).interpret = () => { throw new Error("Must not call the model"); };
  await app.chat.ask({ message: "Xem ưu đãi hiện có", action: "offers" });
});

test("malformed stored context is rejected before invoking AI or catalog", async () => {
  const app = engine();
  await assert.rejects(app.chat.ask({ message: "Tìm tour", context: { adults: -1 } as any }), BadRequestException);
  assert.equal(app.queries.length, 0);
});

test("selected tour policies stay available when its departure has no seats", async () => {
  const app = engine([schedule(1, 1, { booked_count: 30 })]);
  (app.tours as any).advise = async () => "Chính sách của tour đã chọn";
  app.interpret({ intent: "advice", topic: "policies", use_selected_tour: true, context_mode: "followup" });
  const response = await app.chat.ask({ message: "Chính sách hủy tour này?", tourReference: { tourId: 1, scheduleId: 1 } });
  assert.match(response.reply, /Chính sách/);
  assert.equal(app.queries.length, 0);
});

test("reversed date ranges return a clarification without catalog queries", async () => {
  const app = engine();
  app.interpret({ departure_from: "2099-12-20", departure_until: "2099-12-01" });
  const response = await app.chat.ask({ message: "Tìm tour theo ngày" });
  assert.match(response.reply, /khoảng ngày/);
  assert.equal(app.queries.length, 0);
});

test("best budget departure is considered even on a later catalog page", async () => {
  const early = schedule(1, 1, { price: 18_000_000, start_date: new Date("2099-12-01") });
  const filler = Array.from({ length: 99 }, (_, i) => schedule(i + 2, i + 2, { price: 100_000_000, start_date: new Date("2099-12-02") }));
  const later = schedule(101, 1, { price: 10_000_000, start_date: new Date("2099-12-03") });
  const app = engine([early, ...filler, later]);
  const found = await app.tours.find(intent({ target_budget: 10_000_000, budget_type: "around" }));
  assert.deepEqual(found.map(row => row.card.schedule_id), [101]);
  assert.equal(app.queries.length, 2);
  assert.equal(app.queries[0].take, 100);
});

test("exact budgets never widen into nearby prices", async () => {
  const app = engine([schedule(), schedule(2, 2, { price: 3_500_000 })]);
  const found = await app.tours.find(intent({ target_budget: 3_000_000, budget_type: "exact" }));
  assert.deepEqual(found.map(row => row.card.id), [1]);
});

test("approximate budgets include both 2.5m boundaries and rank the nearest prices first", async () => {
  const prices = [7_499_000, 7_500_000, 8_990_000, 10_000_000, 12_500_000, 12_501_000];
  const app = engine(prices.map((price, index) => schedule(index + 1, index + 1, { price })));
  const found = await app.tours.find(intent({ target_budget: 10_000_000, budget_type: "around" }));
  assert.deepEqual(found.map(row => row.card.price), [10_000_000, 8_990_000, 7_500_000, 12_500_000]);
});

test("approximate tolerance stays fixed at 2.5m for larger budgets", async () => {
  const prices = [16_000_000, 17_500_000, 19_990_000, 22_500_000, 25_000_000];
  const app = engine(prices.map((price, index) => schedule(index + 1, index + 1, { price })));
  const found = await app.tours.find(intent({ target_budget: 20_000_000, budget_type: "around" }));
  assert.deepEqual(found.map(row => row.card.price), [19_990_000, 17_500_000, 22_500_000]);
});

test("small approximate budgets still allow the full 2.5m tolerance", async () => {
  const prices = [500_000, 3_500_000, 3_501_000];
  const app = engine(prices.map((price, index) => schedule(index + 1, index + 1, { price })));
  const found = await app.tours.find(intent({ target_budget: 1_000_000, budget_type: "around" }));
  assert.deepEqual(found.map(row => row.card.price), [500_000, 3_500_000]);
});

test("casual tour-price questions find nearby prices even if the model labels the amount exact or under", async () => {
  for (const budget_type of ["exact", "under"] as const) {
    for (const message of ["có tour du lịch nào cỡ 10tr ko", "có tour nào 10tr không"]) {
      const app = engine([schedule(1, 1, { price: 8_990_000 }), schedule(2, 2, { price: 10_500_000 })]);
      app.interpret(budget_type === "exact" ? { target_budget: 10_000_000, budget_type }
        : { max_per_person: 10_000_000, budget_type });
      const response = await app.chat.ask({ message });
      assert.equal(response.context?.budget_type, "around");
      assert.equal(response.context?.max_per_person, null);
      assert.deepEqual(response.tours.map(tour => tour.price), [10_500_000, 8_990_000]);
    }
  }
});

test("explicit upper limits never admit tours above the requested ceiling", async () => {
  const app = engine([schedule(1, 1, { price: 8_990_000 }), schedule(2, 2, { price: 10_500_000 })]);
  app.interpret({ max_per_person: 10_000_000, budget_type: "under" });
  const response = await app.chat.ask({ message: "Tour dưới 10tr" });
  assert.equal(response.context?.budget_type, "under");
  assert.deepEqual(response.tours.map(tour => tour.price), [8_990_000]);
});

test("explicit exact-price questions preserve exact matching", async () => {
  const app = engine([schedule(1, 1, { price: 8_990_000 }), schedule(2, 2, { price: 10_000_000 })]);
  app.interpret({ target_budget: 10_000_000, budget_type: "exact" });
  const response = await app.chat.ask({ message: "Tìm tour giá đúng 10tr" });
  assert.equal(response.context?.budget_type, "exact");
  assert.deepEqual(response.tours.map(tour => tour.price), [10_000_000]);
});

test("approximate wording never relaxes the total group budget", () => {
  const result = normalizeInterpretedIntent("Tour cỡ 10tr cho cả nhóm", intent({ max_total: 10_000_000, adults: 2 }));
  assert.equal(result.max_total, 10_000_000);
  assert.equal(result.target_budget, null);
});

test("cutoff and party capacity apply to all schedules", async () => {
  const app = engine([schedule(1, 1, { start_date: new Date(Date.now() + 3600000) }), schedule(2, 2, { quota: 2 }), schedule(3)]);
  const found = await app.tours.find(intent(), undefined, { adults: 2, children: 1, infants: 0 });
  assert.deepEqual(found.map(row => row.card.id), [3]);
});

test("incomplete child prices are disclosed and cannot validate a voucher against an estimate", async () => {
  const app = engine([schedule(1, 1, { tour_schedule_prices: [] })]);
  app.interpret({ intent: "quote", context_mode: "followup", use_selected_tour: true, adults: 2, children: 1, voucher_code: "TEST" });
  const response = await app.chat.ask({ message: "Tính giá cho 2 người lớn 1 trẻ em với mã TEST", tourReference: { tourId: 1, scheduleId: 1 } });
  assert.match(response.reply, /tạm tính/);
  assert.match(response.reply, /Chưa áp dụng mã TEST/);
});

test("image searches honor accompanying budget, duration and guest counts", async () => {
  const app = engine([schedule(), schedule(2, 2, { price: 7_000_000 })]);
  (app.chat as any).recognizeImage = async () => ({ identified: true, landmark_name: "Đồi chè Cầu Đất", city_province: "Đà Lạt", aliases: [], description: "Địa danh Đà Lạt" });
  app.interpret({ max_per_person: 4_000_000, budget_type: "under", duration_days: 3, adults: 2 });
  const response = await app.chat.askWithImage({ buffer: Buffer.from("fake"), mimetype: "image/jpeg", size: 4 } as any, "Tour 3 ngày dưới 4 triệu cho 2 người");
  assert.deepEqual(response.tours.map(row => row.id), [1]);
  assert.equal(response.context?.max_per_person, 4_000_000);
  assert.equal(response.context?.destination, "Đà Lạt");
});

test("DTO validation covers text, image captions and nested references", async () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  for (const [metatype, value] of [[AiChatDto, { message: "x".repeat(1001) }],
    [AiChatImageDto, { message: "x".repeat(1001) }], [AiChatDto, { message: "Tour", recentTours: [{ tourId: -1 }] }]] as const) {
    await assert.rejects(pipe.transform(value, { type: "body", metatype }), BadRequestException);
  }
});

test("an unavailable destination cannot borrow policies from unrelated tours", async () => {
  const app = engine([]);
  app.interpret({ intent: "advice", topic: "policies", destination: "Nhật Bản", policy_key: "register" });
  (app.tours as any).advisePolicies = () => { throw new Error("Must not fall back to all tour policies"); };
  const response = await app.chat.ask({ message: "Tour Nhật Bản có cần visa không?" });
  assert.match(response.reply, /chưa tìm thấy tour/);
});

test("image group clarification retains the recognized area", async () => {
  const app = engine();
  (app.chat as any).recognizeImage = async () => ({ identified: true, landmark_name: "Đồi chè Cầu Đất", city_province: "Đà Lạt", aliases: [] });
  app.interpret({ max_total: 10_000_000 });
  const response = await app.chat.askWithImage({ buffer: Buffer.from("fake"), mimetype: "image/jpeg", size: 4 } as any, "Dưới 10 triệu cho cả nhóm");
  assert.equal(response.nextAction, "party");
  assert.equal(response.context?.destination, "Đà Lạt");
  assert.equal(app.queries.length, 0);
});

test("selecting a tour by position keeps the original list available after advice", async () => {
  const app = engine();
  (app.tours as any).advise = async () => "Lịch trình tour 2";
  app.interpret({ intent: "advice", topic: "itinerary", context_mode: "followup", tour_position: 2 });
  const recentTours = [{ tourId: 1, scheduleId: 1 }, { tourId: 2, scheduleId: 2 }];
  const response = await app.chat.ask({ message: "Lịch trình tour thứ 2", recentTours });
  assert.deepEqual(response.tourReference, recentTours[1]);
  assert.deepEqual(response.recentTours, recentTours);
});

test("quick quote uses no model and respects explicit child counts", async () => {
  const app = engine();
  (app.chat as any).interpret = () => { throw new Error("Must not call the model"); };
  const response = await app.chat.ask({ message: "2 người lớn, 1 trẻ em", action: "quote", tourReference: { tourId: 1, scheduleId: 1 } });
  assert.match(response.reply, /7\.500\.000/);
});
