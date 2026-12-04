"""Shared administrative names; region membership is resolved from the database hierarchy."""
import json
from pathlib import Path

from app.core.normalizer import normalized

DATA_DIR = Path(__file__).resolve().parents[4] / "packages/shared/src/locations"
PROVINCES = json.loads((DATA_DIR / "vietnam-provinces.json").read_text(encoding="utf-8-sig"))
REGIONS = json.loads((DATA_DIR / "vietnam-regions.json").read_text(encoding="utf-8-sig"))


def without_prefix(value: str) -> str:
    value = normalized(value)
    for prefix in ("thanh pho ", "tinh ", "tp "):
        if value.startswith(prefix):
            return value[len(prefix):]
    return value


PROVINCE_NAMES = {
    without_prefix(alias): province["name"].removeprefix("Tỉnh ").removeprefix("Thành phố ")
    for province in PROVINCES for alias in [province["name"], *province.get("aliases", [])]
}
REGION_NAMES = {normalized(alias): region["name"] for region in REGIONS for alias in region["aliases"]}
PROVINCE_SYNONYMS = {
    alias: [name for name, current in PROVINCE_NAMES.items() if current == canonical]
    for alias, canonical in PROVINCE_NAMES.items()
}


def canonical_province(value: str | None) -> str | None:
    return PROVINCE_NAMES.get(without_prefix(value)) if value else None
