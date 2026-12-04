import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { canonicalVietnamProvince, VIETNAM_PROVINCES } from "shared";
import type { TourIntent } from "shared";
import { AiChatService } from "../src/modules/ai-chat/ai-chat.service";
import { AiChatTours } from "../src/modules/ai-chat/ai-chat-tours.service";
import { directIntent, isIndependentTourSearch, normalizeInterpretedIntent, parseTourCategoryQuestion } from "../src/modules/ai-chat/ai-chat-intent";
import { AiChatDto, AiChatImageDto } from "../src/modules/ai-chat/ai-chat.dto";
import { parseTourRegionQuestion, regionLocationIds } from "../src/modules/ai-chat/ai-chat-regions";
import { parseTourDuration } from "../src/modules/ai-chat/ai-chat-duration";

const regionLocations = [
  { location_id: 1, parent_id: null, slug: "viet-nam", country_code: "VN" },
  { location_id: 2, parent_id: 1, slug: "mien-bac", country_code: "VN" },
  { location_id: 3, parent_id: 1, slug: "mien-trung", country_code: "VN" },
  { location_id: 4, parent_id: 1, slug: "mien-nam", country_code: "VN" },
  { location_id: 20, parent_id: 2, slug: "ha-noi", country_code: "VN" },
  { location_id: 30, parent_id: 3, slug: "da-nang", country_code: "VN" },
  { location_id: 40, parent_id: 4, slug: "ho-chi-minh", country_code: "VN" },
  { location_id: 21, parent_id: 20, slug: "quan-tham-quan", country_code: null },
  { location_id: 22, parent_id: 21, slug: "phuong-tham-quan", country_code: null },
  { location_id: 23, parent_id: 22, slug: "diem-tham-quan", country_code: null },
  { location_id: 50, parent_id: null, slug: "nhat-ban", country_code: "JP" },
];

const intent = (changes: Partial<TourIntent> = {}): TourIntent => ({
  ...directIntent, themes: [], intent: "search", ...changes,
});
function durationSchedule(id: number, days: number, nights: number) {
  const row = schedule(id);
  row.tours.duration_days = days;
  row.tours.duration_nights = nights;
  return row;
}

test("duration notation understands ranges, day/night abbreviations and explicit limits", () => {
  for (const message of ["tour 3n2đ", "có tour đi 3n2d ko", "3 ngày 2 đêm"]) {
    assert.deepEqual(parseTourDuration(message), { duration_days: 3, duration_days_until: null, duration_nights: 2, duration_mode: "around" });
  }
  assert.equal(parseTourDuration("5n6d")?.duration_nights, 6);
  assert.equal(parseTourDuration("đúng 3 ngày")?.duration_mode, "exact");
  assert.equal(parseTourDuration("tối đa 4 ngày")?.duration_mode, "under");
  assert.equal(parseTourDuration("đi 3–4 ngày")?.duration_days_until, 4);
  for (const message of ["khởi hành ngày 10/12/2026", "khởi hành sau 3 ngày", "đi 3 ngày nữa", "tour 5.000.000 đ"]) assert.equal(parseTourDuration(message), null);
});

test("duration availability returns nearby day/night tours, ranks closest first and excludes distant tours", async () => {
  const app = engine([durationSchedule(1, 4, 3), durationSchedule(2, 6, 5), durationSchedule(3, 6, 6),
    durationSchedule(4, 5, 6), durationSchedule(5, 9, 8), durationSchedule(6, 4, 0)]);
  (app.chat as any).interpret = () => { throw new Error("Simple duration availability needs no model"); };
  const response = await app.chat.ask({ message: "có tour đi 5n6d ko" });
  assert.equal(response.tours[0].id, 4);
  assert.deepEqual(response.tours.map(row => row.id).sort(), [1, 2, 3, 4]);
  assert.match(response.reply, /thời lượng gần 5 ngày 6 đêm/);
  assert.match(response.reply, /4 ngày 3 đêm/);
});

test("a stated duration range stays inside its endpoints; exact and maximum limits remain strict", async () => {
  const rows = [durationSchedule(1, 2, 1), durationSchedule(2, 3, 2), durationSchedule(3, 4, 3), durationSchedule(4, 5, 4)];
  const app = engine(rows);
  let response = await app.chat.ask({ message: "có tour đi 3-4 ngày gì ko" });
  assert.deepEqual(response.tours.map(row => row.id).sort(), [2, 3]);
  response = await app.chat.ask({ message: "tour đúng 3 ngày 2 đêm" });
  assert.deepEqual(response.tours.map(row => row.id), [2]);
  response = await app.chat.ask({ message: "tour tối đa 3 ngày" });
  assert.deepEqual(response.tours.map(row => row.id).sort(), [1, 2]);
});

test("changing day/night duration keeps the destination and budget while replacing the old duration group", async () => {
  const app = engine([durationSchedule(1, 3, 2), durationSchedule(2, 6, 5)]);
  const previous = intent({ destination: "Đà Lạt", target_budget: 3_000_000, budget_type: "around",
    duration_days: 6, duration_nights: 5, duration_days_until: 7, duration_mode: "exact" });
  const response = await app.chat.ask({ message: "có tour đi 3n2đ ko", context: previous });
  assert.deepEqual(response.tours.map(row => row.id), [1]);
  assert.equal(response.context?.destination, "Đà Lạt");
  assert.equal(response.context?.target_budget, 3_000_000);
  assert.equal(response.context?.duration_nights, 2);
  assert.equal(response.context?.duration_days_until, null);
  const next = normalizeInterpretedIntent("4 ngày thì sao", intent({ context_mode: "refine" }), response.context);
  assert.equal(next.duration_nights, null);
  assert.equal(next.duration_days, 4);
  const budget = normalizeInterpretedIntent("dưới 5tr thì sao", intent({ context_mode: "refine", max_per_person: 5_000_000 }), next);
  assert.equal(budget.duration_days, 4);
  const ceiling = normalizeInterpretedIntent("3n2d thì sao", intent({ context_mode: "refine" }),
    intent({ max_per_person: 4_000_000, budget_type: "under" }));
  assert.equal(ceiling.max_per_person, 4_000_000);
  assert.equal(ceiling.budget_type, "under");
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
function engine(rows = [schedule()], locations = regionLocations) {
  const queries: any[] = [];
  const prisma = {
    locations: { findMany: async () => locations },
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
          && (!where.departure_location_id || where.departure_location_id.in.includes(row.departure_location.location_id))
          && (!where.tours.tour_destinations || row.tours.tour_destinations.some((item: any) =>
            where.tours.tour_destinations.some.location_id.in.includes(item.locations.location_id)))
          && (!where.tours.duration_days || (typeof where.tours.duration_days === "number" ? row.tours.duration_days === where.tours.duration_days
            : (where.tours.duration_days.gte == null || row.tours.duration_days >= where.tours.duration_days.gte) && row.tours.duration_days <= where.tours.duration_days.lte))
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

function regionalSchedule(id: number, locationId: number, departureId = 40) {
  const row: any = schedule(id);
  row.tours.name = `Hành trình ${id}`;
  row.tours.tour_destinations = [{ locations: { location_id: locationId, name: "Điểm tham quan", slug: "diem-tham-quan", locations: null } }];
  row.departure_location = { location_id: departureId, name: "Điểm khởi hành", slug: "diem-khoi-hanh" };
  return row;
}

test("region availability uses destination ancestry, never title words or the departure region", async () => {
  const north = regionalSchedule(1, 23);
  const central = regionalSchedule(2, 30, 20);
  const south = regionalSchedule(3, 40, 30);
  south.tours.name = "Miền Bắc trong tên quảng cáo";
  const foreign = regionalSchedule(4, 50, 20);
  foreign.tours.tour_type = "outbound";
  for (const [message, id, destination_region] of [["có tour miền bắc ko", 1, "north"],
    ["tour mien trung co k", 2, "central"], ["tour Nam Bộ có không", 3, "south"]] as const) {
    const app = engine([north, central, south, foreign]);
    (app.chat as any).interpret = () => { throw new Error("Simple region availability needs no provider"); };
    const response = await app.chat.ask({ message, context: intent({ destination: "Đà Lạt", target_budget: 1_000_000 }),
      tourReference: { tourId: 99 }, previousQuestions: ["Tìm tour dưới 1tr"] });
    assert.deepEqual(response.tours.map(tour => tour.id), [id], message);
    assert.equal(response.context?.destination_region, destination_region);
    assert.equal(response.context?.destination, null);
    assert.equal(response.context?.target_budget, null);
    assert.ok(app.queries[0].where.tours.tour_destinations.some.location_id.in.length);
  }
});

test("destination and departure regions are separate filters and specific departures stay active", async () => {
  const app = engine([regionalSchedule(1, 30, 20), regionalSchedule(2, 30, 40), regionalSchedule(3, 23, 40)]);
  const response = await app.chat.ask({ message: "có tour miền Trung khởi hành từ miền Bắc không" });
  assert.deepEqual(response.tours.map(tour => tour.id), [1]);
  assert.equal(response.context?.destination_region, "central");
  assert.equal(response.context?.departure_region, "north");
  const filtered = await app.tours.find(intent({ destination_region: "central", departure: "Không có nơi này" }));
  assert.equal(filtered.length, 0);
});

test("region refinements replace the old destination while keeping budget, dates and party", async () => {
  const app = engine([regionalSchedule(1, 23), regionalSchedule(2, 30)]);
  app.interpret({ context_mode: "refine", destination: "Miền Bắc" });
  const response = await app.chat.ask({ message: "còn miền Bắc thì sao", context: intent({ destination: "Đà Lạt",
    destination_region: "central", target_budget: 3_000_000, budget_type: "around", adults: 2,
    departure_from: "2099-12-01", departure_until: "2099-12-31" }) });
  assert.deepEqual(response.tours.map(tour => tour.id), [1]);
  assert.equal(response.context?.destination, null);
  assert.equal(response.context?.destination_region, "north");
  assert.equal(response.context?.adults, 2);
  assert.equal(response.context?.target_budget, 3_000_000);
  assert.equal(response.context?.departure_until, "2099-12-31");
  const budgetOnly = normalizeInterpretedIntent("dưới 5tr thì sao", intent({ context_mode: "refine", max_per_person: 5_000_000 }), response.context);
  assert.equal(budgetOnly.destination_region, "north");
});

test("switching to a city or outbound tours clears conflicting inherited Vietnam region filters", () => {
  const previous = intent({ destination_region: "north", departure_region: "central", departure: "Huế" });
  const city = normalizeInterpretedIntent("Đà Lạt thì sao", intent({ context_mode: "refine", destination: "Đà Lạt" }), previous);
  assert.equal(city.destination_region, null);
  const outbound = normalizeInterpretedIntent("tour nước ngoài cùng ngân sách đó", intent({ context_mode: "refine", tour_type: "outbound" }), previous);
  assert.equal(outbound.destination_region, null);
  assert.equal(outbound.tour_type, "outbound");
  const departure = normalizeInterpretedIntent("khởi hành từ Hà Nội thì sao", intent({ context_mode: "refine", departure: "Hà Nội" }), previous);
  assert.equal(departure.departure_region, null);
});

test("complex region searches keep explicit constraints and do not confuse city names with regions", async () => {
  for (const message of ["Tour miền Trung dưới 5tr", "Tour miền Bắc 3 ngày", "Tour miền Nam này",
    "Tour miền Bắc cùng ngân sách đó", "Tour Bắc Giang", "Tour Bắc Ninh", "Miền Trung tháng sau"]) {
    assert.equal(parseTourRegionQuestion(message), null, message);
  }
  const cheap = regionalSchedule(1, 30);
  const expensive = regionalSchedule(2, 30);
  expensive.price = 6_000_000;
  const app = engine([cheap, expensive, regionalSchedule(3, 23)]);
  app.interpret({ destination: "miền Trung", max_per_person: 4_000_000, budget_type: "under" });
  const response = await app.chat.ask({ message: "Tour miền Trung dưới 4tr" });
  assert.deepEqual(response.tours.map(tour => tour.id), [1]);
  assert.equal(response.context?.destination_region, "central");
  const foreign = normalizeInterpretedIntent("tour miền bắc Nhật Bản", intent({ destination: "Nhật Bản", tour_type: "outbound" }));
  assert.equal(foreign.destination_region, null);
  const foreignFromNorth = normalizeInterpretedIntent("tour Nhật Bản khởi hành từ miền Bắc",
    intent({ destination: "Nhật Bản", tour_type: "outbound" }));
  assert.equal(foreignFromNorth.destination_region, null);
  assert.equal(foreignFromNorth.departure_region, "north");
  assert.equal(foreignFromNorth.tour_type, "outbound");
});

test("empty regional results never fall back to unrelated tours or the selected tour", async () => {
  for (const locations of [regionLocations, []]) {
    const app = engine([regionalSchedule(1, 40)], locations);
    const response = await app.chat.ask({ message: "có tour miền Bắc ko", tourReference: { tourId: 1, scheduleId: 1 } });
    assert.deepEqual(response.tours, []);
    assert.equal(response.tourReference, undefined);
    assert.match(response.reply, /miền Bắc/);
  }
});

test("region hierarchy traversal stops on cycles and ignores foreign children", () => {
  const graph = [...regionLocations, { location_id: 60, parent_id: 2, slug: "foreign-bad-parent", country_code: "JP" },
    { location_id: 2, parent_id: 23, slug: "cycle", country_code: "VN" }];
  assert.deepEqual(regionLocationIds(graph, "north"), [2, 20, 21, 22, 23]);
});

test("shared post-merger names cover 34 provinces and retain tourist landmarks", () => {
  assert.equal(VIETNAM_PROVINCES.length, 34);
  assert.equal(new Set(VIETNAM_PROVINCES.map(row => row.code)).size, 34);
  for (const [oldName, current] of [["Bắc Giang", "Bắc Ninh"], ["Quảng Nam", "Đà Nẵng"],
    ["tỉnh Kiên Giang", "An Giang"], ["Đắk Nông", "Lâm Đồng"], ["Bình Dương", "Hồ Chí Minh"]]) {
    assert.equal(canonicalVietnamProvince(oldName), current);
  }
  for (const landmark of ["Đà Lạt", "Hội An", "Phú Quốc", "Nha Trang"]) assert.equal(canonicalVietnamProvince(landmark), null);
});

test("old province inputs and catalog ancestors resolve to the current province without title-only matches", async () => {
  const old = regionalSchedule(1, 31);
  old.tours.tour_destinations[0].locations = { name: "Hội An", slug: "hoi-an", locations: {
    name: "Quảng Nam", slug: "quang-nam", locations: null,
  } };
  const current = regionalSchedule(2, 30);
  current.tours.tour_destinations[0].locations.name = "Đà Nẵng";
  const falseTitle = regionalSchedule(3, 23);
  falseTitle.tours.name = "Tên tour có Đà Nẵng nhưng chỉ tham quan miền Bắc";
  const app = engine([old, current, falseTitle]);
  app.interpret({ destination: "Quảng Nam" });
  const response = await app.chat.ask({ message: "Tìm tour Quảng Nam" });
  assert.equal(response.context?.destination, "Đà Nẵng");
  assert.deepEqual(response.tours.map(row => row.id).sort(), [1, 2]);
  assert.equal(response.tours.find(row => row.id === 1)?.destination, "Hội An (Đà Nẵng)");
  assert.match(response.reply, /khám phá Đà Nẵng/);
});

test("post-merger province ancestry replaces an obsolete region link for old catalog destinations", () => {
  const graph = [...regionLocations,
    { location_id: 68, parent_id: 3, slug: "lam-dong", name: "Lâm Đồng", location_type: "province_state", country_code: "VN" },
    { location_id: 100, parent_id: 4, slug: "binh-thuan", name: "Bình Thuận", location_type: "province_state", country_code: "VN" },
    { location_id: 101, parent_id: 100, slug: "mui-ne", name: "Mũi Né", location_type: "attraction", country_code: "VN" },
  ];
  const central = regionLocationIds(graph, "central");
  assert.ok(central.includes(100) && central.includes(101));
  assert.ok(!regionLocationIds(graph, "south").includes(101));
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
