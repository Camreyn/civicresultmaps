from __future__ import annotations

import re
from typing import Any

from .common import _county_name


def _texas_county_name(raw: Any) -> str:
    value = str(raw or "").strip()
    if re.fullmatch(r"la\s*salle(?:\s+county)?", value, re.IGNORECASE):
        return "Lasalle County"
    return _county_name(value)


def _nevada_jurisdiction_name(raw: Any) -> str:
    value = str(raw or "").strip()
    if re.fullmatch(r"carson\s+city(?:\s+county)?", value, re.IGNORECASE):
        return "Carson City"
    return _county_name(value)


def _maryland_jurisdiction_name(raw: Any) -> str:
    value = str(raw or "").strip()
    if re.fullmatch(r"baltimore\s+city(?:\s+county)?", value, re.IGNORECASE):
        return "Baltimore City"
    return _county_name(value)


def _louisiana_parish_name(raw: Any) -> str:
    value = str(raw or "").strip()
    if not value:
        return ""
    titled = value.title() if value.isupper() else value
    return titled if re.search(r"\bparish$", titled, re.IGNORECASE) else f"{titled} Parish"
def _missouri_jurisdiction_name(raw: Any) -> str:
    value = str(raw or "").strip()
    if re.fullmatch(r"kansas\s+city(?:\s+county)?", value, re.IGNORECASE):
        return "Kansas City"
    if re.fullmatch(r"st\.?\s+louis\s+city(?:\s+county)?", value, re.IGNORECASE):
        return "St. Louis City"
    return _county_name(value)


def _rhode_island_jurisdiction_name(raw: Any) -> str:
    return str(raw or "").strip()


def _alaska_jurisdiction_name(raw: Any) -> str:
    return str(raw or "").strip()

RHODE_ISLAND_CITY_TOWN_COUNTIES = {
    "Barrington": "Bristol County",
    "Bristol": "Bristol County",
    "Warren": "Bristol County",
    "Coventry": "Kent County",
    "East Greenwich": "Kent County",
    "Warwick": "Kent County",
    "West Greenwich": "Kent County",
    "West Warwick": "Kent County",
    "Jamestown": "Newport County",
    "Little Compton": "Newport County",
    "Middletown": "Newport County",
    "Newport": "Newport County",
    "Portsmouth": "Newport County",
    "Tiverton": "Newport County",
    "Burrillville": "Providence County",
    "Central Falls": "Providence County",
    "Cranston": "Providence County",
    "Cumberland": "Providence County",
    "East Providence": "Providence County",
    "Foster": "Providence County",
    "Glocester": "Providence County",
    "Johnston": "Providence County",
    "Lincoln": "Providence County",
    "North Providence": "Providence County",
    "North Smithfield": "Providence County",
    "Pawtucket": "Providence County",
    "Providence": "Providence County",
    "Scituate": "Providence County",
    "Smithfield": "Providence County",
    "Woonsocket": "Providence County",
    "Charlestown": "Washington County",
    "Exeter": "Washington County",
    "Hopkinton": "Washington County",
    "Narragansett": "Washington County",
    "New Shoreham": "Washington County",
    "North Kingstown": "Washington County",
    "Richmond": "Washington County",
    "South Kingstown": "Washington County",
    "Westerly": "Washington County",
}


def _rhode_island_county_name(raw: Any) -> str:
    name = _rhode_island_jurisdiction_name(raw)
    return RHODE_ISLAND_CITY_TOWN_COUNTIES.get(name, name)


def _connecticut_planning_region_name(raw: Any) -> str:
    return str(raw or "").strip()
