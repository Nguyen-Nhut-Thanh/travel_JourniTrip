import provinces from "./vietnam-provinces.json";
import regions from "./vietnam-regions.json";
import { normalizeSearchText } from "../search/text";

export const VIETNAM_PROVINCES = provinces;
export const VIETNAM_REGIONS = regions;
const withoutPrefix = (value: string) => normalizeSearchText(value).replace(/^(?:tinh|thanh pho|tp)\s+/, "");
const provinceByAlias = new Map(provinces.flatMap(province => {
  const name = province.name.replace(/^(?:Tỉnh|Thành phố)\s+/u, "");
  return [province.name, ...province.aliases ?? []].map(alias => [withoutPrefix(alias), name] as const);
}));

/** Administrative aliases only: landmarks such as Đà Lạt, Hội An and Phú Quốc retain their names. */
export function canonicalVietnamProvince(value: string | null | undefined): string | null {
  return value ? provinceByAlias.get(withoutPrefix(value)) ?? null : null;
}
