import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { directIntent } from "./ai-chat-intent";
import { regionLocationIds } from "./ai-chat-regions";
import { durationDayBounds, durationDistance } from "./ai-chat-duration";
import { canonicalVietnamProvince, TOUR_POLICY_DEFINITIONS } from "shared";
import type { AiChatTour, AiChatTourReference, TourIntent } from "shared";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import {
  calculateBookingTourPrice,
  type Party,
} from "../bookings/helpers/booking-tour-price";

const hour = 3_600_000;
const PAGE_SIZE = 100;
const APPROX_BUDGET_TOLERANCE = 2_500_000;
const locationIdentity = { name: true, slug: true } as const;
const destinationLocationSelect = {
  ...locationIdentity,
  locations: { select: { ...locationIdentity,
    locations: { select: { ...locationIdentity,
      locations: { select: { ...locationIdentity, locations: { select: locationIdentity } } },
    } },
  } },
} as const;
type LocationText = { name: string; slug?: string; locations?: LocationText | null };
function locationTerms(location: LocationText): string[] {
  const terms: string[] = [];
  for (let current: LocationText | null | undefined = location; current; current = current.locations) {
    terms.push(current.name, current.slug ?? "", canonicalVietnamProvince(current.name) ?? "");
  }
  return terms;
}
function locationLabel(location: LocationText | undefined): string | undefined {
  if (!location) return undefined;
  const currentProvince = locationTerms(location).map(canonicalVietnamProvince).find(Boolean);
  const name = canonicalVietnamProvince(location.name) ?? location.name;
  return currentProvince && name !== currentProvince ? `${name} (${currentProvince})` : name;
}
type LandmarkSearch = { terms: string[]; city: string };

const formatDate = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});
export const vnd = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

function plain(value?: string | null, limit = 280) {
  return (value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function normalize(value?: string | null) {
  return plain(value, 3000)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function contains(text: string, term: string) {
  return !term || ` ${text} `.includes(` ${term} `);
}

function hasAnyTerm(normText: string, terms: readonly string[]) {
  return terms.some((term) => contains(normText, term));
}

const POLICY_KEYWORD_GROUPS: Array<{
  triggers: string[];
  terms: string[];
  types: string[];
}> = [
  {
    triggers: ["visa", "thi thuc", "nhap canh", "xuat nhap canh", "xuat canh"],
    terms: ["visa", "thi thuc", "nhap canh", "xuat nhap canh"],
    types: ["register", "included", "excluded"],
  },
  {
    triggers: ["ho chieu", "passport"],
    terms: ["ho chieu", "passport"],
    types: ["register", "included", "excluded"],
  },
  {
    triggers: ["cccd", "cmnd", "can cuoc", "giay to", "khai sinh", "tuy than"],
    terms: ["cccd", "cmnd", "can cuoc", "giay to", "khai sinh", "ho chieu"],
    types: ["register", "children"],
  },
  {
    triggers: ["hanh ly", "ky gui", "xach tay"],
    terms: ["hanh ly", "ky gui", "xach tay"],
    types: ["included", "excluded", "register"],
  },
  {
    triggers: ["bao hiem"],
    terms: ["bao hiem"],
    types: ["included", "excluded"],
  },
  {
    triggers: ["dat coc", "tien coc", "thanh toan", "chuyen khoan"],
    terms: ["coc", "thanh toan", "chuyen khoan"],
    types: ["payment"],
  },
  {
    triggers: ["huy", "huy tour", "hoan tien", "hoan huy", "doi ngay"],
    terms: ["huy", "hoan", "doi ngay"],
    types: ["cancel", "weekday", "holiday"],
  },
  {
    triggers: ["tre em", "em be", "phu thu"],
    terms: ["tre em", "em be", "phu thu"],
    types: ["children", "included", "excluded"],
  },
];

function extractPolicySearchConfig(
  message: string,
  policyKey: TourIntent["policy_key"],
) {
  const norm = normalize(message);
  const matchedGroups = POLICY_KEYWORD_GROUPS.filter((g) =>
    hasAnyTerm(norm, g.triggers),
  );
  const terms = [...new Set(matchedGroups.flatMap((g) => g.terms))];
  const preferredTypes = new Set<string>(matchedGroups.flatMap((g) => g.types));

  if (policyKey === "cancel") {
    preferredTypes.add("cancel");
    preferredTypes.add("weekday");
    preferredTypes.add("holiday");
  } else if (policyKey) {
    preferredTypes.add(policyKey);
  }

  return { terms, preferredTypes: [...preferredTypes] };
}

function buildPolicyFallbackReply(
  message: string,
  intent: TourIntent,
  tourName?: string,
): string {
  const norm = normalize(message);
  const scopeLabel = tourName
    ? `tour **${tourName}**`
    : "các tour tương ứng trên hệ thống";
  const guidance = hasAnyTerm(norm, ["visa", "thi thuc", "ho chieu", "passport", "giay to"])
    ? "Yêu cầu giấy tờ và nhập cảnh phụ thuộc điểm đến, quốc tịch và ngày đi. Cần xác nhận theo hồ sơ và quy định đang áp dụng cho chuyến đi cụ thể."
    : "Điều kiện áp dụng phụ thuộc chương trình tour và lịch khởi hành cụ thể.";

  return `Mình đã kiểm tra trong mục **Lưu ý tour** của ${scopeLabel} nhưng hiện chưa thấy ghi chú chi tiết cho nội dung bạn hỏi.\n\n${guidance}\n\n👉 Bạn vui lòng chọn một tour cụ thể hoặc **liên hệ với nhân viên tư vấn của JourniTrip** để được kiểm tra và cung cấp thông tin chính xác nhất nhé!`;
}

@Injectable()
export class AiChatTours {
  constructor(private readonly prisma: PrismaService) {}

  async find(
    intent: TourIntent,
    reference?: AiChatTourReference,
    party?: Party,
    landmark?: LandmarkSearch,
  ) {
    const now = new Date();
    const from = intent.departure_from
      ? new Date(`${intent.departure_from}T00:00:00+07:00`)
      : now;
    const until = intent.departure_until
      ? new Date(
          Date.parse(`${intent.departure_until}T00:00:00+07:00`) + 24 * hour,
        )
      : undefined;
    const minStart = from > now ? from : now;
    const partySize = party ? party.adults + party.children + party.infants : 1;
    const destination = normalize(canonicalVietnamProvince(intent.destination) ?? intent.destination);
    const departure = normalize(canonicalVietnamProvince(intent.departure) ?? intent.departure);
    const tourName = normalize(intent.tour_name);
    const themes = intent.themes.map(normalize).filter(Boolean);
    const regionLocations = intent.destination_region || intent.departure_region ? await this.prisma.locations.findMany({
      select: { location_id: true, parent_id: true, slug: true, name: true, country_code: true, location_type: true },
    }) : [];
    const destinationIds = intent.destination_region ? regionLocationIds(regionLocations, intent.destination_region) : undefined;
    const departureIds = intent.departure_region ? regionLocationIds(regionLocations, intent.departure_region) : undefined;
    if (destinationIds?.length === 0 || departureIds?.length === 0) return [];
    const tourTypeFilter =
      intent.tour_type === "outbound" || intent.tour_type === "international"
        ? { in: ["outbound", "international"] }
        : intent.tour_type === "domestic"
          ? "domestic"
          : undefined;
    const wantsDeals = intent.intent === "offers" && !intent.voucher_code;
    const publicDealsOnly =
      wantsDeals &&
      !reference &&
      !destination &&
      !intent.destination_region &&
      !intent.departure_region &&
      !departure &&
      !tourName &&
      !intent.tour_type &&
      !intent.departure_from &&
      !intent.departure_until;
    const query = {
      where: {
        status: 1,
        tour_id: reference?.tourId,
        tour_schedule_id: intent.change_departure
          ? undefined
          : reference?.scheduleId,
        departure_location_id: departureIds ? { in: departureIds } : undefined,
        start_date: { gte: minStart, lt: until },
        quota: { gt: this.prisma.tour_schedules.fields.booked_count },
        tours: {
          status: 1,
          duration_days: durationDayBounds(intent),
          tour_type: tourTypeFilter,
          tour_destinations: destinationIds ? { some: { location_id: { in: destinationIds } } } : undefined,
        },
      },
      orderBy: [{ start_date: "asc" }, { tour_schedule_id: "asc" }],
      select: {
        tour_schedule_id: true,
        start_date: true,
        price: true,
        quota: true,
        booked_count: true,
        cover_image_url: true,
        departure_location: { select: { name: true, slug: true } },
        flash_deals: {
          where: {
            status: 1,
            start_date: { lte: now },
            end_date: { gte: now },
          },
        },
        schedule_promotions: true,
        tour_schedule_prices: { select: { passenger_type: true, price: true } },
        tours: {
          select: {
            tour_id: true,
            name: true,
            code: true,
            tour_type: true,
            summary: true,
            description: true,
            best_for: true,
            best_time: true,
            cut_off_hours: true,
            duration_days: true,
            duration_nights: true,
            rating_avg: true,
            rating_count: true,
            transports: { select: { name: true } },
            tour_images: {
              orderBy: [{ is_cover: "desc" }, { sort_order: "asc" }],
              take: 1,
              select: { image_url: true },
            },
            tour_destinations: {
              orderBy: { visit_order: "asc" },
              select: {
                locations: {
                  select: destinationLocationSelect,
                },
              },
            },
          },
        },
      },
    } satisfies Prisma.tour_schedulesFindManyArgs;

    const targetBudget =
      intent.target_budget ??
      (intent.budget_type === "around" ? intent.max_per_person : null);

    const bestByTour = new Map<
      number,
      {
        card: AiChatTour;
        departure: string;
        tourType: string;
        pricing: ReturnType<typeof calculateBookingTourPrice>;
        score: number;
        budgetDiffRatio: number | null;
        durationDistance: number;
        landmarkMatch: boolean;
      }
    >();
    let cursor: number | undefined;
    while (true) {
      const results = await this.prisma.tour_schedules.findMany({
        ...query, take: PAGE_SIZE,
        ...(cursor ? { cursor: { tour_schedule_id: cursor }, skip: 1 } : {}),
      });
      const itineraries = landmark && results.length ? await this.prisma.tour_itineraries.findMany({
        where: { tour_schedule_id: { in: results.map(schedule => schedule.tour_schedule_id) } },
        select: {
          tour_schedule_id: true, title: true, content: true,
          activities: { select: { title: true, description: true, location: { select: { name: true } } } },
        },
      }) : [];
      const itineraryBySchedule = new Map<number, string[]>();
      for (const day of itineraries) {
        const parts = itineraryBySchedule.get(day.tour_schedule_id) ?? [];
        parts.push(day.title, day.content, ...day.activities.flatMap(activity => [
          activity.title, activity.description ?? "", activity.location?.name ?? "",
        ]));
        itineraryBySchedule.set(day.tour_schedule_id, parts);
      }
      for (const schedule of results) {
        const tour = schedule.tours;
        const distance = durationDistance(intent, tour.duration_days, tour.duration_nights);
        if (distance == null) continue;
        if (
          schedule.start_date.getTime() - now.getTime() <
            tour.cut_off_hours * hour ||
          schedule.quota - schedule.booked_count < partySize
        )
          continue;

        const name = normalize(tour.name);
        const locations = tour.tour_destinations.map(
          ({ locations }) => locations,
        );
        const destinationMatch =
          (!canonicalVietnamProvince(intent.destination) && contains(name, destination)) ||
          locations.some(
            location => locationTerms(location).some(term => contains(normalize(term), destination)),
          );
        const departureMatch =
          contains(normalize(canonicalVietnamProvince(schedule.departure_location.name) ?? schedule.departure_location.name), departure) ||
          contains(normalize(schedule.departure_location.slug), departure);
        if (
          !destinationMatch ||
          !departureMatch ||
          (tourName &&
            !contains(name, tourName) &&
            normalize(tour.code) !== tourName)
        )
          continue;

        let landmarkMatch = false;
        let landmarkScore = 0;
        if (landmark) {
          const itinerary = normalize((itineraryBySchedule.get(schedule.tour_schedule_id) ?? []).join(" "));
          const destinations = normalize(locations.flatMap(location => [location.name, location.slug, location.locations?.name]).filter(Boolean).join(" "));
          const metadata = normalize([tour.name, tour.summary].filter(Boolean).join(" "));
          landmarkMatch = landmark.terms.some(term => contains(itinerary, term) || contains(destinations, term) || contains(metadata, term));
          const cityMatch = Boolean(landmark.city) && [itinerary, destinations, name].some(text => contains(text, landmark.city));
          if (!landmarkMatch && !cityMatch) continue;
          landmarkScore = landmarkMatch ? 1000 : 0;
        }

        const pricing = calculateBookingTourPrice(
          schedule,
          party ?? { adults: 1, children: 0, infants: 0 },
          now,
        );
        if (
          intent.max_per_person != null &&
          intent.budget_type !== "around" &&
          pricing.adultPrice > intent.max_per_person
        )
          continue;
        if (
          intent.max_total != null &&
          pricing.estimatedSubtotal > intent.max_total
        )
          continue;
        if (publicDealsOnly && !pricing.appliedPromoType) continue;
        if (intent.budget_type === "exact" && targetBudget != null && pricing.adultPrice !== targetBudget) continue;
        if (intent.budget_type !== "exact" && targetBudget != null
          && Math.abs(pricing.adultPrice - targetBudget) > APPROX_BUDGET_TOLERANCE) continue;

        const searchable = [
          tour.name,
          tour.summary,
          tour.best_for,
          tour.best_time,
          tour.description,
        ]
          .map(normalize)
          .join(" ");
        let score = landmarkScore + themes.filter((theme) => contains(searchable, theme)).length;

        // Priority 1: Destination match priority
        if (destination) {
          if (contains(name, destination)) {
            score += 30; // Direct title match (e.g. tour Hà Nội)
          } else if (
            locations.some((l) => contains(normalize(l.name), destination))
          ) {
            score += 15;
          }
        }

        // Priority 2: Budget match scoring
        let budgetDiffRatio: number | null = null;
        if (targetBudget != null && targetBudget > 0) {
          budgetDiffRatio =
            Math.abs(pricing.adultPrice - targetBudget) / targetBudget;
          // Higher score if price is closer to target budget
          const budgetCloseness = Math.max(
            0,
            Math.round(50 * (1 - budgetDiffRatio)),
          );
          score += budgetCloseness;
        } else if (intent.max_per_person != null && intent.max_per_person > 0) {
          const utilization = Math.min(
            1,
            pricing.adultPrice / intent.max_per_person,
          );
          score += Math.round(20 * utilization);
        }

        if (
          themes.length &&
          !score &&
          !destination &&
          !tourName &&
          !reference &&
          !targetBudget
        )
          continue;
        const previous = bestByTour.get(tour.tour_id);
        if (previous) {
          const dealDelta = wantsDeals
            ? Number(Boolean(pricing.appliedPromoType)) - Number(Boolean(previous.pricing.appliedPromoType)) : 0;
          const isBetter = dealDelta > 0 || (dealDelta === 0 && (score > previous.score ||
            (score === previous.score && (budgetDiffRatio ?? 0) < (previous.budgetDiffRatio ?? 0))));
          if (!isBetter) continue;
        }
        bestByTour.set(tour.tour_id, {
          score,
          budgetDiffRatio,
          durationDistance: distance,
          landmarkMatch,
          pricing,
          departure: canonicalVietnamProvince(schedule.departure_location.name) ?? schedule.departure_location.name,
          tourType: tour.tour_type,
          card: {
            id: tour.tour_id,
            title: tour.name,
            url: `/tours/${tour.tour_id}`,
            image_url: schedule.cover_image_url ?? tour.tour_images[0]?.image_url,
            price: pricing.adultPrice,
            original_price: pricing.baseAdultPrice,
            schedule_id: schedule.tour_schedule_id,
            departure_date: schedule.start_date.toISOString(),
            remaining_seats: Math.max(0, schedule.quota - schedule.booked_count),
            rating: Number(tour.rating_avg),
            rating_count: tour.rating_count,
            duration: `${tour.duration_days} ngày ${tour.duration_nights} đêm`,
            destination: locationLabel(locations.at(-1)),
            summary: plain(tour.summary) || undefined,
            transport: tour.transports?.name,
          },
        });
      }
      if (results.length < PAGE_SIZE) break;
      cursor = results[results.length - 1].tour_schedule_id;
    }

    let candidates = [...bestByTour.values()];
    if (landmark && candidates.some(item => item.landmarkMatch)) {
      candidates = candidates.filter(item => item.landmarkMatch);
    }
    return candidates
      .sort((a, b) => {
        const dealPriority = wantsDeals
          ? Number(Boolean(b.pricing.appliedPromoType)) -
            Number(Boolean(a.pricing.appliedPromoType))
          : 0;
        return (
          dealPriority ||
          a.durationDistance - b.durationDistance ||
          (a.budgetDiffRatio ?? 0) - (b.budgetDiffRatio ?? 0) ||
          b.score - a.score
        );
      })
      .slice(0, 5);
  }

  async findByLandmark(
    landmarkName: string,
    aliases: string[] = [],
    cityProvince = "",
    intent: TourIntent = { ...directIntent, intent: "search" },
    party?: Party,
  ): Promise<{ matchType: "landmark" | "city" | "none"; tours: AiChatTour[] }> {
    const terms = [...new Set([landmarkName, ...aliases].map(normalize).filter(Boolean))];
    const city = normalize(cityProvince);
    if (!terms.length && !city) return { matchType: "none", tours: [] };
    const found = await this.find(intent, undefined, party, { terms, city });
    return {
      matchType: !found.length ? "none" : found[0].landmarkMatch ? "landmark" : "city",
      tours: found.slice(0, 3).map(item => item.card),
    };
  }

  async advise(
    reference: AiChatTourReference,
    topic: TourIntent["topic"],
    policyKey: TourIntent["policy_key"],
    rawMessage = "",
  ) {
    const now = new Date();
    const tour = await this.prisma.tours.findFirst({
      where: { tour_id: reference.tourId, status: 1 },
      select: {
        tour_id: true,
        name: true,
        code: true,
        tour_type: true,
        summary: true,
        description: true,
        best_for: true,
        best_time: true,
        duration_days: true,
        duration_nights: true,
        transports: { select: { name: true } },
        tour_destinations: {
          orderBy: { visit_order: "asc" },
          select: { locations: { select: destinationLocationSelect } },
        },
        tour_policies: {
          orderBy: { policy_id: "asc" },
          select: { content: true, policy_type: true },
        },
        tour_schedules: {
          where: reference.scheduleId
            ? { tour_schedule_id: reference.scheduleId, status: 1 }
            : { status: 1, start_date: { gte: now } },
          orderBy: [{ start_date: "asc" }, { tour_schedule_id: "asc" }],
          take: 1,
          select: {
            tour_schedule_id: true,
            start_date: true,
            price: true,
            departure_location: { select: { name: true } },
            flash_deals: {
              where: {
                status: 1,
                start_date: { lte: now },
                end_date: { gte: now },
              },
            },
            schedule_promotions: true,
            tour_schedule_prices: {
              select: { passenger_type: true, price: true },
            },
            pickup_points: {
              orderBy: { sort_order: "asc" },
              take: 5,
              select: { name: true, address: true },
            },
            tour_itineraries: {
              orderBy: { day_number: "asc" },
              take: 8,
              select: {
                day_number: true,
                title: true,
                content: true,
                activities: {
                  orderBy: { sort_order: "asc" },
                  take: 5,
                  select: { title: true },
                },
              },
            },
          },
        },
      },
    });
    if (!tour)
      return "Tour này hiện không còn hiển thị. Bạn có thể chọn một tour khác.";
    const schedule = tour.tour_schedules[0];
    let lines: string[] = [];
    if (topic === "itinerary") {
      lines = (schedule?.tour_itineraries ?? []).map((day) => {
        const activities = day.activities
          .map((item) => plain(item.title, 60))
          .filter(Boolean);
        const details = activities.length
          ? activities.join(", ")
          : plain(day.content, 170);
        return `Ngày ${day.day_number} — ${plain(day.title, 100)}${details ? `: ${details}` : ""}`;
      });
    } else if (topic === "policies") {
      const { terms, preferredTypes } = extractPolicySearchConfig(
        rawMessage,
        policyKey,
      );
      const nonEmpty = tour.tour_policies.filter(
        (p) => plain(p.content, 300).length > 0,
      );
      let matched = terms.length
        ? nonEmpty.filter((p) => {
            const normContent = normalize(p.content);
            return terms.some((t) => contains(normContent, t));
          })
        : [];
      if (!matched.length && preferredTypes.length && !terms.length) {
        matched = nonEmpty.filter((p) =>
          preferredTypes.includes(p.policy_type),
        );
      } else if (!matched.length && !terms.length) {
        matched = nonEmpty.slice(0, 4);
      }

      lines = matched.slice(0, 4).flatMap((policy) => {
        const content = plain(policy.content, 300);
        const title = TOUR_POLICY_DEFINITIONS.find(
          (item) => item.key === policy.policy_type,
        )?.title;
        return content
          ? [title ? `• **${title}**: ${content}` : `• ${content}`]
          : [];
      });
    } else if (topic === "pickup") {
      lines = (schedule?.pickup_points ?? []).map((point) =>
        [point.name, point.address].filter(Boolean).join(" — "),
      );
    } else {
      const duration = `${tour.duration_days} ngày ${tour.duration_nights} đêm`;
      const transport = tour.transports?.name;
      const departure = canonicalVietnamProvince(schedule?.departure_location?.name) ?? schedule?.departure_location?.name;
      const destList = tour.tour_destinations
        .map((d) => locationLabel(d.locations))
        .filter(Boolean);
      const uniqueDests = [...new Set(destList)];

      const sections: string[] = [];

      // 1. Thông tin chung & di chuyển
      const infoPieces = [
        departure ? `Khởi hành từ: ${departure}` : "",
        schedule?.start_date
          ? `Khởi hành: ${formatDate.format(schedule.start_date)}`
          : "",
        transport ? `Di chuyển: ${transport}` : "",
      ].filter(Boolean);
      if (infoPieces.length) {
        sections.push(`📍 ${infoPieces.join(" | ")}`);
      }

      // 2. Giá tham khảo & ưu đãi
      if (schedule) {
        const pricing = calculateBookingTourPrice(
          schedule,
          { adults: 1, children: 0, infants: 0 },
          now,
        );
        const discountText = pricing.appliedPromoTitle
          ? ` (${pricing.appliedPromoTitle})`
          : "";
        sections.push(
          `💰 Giá tham khảo: ${vnd.format(pricing.adultPrice)}/người lớn${discountText}${pricing.baseAdultPrice > pricing.adultPrice ? ` (Giá gốc: ${vnd.format(pricing.baseAdultPrice)})` : ""}`,
        );
      }

      // 3. Tuyến điểm tham quan nổi bật
      if (uniqueDests.length) {
        sections.push(
          `🌟 Tuyến điểm: ${uniqueDests.slice(0, 8).join(" ➔ ")}${uniqueDests.length > 8 ? "..." : ""}`,
        );
      }

      // 4. Lịch trình trải nghiệm
      const itineraries = schedule?.tour_itineraries ?? [];
      if (itineraries.length) {
        const daySnippets = itineraries.slice(0, 4).map((day) => {
          const activities = day.activities
            .map((a) => plain(a.title, 50))
            .filter(Boolean);
          const details = activities.length
            ? activities.slice(0, 2).join(", ")
            : plain(day.content, 80);
          return `• Ngày ${day.day_number}: ${plain(day.title, 60)}${details ? ` (${details})` : ""}`;
        });
        if (itineraries.length > 4) {
          daySnippets.push(
            `• Và các ngày tiếp theo với nhiều hoạt động trải nghiệm đặc sắc.`,
          );
        }
        sections.push(`🗺️ Lịch trình trải nghiệm:\n${daySnippets.join("\n")}`);
      } else {
        const desc = plain(tour.summary || tour.description, 250);
        if (desc && desc.length > 10 && !/^[a-z0-9]{15,}$/i.test(desc)) {
          sections.push(`📝 Giới thiệu: ${desc}`);
        }
      }

      // 5. Đối tượng phù hợp & Thời điểm lý tưởng
      const suitables = [
        tour.best_for ? `Phù hợp với: ${plain(tour.best_for)}` : "",
        tour.best_time ? `Thời điểm: ${plain(tour.best_time)}` : "",
      ].filter(Boolean);
      if (suitables.length) {
        sections.push(`✨ ${suitables.join(" | ")}`);
      }

      sections.push(
        `👉 Bạn có thể bấm "Tính giá" bên dưới để tính tổng chi phí cho nhóm/gia đình, hoặc hỏi thêm về "lịch trình chi tiết" và "chính sách hoàn hủy" nhé!`,
      );

      return `${tour.name} (${duration})\n\n${sections.join("\n\n")}`;
    }
    if (lines.length) {
      return `${tour.name}\n\n${lines.join("\n")}\n\nBạn có thể mở thẻ tour để xem đầy đủ hoặc liên hệ nhân viên tư vấn nếu cần hỗ trợ thêm nhé.`;
    }
    if (topic === "policies") {
      return buildPolicyFallbackReply(
        rawMessage,
        { tour_type: tour.tour_type } as TourIntent,
        tour.name,
      );
    }
    return `JourniTrip chưa có thông tin này cho ${tour.name}. Bạn vui lòng kiểm tra ở trang chi tiết tour hoặc liên hệ nhân viên tư vấn để được hỗ trợ chính xác nhất nhé.`;
  }

  async advisePolicies(
    message: string,
    intent: TourIntent,
    candidateTourIds: number[] = [],
  ): Promise<string> {
    const { terms, preferredTypes } = extractPolicySearchConfig(
      message,
      intent.policy_key,
    );
    const tourTypeFilter =
      intent.tour_type === "outbound" || intent.tour_type === "international"
        ? { in: ["outbound", "international"] }
        : intent.tour_type === "domestic"
          ? "domestic"
          : undefined;

    const toursWithPolicies = await this.prisma.tours.findMany({
      where: {
        status: 1,
        tour_id: candidateTourIds.length ? { in: candidateTourIds } : undefined,
        tour_type: !candidateTourIds.length ? tourTypeFilter : undefined,
      },
      take: 15,
      orderBy: { tour_id: "asc" },
      select: {
        tour_id: true,
        name: true,
        tour_policies: {
          orderBy: { policy_id: "asc" },
          select: { policy_type: true, content: true },
        },
      },
    });

    const hits: Array<{ tourName: string; entries: string[] }> = [];
    for (const tour of toursWithPolicies) {
      const nonEmpty = tour.tour_policies.filter(
        (p) => plain(p.content, 300).length > 0,
      );
      let matched = terms.length
        ? nonEmpty.filter((p) => {
            const normContent = normalize(p.content);
            return terms.some((t) => contains(normContent, t));
          })
        : [];
      if (!matched.length && !terms.length && preferredTypes.length) {
        matched = nonEmpty.filter((p) =>
          preferredTypes.includes(p.policy_type),
        );
      }
      if (matched.length) {
        const entries = matched.slice(0, 2).map((p) => {
          const title = TOUR_POLICY_DEFINITIONS.find(
            (item) => item.key === p.policy_type,
          )?.title;
          const content = plain(p.content, 240);
          return title ? `  - **${title}**: ${content}` : `  - ${content}`;
        });
        hits.push({ tourName: tour.name, entries });
      }
      if (hits.length >= 3) break;
    }

    if (hits.length) {
      const body = hits
        .map((h) => `• **${h.tourName}**\n${h.entries.join("\n")}`)
        .join("\n\n");
      return `Dạ, mình đã kiểm tra trong mục **Lưu ý tour** và thấy thông tin liên quan sau:\n\n${body}\n\n👉 Bạn có thể xem chi tiết từng thẻ tour bên dưới hoặc **liên hệ với nhân viên tư vấn của JourniTrip** để được kiểm tra chính xác theo hành trình và hồ sơ của bạn nhé!`;
    }

    return buildPolicyFallbackReply(message, intent);
  }
}
