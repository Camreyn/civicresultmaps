from __future__ import annotations

from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct
from .county_csv import _county_president_csv_rows
from .jurisdictions import RHODE_ISLAND_CITY_TOWN_COUNTIES, _rhode_island_county_name


def _rhode_island_county_president_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    raw_result_rows, review_rows, turnout_rows, metrics = _county_president_csv_rows(
        config,
        sources,
        missing_label="Rhode Island BOE official results",
        county_normalizer=_rhode_island_county_name,
    )
    county_totals: dict[str, dict[str, Any]] = {}
    non_geographic_rows: list[dict[str, Any]] = []

    for row in raw_result_rows:
        level = str(row.get("level") or "county").strip()
        if level != "city_town":
            non_geographic_rows.append(row)
            continue

        county = str(row.get("jurisdictionName") or "").strip()
        if county not in set(RHODE_ISLAND_CITY_TOWN_COUNTIES.values()):
            raise ValueError(f"Rhode Island BOE city/town row did not map to a county: {row.get('jurisdictionName')!r}")
        values = county_totals.setdefault(
            county,
            {"trump": 0, "harris": 0, "other": 0, "total": 0, "sourceId": row.get("sourceId")},
        )
        values["trump"] += int_text(row.get("votes", {}).get("Trump"))
        values["harris"] += int_text(row.get("votes", {}).get("Harris"))
        values["other"] += int_text(row.get("votes", {}).get("Other"))
        values["total"] += int_text(row.get("totalVotes"))

    county_rows = [
        {
            "jurisdictionName": county,
            "jurisdictionCode": county.upper().replace(" COUNTY", "").replace(" ", "_"),
            "level": "county",
            "votes": {
                "Trump": values["trump"],
                "Harris": values["harris"],
                "Other": values["other"],
            },
            "totalVotes": values["total"],
            "margin": values["trump"] - values["harris"],
            "marginPct": pct(values["trump"] - values["harris"], values["total"]),
            "sourceId": values["sourceId"],
        }
        for county, values in sorted(county_totals.items())
    ]
    result_rows = county_rows + sorted(non_geographic_rows, key=lambda item: item["jurisdictionName"])
    metrics = {
        **metrics,
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": sum(row["totalVotes"] for row in result_rows),
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        "nativeMapResultRows": len(county_rows),
        "nativeNonGeographicResultRows": len(non_geographic_rows),
    }
    return result_rows, review_rows, turnout_rows, metrics
