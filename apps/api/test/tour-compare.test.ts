import "reflect-metadata";
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { BadRequestException, NotFoundException, ValidationPipe } from "@nestjs/common";
import { TourCompareService } from "../src/modules/tour-ai/tour-compare.service";
import { TourCompareDto } from "../src/modules/tour-ai/dto/tour-compare.dto";

const originalFetch = global.fetch;
const originalUrl = process.env.AI_SERVICE_URL;
const originalToken = process.env.AI_SERVICE_TOKEN;
beforeEach(() => { process.env.AI_SERVICE_URL = "http://ai.invalid"; process.env.AI_SERVICE_TOKEN = "test"; });
afterEach(() => {
  global.fetch = originalFetch;
  for (const [key, value] of [["AI_SERVICE_URL", originalUrl], ["AI_SERVICE_TOKEN", originalToken]]) {
    if (value == null) delete process.env[key!]; else process.env[key!] = value;
  }
});

function schedule(id: number, changes: Record<string, any> = {}) {
  return { tour_schedule_id: id * 10, start_date: new Date("2099-12-10T01:00:00Z"), price: 2_000_000,
    quota: 30, booked_count: 3, status: 1, cover_image_url: null, departure_location: { name: "Cần Thơ" },
    tour_schedule_prices: [{ passenger_type: "ADULT", price: 2_000_000 }], flash_deals: null, schedule_promotions: null, ...changes };
}
function tour(id: number, changes: Record<string, any> = {}) {
  return { tour_id: id, status: 1, name: `Hành trình ${id}`, code: `T${id}`, summary: "Trải nghiệm địa phương",
    description: "Mô tả", base_price: 2_500_000, duration_days: 3, duration_nights: 2, cut_off_hours: 24,
    cuisine_info: "Bữa ăn đặc sản", best_for: null, transport_info: null, departure_locations: { name: "Hà Nội" },
    transports: { name: "Xe tham khảo" }, tour_destinations: [{ locations: { name: "Đà Lạt" } }],
    tour_images: [{ image_url: "/tour.jpg" }], tour_amenities: [],
    tour_policies: [{ policy_type: "included", content: "<p>Vé tham quan</p><p>Ăn theo lịch trình</p>" }],
    tour_schedules: [schedule(id)], ...changes };
}
function detail(id: number, changes: Record<string, any> = {}) {
  return { tour_schedule_id: id * 10, use_tour_amenities: true, tour_schedule_amenities: [],
    tour_schedule_hotels: [{ hotels: { name: "Khách sạn Hoa", star_rating: 3 } }],
    tour_schedule_transports: [{ transports: { name: "Xe theo lịch" } }],
    tour_itineraries: [{ day_number: 1, title: "Chợ nổi", content: "Đi thuyền", meals: "Sáng, trưa",
      activities: [{ title: "Tham quan chợ nổi" }] }], ...changes };
}
function engine(records = [tour(1), tour(2)], details = [detail(1), detail(2)]) {
  const queries: any[] = [];
  const prisma = {
    tours: { findMany: async (query: any) => {
      queries.push({ kind: "tours", query });
      return records.filter(t => query.where.tour_id.in.includes(t.tour_id) && t.status === 1)
        .map(t => ({ ...t, tour_schedules: t.tour_schedules.filter((s: any) =>
          s.status === 1 && s.start_date >= query.select.tour_schedules.where.start_date.gte && s.quota > s.booked_count) }));
    } },
    tour_schedules: { fields: { booked_count: "booked_count" }, findMany: async (query: any) => {
      queries.push({ kind: "details", query });
      return details.filter(row => query.where.tour_schedule_id.in.includes(row.tour_schedule_id));
    } },
  };
  return { service: new TourCompareService(prisma as any), queries };
}
function aiAnalysis(ids = [1, 2]) {
  return { verdict: { summary: "Hai hành trình khác nhau về tuyến điểm.", best_for: ids.map(id => ({
    tour_id: id, tour_name: "Tên sai từ mô hình", recommendation: `Chọn theo tuyến điểm ${id}.`,
    strengths: ["Có lịch trình công bố."], considerations: [],
  })) }, key_tradeoff: "Ưu tiên tuyến điểm và quỹ thời gian của bạn." };
}
function provider(response: any = aiAnalysis(), status = 200) {
  const calls: any[] = [];
  global.fetch = (async (_url: any, init: any) => {
    calls.push(JSON.parse(init.body));
    return new Response(JSON.stringify(response), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return calls;
}

test("catalog comparison has complete aligned cells without calling AI", async () => {
  global.fetch = (async () => { throw new Error("Must not call provider"); }) as typeof fetch;
  const result = await engine().service.compare([2, 1], false);
  assert.deepEqual(result.tours.map(t => t.tour_id), [2, 1]);
  assert.equal(result.analysis_source, "catalog");
  assert.equal(result.criteria_matrix.length, 9);
  for (const row of result.criteria_matrix) assert.deepEqual(Object.keys(row.values).sort(), ["1", "2"]);
  assert.match(result.criteria_matrix.find(row => row.key === "hotel")!.values[1], /Khách sạn Hoa.*3 sao/);
  assert.match(result.criteria_matrix.find(row => row.key === "cuisine")!.values[1], /Bữa ăn đặc sản/);
  assert.match(result.criteria_matrix.find(row => row.key === "experiences")!.values[1], /Chợ nổi/);
  assert.doesNotMatch(JSON.stringify(result.criteria_matrix), /<p>/);
});

test("current adult price, promotion, departure and booking link use the same eligible schedule", async () => {
  const record = tour(1);
  record.tour_schedules = [schedule(1, { tour_schedule_id: 9, start_date: new Date(Date.now() + 3600000) }),
    schedule(1, { price: 9_000_000, tour_schedule_prices: [{ passenger_type: "ADULT", price: 3_000_000 }],
      flash_deals: { discount_type: "percentage", discount_value: 10 } })];
  const result = await engine([record, tour(2)]).service.compare([1, 2], false);
  assert.equal(result.tours[0].price, 2_700_000);
  assert.equal(result.tours[0].original_price, 3_000_000);
  assert.equal(result.tours[0].departure_name, "Cần Thơ");
  assert.equal(result.tours[0].schedule_id, 10);
  assert.equal(result.tours[0].booking_link, "/booking?tourId=1&scheduleId=10");
});

test("full or cutoff departures cannot be booked; unknown price is not invented as zero", async () => {
  const result = await engine([tour(1, { base_price: 0, tour_schedules: [schedule(1, { booked_count: 30 })] }), tour(2)])
    .service.compare([1, 2], false);
  assert.equal(result.tours[0].price, null);
  assert.equal(result.tours[0].price_basis, "unpublished");
  assert.equal(result.tours[0].bookable, false);
  assert.equal(result.tours[0].booking_link, null);
  assert.ok(result.criteria_matrix.find(row => row.key === "price")!.missing_tour_ids.includes(1));
});

test("missing hotels never inherit cuisine or an invented hotel standard", async () => {
  const result = await engine([tour(1), tour(2)], [detail(1, { tour_schedule_hotels: [] }), detail(2)])
    .service.compare([1, 2], false);
  const row = result.criteria_matrix.find(row => row.key === "hotel")!;
  assert.equal(row.values[1], "Chưa cập nhật");
  assert.deepEqual(row.missing_tour_ids, [1]);
  assert.equal(row.is_different, true);
  assert.doesNotMatch(JSON.stringify(result), /khách sạn tiêu chuẩn|nghỉ dưỡng thong thả|dịch vụ đầy đủ/);
});

test("schedule amenities override tour-level services when configured", async () => {
  const result = await engine([tour(1, { tour_amenities: [{ kind: "cuisine", title: "Ăn", content: "Bữa ăn cũ" }] }), tour(2)],
    [detail(1, { use_tour_amenities: false, tour_schedule_amenities: [{ kind: "cuisine", title: "Ăn", content: "Bữa ăn riêng của lịch" }] }), detail(2)])
    .service.compare([1, 2], false);
  assert.equal(result.criteria_matrix.find(row => row.key === "cuisine")!.values[1], "Bữa ăn riêng của lịch");
});

test("empty amenity headings are not service facts and disabled inheritance does not restore old meals", async () => {
  const records = [tour(1, { tour_amenities: [{ kind: "hotel", title: "Lưu trú", content: "" }] }), tour(2)];
  const result = await engine(records, [detail(1, { tour_schedule_hotels: [] }), detail(2, {
    use_tour_amenities: false, tour_itineraries: [],
  })]).service.compare([1, 2], false);
  assert.equal(result.criteria_matrix.find(row => row.key === "hotel")!.values[1], "Chưa cập nhật");
  assert.equal(result.criteria_matrix.find(row => row.key === "cuisine")!.values[2], "Chưa cập nhật");
});

test("invalid AI matrix keys cannot blank the factual comparison", async () => {
  const calls = provider({ ...aiAnalysis(), criteria_matrix: [{ criterion: "Hotel", values: { "tour one": "Luxury" } }] });
  const result = await engine().service.compare([1, 2]);
  assert.equal(result.analysis_source, "ai");
  assert.equal(result.verdict.best_for[0].tour_name, "Hành trình 1");
  assert.match(result.criteria_matrix.find(row => row.key === "hotel")!.values[1], /Khách sạn Hoa/);
  assert.match(calls[0].tours[0].itinerary_summary[0], /Chợ nổi/);
  assert.match(calls[0].tours[0].hotel, /3 sao/);
  assert.equal(calls[0].tours[0].cuisine, "Bữa ăn đặc sản");
});

test("unknown or duplicate AI tour IDs safely retain the catalog analysis", async () => {
  for (const ids of [[1, 999], [1, 1]]) {
    provider(aiAnalysis(ids));
    const result = await engine().service.compare([1, 2]);
    assert.equal(result.analysis_source, "catalog");
    assert.deepEqual(result.verdict.best_for.map(item => item.tour_id), [1, 2]);
  }
});

test("provider failure does not hide the comparison or invent premium service", async () => {
  provider({}, 503);
  const expensive = tour(2, { tour_schedules: [schedule(2, { tour_schedule_prices: [{ passenger_type: "ADULT", price: 5_000_000 }] })] });
  const result = await engine([tour(1), expensive]).service.compare([1, 2]);
  assert.equal(result.analysis_source, "catalog");
  assert.match(result.verdict.summary, /3\.000\.000/);
  assert.doesNotMatch(JSON.stringify(result.verdict), /tiện nghi hơn|nghỉ dưỡng|thong thả|dịch vụ đầy đủ/);
});

test("analysis cache is order-independent while every response preserves selection order", async () => {
  const calls = provider();
  const { service, queries } = engine();
  await service.compare([1, 2]);
  const reversed = await service.compare([2, 1]);
  assert.equal(calls.length, 1);
  assert.equal(queries.filter(query => query.kind === "tours").length, 2);
  assert.deepEqual(reversed.tours.map(tour => tour.tour_id), [2, 1]);
  assert.deepEqual(reversed.verdict.best_for.map(tour => tour.tour_id), [2, 1]);
});

test("price changes invalidate old analysis immediately instead of keeping a 24h ID cache", async () => {
  const records = [tour(1), tour(2)];
  const calls = provider();
  const { service } = engine(records);
  await service.compare([1, 2]);
  records[0].tour_schedules[0].tour_schedule_prices[0].price = 1_500_000;
  const latest = await service.compare([1, 2]);
  assert.equal(latest.tours[0].price, 1_500_000);
  assert.equal(calls.length, 2);
});

test("concurrent comparisons coalesce the same AI request", async () => {
  let calls = 0;
  global.fetch = (async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 5));
    return new Response(JSON.stringify(aiAnalysis()));
  }) as typeof fetch;
  const { service } = engine();
  const results = await Promise.all([service.compare([1, 2]), service.compare([2, 1])]);
  assert.equal(calls, 1);
  assert.ok(results.every(result => result.analysis_source === "ai"));
});

test("missing requested tours are reported instead of silently comparing a different set", async () => {
  await assert.rejects(engine().service.compare([1, 2, 3], false), NotFoundException);
});

test("DTO validation rejects invalid IDs, oversized sets and invalid analysis flags", async () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  for (const body of [{ tourIds: [1, -1] }, { tourIds: [1, 0] }, { tourIds: [1, 2, 3, 4, 5] },
    { tourIds: [1, 2], includeAnalysis: "true" }]) {
    await assert.rejects(pipe.transform(body, { type: "body", metatype: TourCompareDto }), BadRequestException);
  }
});
