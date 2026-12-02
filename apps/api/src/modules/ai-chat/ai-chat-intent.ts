import type { TourIntent } from "shared";
import type { Party } from "../bookings/helpers/booking-tour-price";

export const directIntent: TourIntent = {
  intent: "offers",
  topic: "overview",
  context_mode: "new",
  policy_key: null,
  destination: null,
  departure: null,
  tour_name: null,
  tour_type: null,
  themes: [],
  departure_from: null,
  departure_until: null,
  duration_days: null,
  max_per_person: null,
  max_total: null,
  target_budget: null,
  budget_type: null,
  off_topic_subject: null,
  adults: null,
  children: null,
  infants: null,
  voucher_code: null,
  tour_position: null,
  use_selected_tour: false,
  change_departure: false,
};

export function parsePartyFromText(text: string): Party | undefined {
  const norm = text.toLowerCase().normalize("NFC");

  let adults: number | null = null;
  let children = 0;
  let infants = 0;

  // 1. Adults: "1 người lớn", "2 ng lớn", "2 lớn", "2 adults", "2 adult", "2 nguoi lon"
  const adultMatch = norm.match(
    /(?:^|\D)(\d+)\s*(?:người\s*lớn|ng\s*lớn|nguoi\s*lon|lớn|adults?)(?:\D|$)/,
  );
  if (adultMatch) {
    adults = parseInt(adultMatch[1], 10);
  }

  // 2. Children: "1 trẻ em", "1 trẻ nhỏ", "1 trẻ", "1 tre em", "1 children", "1 child", "1 nhỏ"
  const childMatch = norm.match(
    /(?:^|\D)(\d+)\s*(?:trẻ\s*em|tre\s*em|trẻ\s*nhỏ|tre\s*nho|trẻ|tre|nhỏ|children|child)(?:\D|$)/,
  );
  if (childMatch) {
    children = parseInt(childMatch[1], 10);
  }

  // 3. Infants: "1 em bé", "1 em be", "1 bé", "1 infants", "1 infant"
  const infantMatch = norm.match(
    /(?:^|\D)(\d+)\s*(?:em\s*bé|em\s*be|bé|infants?)(?:\D|$)/,
  );
  if (infantMatch) {
    infants = parseInt(infantMatch[1], 10);
  }

  // 4. Fallback if no explicit breakdown: "vợ chồng", "cặp đôi", or general "2 khách", "2 người"
  if (adults === null) {
    if (/(?:vợ\s*chồng|cặp\s*đôi|hai\s*vợ\s*chồng)/.test(norm)) {
      adults = 2;
    } else {
      const guestMatch = norm.match(
        /(?:^|\D)(\d+)\s*(?:người|khách|nguoi|khach|pax)(?!\s*(?:lớn|trẻ|nhỏ|em|bé|ngày|đêm|triệu|k\b|tr\b))(?:\D|$)/,
      );
      if (guestMatch) {
        adults = parseInt(guestMatch[1], 10);
      }
    }
  }

  if (adults != null && adults > 0) {
    return { adults, children, infants };
  }
  return undefined;
}

const searchFields = [
  "destination", "departure", "tour_name", "tour_type", "departure_from",
  "departure_until", "duration_days", "max_per_person", "max_total",
  "target_budget", "budget_type", "adults", "children", "infants",
] as const;

function normalizeMessage(message: string) {
  return message.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
}

function statedTourCategory(text: string): TourIntent["tour_type"] {
  if (/\b(?:nuoc ngoai|ngoai nuoc|quoc te|outbound|international)\b/.test(text)) return "outbound";
  if (/\b(?:trong nuoc|noi dia|domestic)\b/.test(text)) return "domestic";
  return null;
}

/** A complete availability question needs no previous filters or model interpretation. */
export function parseTourCategoryQuestion(message: string): TourIntent["tour_type"] {
  const text = normalizeMessage(message);
  const category = statedTourCategory(text);
  if (!category) return null;
  const remainder = text
    .replace(/\b(?:nuoc ngoai|ngoai nuoc|quoc te|outbound|international|trong nuoc|noi dia|domestic)\b/, " ")
    .replace(/\b(?:co|con|khong|ko|k|hong|hok|khum|tour|du|lich|nao|vay|z|a|ah|nhi|nhe|ha|ban|minh|toi|ben|cho|tim|xem)\b/g, " ")
    .trim();
  return remainder ? null : category;
}

export function isIndependentTourSearch(message: string): boolean {
  const text = normalizeMessage(message);
  if (/\b(?:tour nay|tour do|chuyen nay|chuyen do|tour tren|tour thu|tour so|vua goi y|vua gui|cua no)\b/.test(text)
      || /\b(?:thi sao|nhu tren|nhu cu|ngan sach do|cung ngan sach|giu ngan sach|van ngan sach|muc gia do|cung muc gia|gia do|tam do|giu gia|re hon|dat hon)\b/.test(text)
      || /\b(?:lich trinh|diem don|gio don|chinh sach|visa|thi thuc|ho chieu|cccd|hanh ly|bao hiem|dat coc|thanh toan|hoan tien|huy tour|voucher|phu thu)\b/.test(text)) return false;
  return Boolean(parseTourCategoryQuestion(message))
    || /\b(?:tim tour|goi y tour|tu van tour|xem tour|tour khac)\b/.test(text)
    || Boolean(statedTourCategory(text) && /\b(?:tour|du lich)\b/.test(text));
}

export function normalizeInterpretedIntent(message: string, intent: TourIntent, previous?: TourIntent): TourIntent {
  const text = normalizeMessage(message);
  const has = (terms: string[]) => terms.some(term => ` ${text} `.includes(` ${term} `));
  const destination = intent.destination?.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d").trim();
  if (destination && ["nuoc ngoai", "quoc te", "outbound", "international"].includes(destination)) {
    intent.destination = null;
    intent.tour_type = "outbound";
  } else if (destination && ["trong nuoc", "noi dia", "domestic"].includes(destination)) {
    intent.destination = null;
    intent.tour_type = "domestic";
  }

  // Only refinements inherit search filters. A new search must never quote an old selection.
  if (previous && intent.context_mode === "refine") {
    const changes = { ...intent };
    for (const key of searchFields) {
      if (changes[key] == null) Object.assign(intent, { [key]: previous[key] });
    }
    if (!changes.themes.length) intent.themes = previous.themes;
    if (changes.target_budget != null || changes.max_per_person != null || changes.max_total != null) {
      intent.target_budget = changes.target_budget;
      intent.max_per_person = changes.max_per_person;
      intent.max_total = changes.max_total;
      intent.budget_type = changes.budget_type;
    }
    intent.intent = "search";
    intent.use_selected_tour = false;
    intent.tour_position = null;
  } else if (previous && intent.context_mode === "followup") {
    for (const key of ["adults", "children", "infants", "voucher_code"] as const) {
      if (intent[key] == null) Object.assign(intent, { [key]: previous[key] });
    }
    // A quote clarification can still refer to a search without a unique selected tour.
    if (!intent.use_selected_tour && !intent.tour_position) {
      for (const key of searchFields) {
        if (intent[key] == null) Object.assign(intent, { [key]: previous[key] });
      }
    }
  }
  if (intent.intent === "search") {
    intent.use_selected_tour = false;
    if (intent.context_mode === "new") intent.tour_position = null;
  }

  // A stated tour budget is approximate unless the customer explicitly caps it or asks for an exact price.
  const moneyText = message.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d");
  const mentionsPrice = /\d[\d.,]*\s*(?:trieu|tr|cu|vnd|dong|d|nghin|ngan|k)\b/.test(moneyText)
    || (has(["ngan sach", "muc gia", "tam gia"]) && /\d/.test(moneyText));
  if (intent.intent === "search" && intent.context_mode === "new" && !mentionsPrice) {
    intent.target_budget = null;
    intent.max_per_person = null;
    intent.max_total = null;
    intent.budget_type = null;
  }
  const hardLimit = has(["duoi", "toi da", "khong qua", "tro xuong", "do lai", "it hon", "cao nhat", "khong vuot", "tro len", "tren"]);
  const exactPrice = has(["dung", "chinh xac", "bang", "vua tron"]);
  const statedBudget = intent.target_budget ?? intent.max_per_person;
  if (mentionsPrice && !hardLimit && !exactPrice && statedBudget != null && intent.max_total == null) {
    intent.target_budget = statedBudget;
    intent.max_per_person = null;
    intent.budget_type = "around";
  }

  const policyQuestion = has(["visa", "thi thuc", "ho chieu", "passport", "cccd", "giay to",
    "hanh ly", "bao hiem", "dat coc", "thanh toan", "hoan tien", "huy tour", "chinh sach",
    "quy dinh", "bao gom", "phu thu", "bat kha khang"]);
  if (policyQuestion && (intent.intent === "other" || intent.intent === "search")
      && !has(["tim tour", "goi y tour", "tour khac"])) {
    intent.intent = "advice";
    intent.topic = "policies";
    intent.off_topic_subject = null;
  }
  if (intent.topic === "policies" && !intent.policy_key) {
    if (has(["visa", "thi thuc", "ho chieu", "passport", "cccd", "giay to", "thu tuc"])) intent.policy_key = "register";
    else if (has(["huy tour", "hoan tien", "doi ngay"])) intent.policy_key = "cancel";
    else if (has(["dat coc", "thanh toan"])) intent.policy_key = "payment";
  }
  return intent;
}

