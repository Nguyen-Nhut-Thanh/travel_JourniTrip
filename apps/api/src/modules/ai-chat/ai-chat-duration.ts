import type { TourIntent } from "shared";

export const durationFields = ["duration_days", "duration_days_until", "duration_nights", "duration_mode"] as const;
export function parseDurationQuestion(message: string) {
  const duration = parseTourDuration(message);
  if (!duration) return null;
  const text = message.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d")
    .replace(/\b\d{1,3}\s*(?:[-–—]|den|toi)\s*\d{1,3}\s*(?:ngay|n)\b/g, " ")
    .replace(/\b\d{1,3}\s*(?:ngay|n)\s*[,/ -]?\s*\d{1,3}\s*(?:dem|d)\b/g, " ")
    .replace(/\b\d{1,3}\s*(?:ngay|dem|n|d)\b/g, " ")
    .replace(/\b(?:co|con|tour|di|du|lich|gi|nao|khong|ko|k|hong|vay|z|a|nhe|tim|cho|minh|ban|toi|da|dung|chinh|xac|toi|khong|qua|khoang|tam)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "").trim();
  return text ? null : duration;
}
export function parseTourDuration(message: string): Pick<TourIntent, typeof durationFields[number]> | null {
  const text = message.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d");
  const range = /\b(\d{1,3})\s*(?:[-–—]|den|toi)\s*(\d{1,3})\s*(?:ngay|n)\b/.exec(text);
  const pair = /\b(\d{1,3})\s*(?:ngay|n)\s*[,/ -]?\s*(\d{1,3})\s*(?:dem|d)\b/.exec(text);
  const days = /\b(\d{1,3})\s*(?:ngay|n)\b/.exec(text);
  const nights = /\b(\d{1,3})\s*dem\b/.exec(text);
  const match = range ?? pair ?? days ?? nights;
  if (!match) return null;
  if (/^\s*(?:nua|sau)\b/.test(text.slice(match.index + match[0].length))
    || /\bsau\s*$/.test(text.slice(0, match.index))) return null;
  const firstDay = range ? +range[1] : pair ? +pair[1] : days ? +days[1] : null;
  const lastDay = range ? +range[2] : null;
  const night = pair ? +pair[2] : nights ? +nights[1] : null;
  if ((firstDay != null && (firstDay < 1 || firstDay > 180)) || (lastDay != null && (lastDay < firstDay! || lastDay > 180)) || (night != null && night > 180)) return null;
  const prefix = text.slice(Math.max(0, match.index - 35), match.index).trim();
  const mode = /(?:dung|chinh xac|bat buoc)\s*$/.test(prefix) ? "exact"
    : /(?:toi da|khong qua|chi co|khong vuot)\s*$/.test(prefix) ? "under" : "around";
  return { duration_days: firstDay, duration_days_until: lastDay, duration_nights: night, duration_mode: mode };
}

export function durationDayBounds(intent: TourIntent): { gte?: number; lte: number } | undefined {
  const days = intent.duration_days;
  if (days == null) return undefined;
  if (intent.duration_mode === "under") return { lte: intent.duration_days_until ?? days };
  if (intent.duration_days_until != null) return { gte: days, lte: intent.duration_days_until };
  return intent.duration_mode === "exact" ? { gte: days, lte: days } : { gte: Math.max(1, days - 1), lte: Math.min(180, days + 1) };
}

export function durationDistance(intent: TourIntent, days: number, nights: number): number | null {
  const bounds = durationDayBounds(intent);
  if (bounds && (days < (bounds.gte ?? 1) || days > bounds.lte)) return null;
  const targetNights = intent.duration_nights;
  const nightDistance = targetNights == null ? 0 : Math.abs(nights - targetNights);
  if (targetNights != null) {
    if (intent.duration_mode === "exact" && nightDistance !== 0) return null;
    if (intent.duration_mode === "under" && nights > targetNights) return null;
    // Near the requested nights, or a standard overnight itinerary within the day window.
    if (intent.duration_mode !== "exact" && intent.duration_mode !== "under" && nightDistance > 1
      && !(bounds && Math.abs(days - nights) <= 1)) return null;
  }
  const dayDistance = bounds ? Math.max(0, (intent.duration_days ?? days) - days, days - (intent.duration_days_until ?? intent.duration_days ?? days)) : 0;
  return dayDistance * 2 + nightDistance;
}
