import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { tourCompareAnalysisSchema } from "shared";
import type { TourCompareAnalysis, TourCompareItemSummary, TourCompareResult } from "shared";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { calculateBookingTourPrice } from "../bookings/helpers/booking-tour-price";
import { buildCatalogAnalysis, buildComparisonMatrix, compareText, type CompareTourData } from "./tour-compare.helpers";

const CACHE_LIMIT = 100;
const HOUR = 3_600_000;

@Injectable()
export class TourCompareService {
  private readonly logger = new Logger(TourCompareService.name);
  private readonly analysisCache = new Map<string, { analysis: TourCompareAnalysis | null; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<TourCompareAnalysis | null>>();

  constructor(private readonly prisma: PrismaService) {}

  async compare(rawTourIds: number[], includeAnalysis = true): Promise<TourCompareResult> {
    const ids = [...new Set(rawTourIds)];
    if (ids.length < 2 || ids.length > 4 || ids.some(id => !Number.isInteger(id) || id < 1 || id > 2_147_483_647)) {
      throw new BadRequestException("Chọn từ 2 đến 4 tour hợp lệ để so sánh.");
    }
    const now = new Date();
    // Facts are always read afresh. Only the optional AI interpretation is cached.
    const records = await this.prisma.tours.findMany({
      where: { tour_id: { in: ids }, status: 1 },
      select: {
        tour_id: true, name: true, code: true, summary: true, description: true, base_price: true,
        duration_days: true, duration_nights: true, cut_off_hours: true, cuisine_info: true,
        best_for: true, transport_info: true,
        departure_locations: { select: { name: true } },
        transports: { select: { name: true } },
        tour_destinations: { orderBy: { visit_order: "asc" }, select: { locations: { select: { name: true } } } },
        tour_images: { orderBy: [{ is_cover: "desc" }, { sort_order: "asc" }], take: 1, select: { image_url: true } },
        tour_amenities: { orderBy: { sort_order: "asc" }, select: { kind: true, title: true, content: true } },
        tour_policies: { orderBy: { policy_id: "asc" }, select: { policy_type: true, content: true } },
        tour_schedules: {
          where: { status: 1, start_date: { gte: now }, quota: { gt: this.prisma.tour_schedules.fields.booked_count } },
          orderBy: [{ start_date: "asc" }, { tour_schedule_id: "asc" }],
          select: {
            tour_schedule_id: true, start_date: true, price: true, quota: true, booked_count: true, cover_image_url: true,
            departure_location: { select: { name: true } },
            tour_schedule_prices: { where: { currency: "VND" }, select: { passenger_type: true, price: true } },
            flash_deals: { where: { status: 1, start_date: { lte: now }, end_date: { gte: now } } },
            schedule_promotions: true,
          },
        },
      },
    });
    if (records.length !== ids.length) throw new NotFoundException("Một số tour không còn hiển thị. Bạn vui lòng chọn lại tour để so sánh.");
    const byId = new Map(records.map(tour => [tour.tour_id, tour]));
    const tours = ids.map(id => byId.get(id)!);
    const selected = new Map(tours.map(tour => [tour.tour_id, tour.tour_schedules.find(schedule =>
      schedule.start_date.getTime() - now.getTime() >= tour.cut_off_hours * HOUR && schedule.quota > schedule.booked_count)]));
    const scheduleIds = [...selected.values()].flatMap(schedule => schedule ? [schedule.tour_schedule_id] : []);
    // Read the detailed itinerary and services only for the chosen departure of each tour.
    const details = scheduleIds.length ? await this.prisma.tour_schedules.findMany({
      where: { tour_schedule_id: { in: scheduleIds } },
      select: {
        tour_schedule_id: true, use_tour_amenities: true,
        tour_schedule_amenities: { where: { is_visible: true }, orderBy: { sort_order: "asc" }, select: { kind: true, title: true, content: true } },
        tour_schedule_hotels: { orderBy: [{ day_from: "asc" }, { schedule_hotel_id: "asc" }], take: 6,
          select: { hotels: { select: { name: true, star_rating: true } } } },
        tour_schedule_transports: { where: { transport_role: "main" }, orderBy: [{ day_from: "asc" }, { schedule_transport_id: "asc" }],
          select: { transports: { select: { name: true } } } },
        tour_itineraries: { orderBy: { day_number: "asc" }, take: 20,
          select: { day_number: true, title: true, content: true, meals: true,
            activities: { orderBy: { sort_order: "asc" }, take: 6, select: { title: true } } } },
      },
    }) : [];
    const detailById = new Map(details.map(detail => [detail.tour_schedule_id, detail]));
    const summaries: TourCompareItemSummary[] = [];
    const facts: CompareTourData[] = [];
    for (const tour of tours) {
      const candidate = selected.get(tour.tour_id);
      const detail = candidate ? detailById.get(candidate.tour_schedule_id) : undefined;
      const schedule = detail ? candidate : undefined;
      const price = schedule ? calculateBookingTourPrice(schedule, { adults: 1, children: 0, infants: 0 }, now) : undefined;
      const referencePrice = Number(tour.base_price);
      const effectivePrice = price?.adultPrice ?? (referencePrice > 0 ? referencePrice : null);
      const priceBasis = schedule ? "schedule" : effectivePrice != null ? "reference" : "unpublished";
      const amenities = detail?.use_tour_amenities === false ? detail.tour_schedule_amenities : tour.tour_amenities;
      const amenity = (kind: string) => {
        const entry = amenities.find(item => item.kind === kind);
        return compareText(entry?.content, 800);
      };
      const hotelNames = [...new Set((detail?.tour_schedule_hotels ?? []).map(item =>
        `${compareText(item.hotels.name, 150)}${item.hotels.star_rating > 0 ? ` (${item.hotels.star_rating} sao)` : ""}`))];
      const transportNames = [...new Set((detail?.tour_schedule_transports ?? []).map(item => compareText(item.transports.name, 150)))];
      const itinerary = detail?.tour_itineraries ?? [];
      const policy = (kind: string) => tour.tour_policies.filter(item => item.policy_type === kind)
        .flatMap(item => compareText(item.content, 3000).split("\n")).filter(Boolean).slice(0, 12);
      const departure = compareText(schedule?.departure_location.name || tour.departure_locations?.name, 120);
      const duration = `${tour.duration_days} ngày ${tour.duration_nights} đêm`;
      const departureDate = schedule?.start_date.toISOString() ?? null;
      summaries.push({
        tour_id: tour.tour_id, code: tour.code, name: tour.name,
        image_url: schedule?.cover_image_url || tour.tour_images[0]?.image_url || "/images/shared/default-tour-beach.jpg",
        price: effectivePrice, price_basis: priceBasis,
        original_price: price && price.baseAdultPrice > price.adultPrice ? price.baseAdultPrice : undefined,
        duration, duration_days: tour.duration_days, duration_nights: tour.duration_nights,
        departure_name: departure, departure_date: departureDate,
        schedule_id: schedule?.tour_schedule_id ?? null,
        remaining_seats: schedule ? Math.max(0, schedule.quota - schedule.booked_count) : null,
        bookable: Boolean(schedule), link: `/tours/${tour.tour_id}`,
        booking_link: schedule ? `/booking?tourId=${tour.tour_id}&scheduleId=${schedule.tour_schedule_id}` : null,
      });
      facts.push({
        tour_id: tour.tour_id, name: tour.name, code: tour.code, price: effectivePrice, price_basis: priceBasis,
        duration, duration_days: tour.duration_days, departure, departure_date: departureDate, bookable: Boolean(schedule),
        summary: compareText(tour.summary || tour.description, 700), best_for: compareText(tour.best_for, 300),
        destinations: tour.tour_destinations.map(item => compareText(item.locations.name, 120)),
        transport: transportNames.join(" · ") || amenity("transport") || compareText(tour.transports?.name || tour.transport_info, 500),
        hotel: hotelNames.join("\n") || amenity("hotel"),
        cuisine: amenity("cuisine") || (detail?.use_tour_amenities !== false ? compareText(tour.cuisine_info, 800) : "")
          || itinerary.filter(day => day.meals).map(day => `Ngày ${day.day_number}: ${compareText(day.meals, 100)}`).join("\n"),
        itinerary_summary: itinerary.map(day => `Ngày ${day.day_number}: ${compareText(day.title, 100)}${day.activities.length
          ? ` — ${day.activities.map(activity => compareText(activity.title, 70)).join(", ")}` : day.content ? ` — ${compareText(day.content, 180)}` : ""}`),
        included: policy("included"), excluded: policy("excluded"),
      });
    }
    const baseline = buildCatalogAnalysis(facts);
    const analysis = includeAnalysis ? await this.getAnalysis(facts) : null;
    const orderedAnalysis = analysis ? { ...analysis, verdict: { ...analysis.verdict, best_for: ids.map(id => {
      const entry = analysis.verdict.best_for.find(item => item.tour_id === id)!;
      return { ...entry, tour_name: byId.get(id)!.name };
    }) } } : baseline;
    return {
      ...orderedAnalysis, criteria_matrix: buildComparisonMatrix(facts), tours: summaries,
      analysis_source: analysis ? "ai" : "catalog", compared_at: now.toISOString(),
    };
  }

  private async getAnalysis(facts: CompareTourData[]): Promise<TourCompareAnalysis | null> {
    const input = [...facts].sort((a, b) => a.tour_id - b.tour_id);
    const key = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    const cached = this.analysisCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.analysis;
    const pending = this.inFlight.get(key);
    if (pending) return pending;
    const task = this.callAiCompare(input).then(analysis => {
      if (this.analysisCache.size >= CACHE_LIMIT) this.analysisCache.delete(this.analysisCache.keys().next().value!);
      this.analysisCache.set(key, { analysis, expiresAt: Date.now() + (analysis ? 300_000 : 15_000) });
      return analysis;
    }).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, task);
    return task;
  }

  private async callAiCompare(tours: CompareTourData[]): Promise<TourCompareAnalysis | null> {
    const origin = process.env.AI_SERVICE_URL?.trim().replace(/\/+$/, "");
    const token = process.env.AI_SERVICE_TOKEN?.trim();
    if (!origin || !token) return null;
    try {
      const response = await fetch(`${origin}/internal/compare-tours`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tours, comparison_summary: buildCatalogAnalysis(tours).verdict.summary }), signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) return null;
      const parsed = tourCompareAnalysisSchema.safeParse(await response.json());
      if (!parsed.success) return null;
      const expected = new Set(tours.map(tour => tour.tour_id));
      const received = parsed.data.verdict.best_for.map(item => item.tour_id);
      if (received.length !== expected.size || new Set(received).size !== expected.size || received.some(id => !expected.has(id))) return null;
      return parsed.data;
    } catch (error) {
      this.logger.warn(`Tour comparison analysis unavailable (${error instanceof Error ? error.name : "unknown"})`);
      return null;
    }
  }
}
