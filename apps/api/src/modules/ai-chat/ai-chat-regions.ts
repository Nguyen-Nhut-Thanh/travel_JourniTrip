import type { TourIntent } from "shared";
import { canonicalVietnamProvince, VIETNAM_REGIONS } from "shared";

type TourRegion = NonNullable<TourIntent["destination_region"]>;
type RegionFilters = Pick<TourIntent, "destination_region" | "departure_region">;

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "")
  .replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
export const TOUR_REGION_LABELS = Object.fromEntries(VIETNAM_REGIONS.map(region =>
  [region.key, region.name[0].toLowerCase() + region.name.slice(1)])) as Record<TourRegion, string>;
const REGION_SLUGS = Object.fromEntries(VIETNAM_REGIONS.map(region => [region.key, region.slug])) as Record<TourRegion, string>;
const REGION_ALIASES = Object.fromEntries(VIETNAM_REGIONS.flatMap(region => region.aliases.map(alias =>
  [normalize(alias), region.key]))) as Record<string, TourRegion>;
const regionPattern = () => new RegExp(`\\b(?:${Object.keys(REGION_ALIASES).map(alias =>
  alias === "mien bac" ? `${alias}(?! trung bo)` : alias).join("|")})\\b`, "g");

export function exactTourRegion(value: string | null | undefined): TourRegion | null {
  return REGION_ALIASES[normalize(value ?? "")] ?? null;
}

export function statedTourRegions(message: string): RegionFilters {
  const text = normalize(message);
  const result: RegionFilters = { destination_region: null, departure_region: null };
  for (const match of text.matchAll(regionPattern())) {
    const prefix = text.slice(0, match.index).trimEnd();
    if (/\b(?:khong(?: di| den| chon)?|ngoai tru|tru|bo)\s*$/.test(prefix)) continue;
    const departure = /\b(?:tu|khoi hanh|xuat phat|diem don|don khach)(?: (?:o|tai))?$/.test(prefix);
    result[departure ? "departure_region" : "destination_region"] = REGION_ALIASES[match[0]];
  }
  return result;
}

/** Only a complete, unqualified region availability question can bypass interpretation. */
export function parseTourRegionQuestion(message: string): RegionFilters | null {
  const regions = statedTourRegions(message);
  if (!regions.destination_region && !regions.departure_region) return null;
  const remainder = normalize(message).replace(regionPattern(), " ")
    .replace(/\b(?:co|con|khong|ko|k|hong|hok|khum|tour|du|lich|nao|vay|z|a|ah|nhi|nhe|ha|ban|minh|toi|ben|cho|tim|xem|o|den|di|toi|khoi|hanh|xuat|phat|tu)\b/g, " ").trim();
  return remainder ? null : regions;
}

type RegionLocation = { location_id: number; parent_id: number | null; slug: string; country_code: string | null; name?: string; location_type?: string };

/** Resolve the catalog hierarchy at any depth; names and departure points cannot classify a destination. */
export function regionLocationIds(locations: RegionLocation[], region: TourRegion): number[] {
  const currentProvinces = new Map(locations.filter(location => location.location_type === "province_state" && location.country_code === "VN")
    .filter(location => normalize(location.name ?? location.slug).replace(/^(?:tinh|thanh pho)\s+/, "") === normalize(canonicalVietnamProvince(location.name) ?? ""))
    .map(location => [canonicalVietnamProvince(location.name), location.location_id]));
  const children = new Map<number, RegionLocation[]>();
  for (const location of locations) {
    const currentProvince = location.location_type === "province_state" && location.country_code === "VN"
      ? currentProvinces.get(canonicalVietnamProvince(location.name)) : undefined;
    const parentId = currentProvince && currentProvince !== location.location_id ? currentProvince : location.parent_id;
    if (parentId == null) continue;
    const siblings = children.get(parentId) ?? [];
    siblings.push(location);
    children.set(parentId, siblings);
  }
  const pending = locations.filter(location => location.slug === REGION_SLUGS[region] && location.country_code === "VN");
  const seen = new Set<number>();
  for (let index = 0; index < pending.length; index++) {
    const location = pending[index];
    if (seen.has(location.location_id) || (location.country_code && location.country_code !== "VN")) continue;
    seen.add(location.location_id);
    pending.push(...children.get(location.location_id) ?? []);
  }
  return [...seen];
}
