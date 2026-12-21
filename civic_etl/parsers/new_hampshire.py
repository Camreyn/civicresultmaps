from __future__ import annotations

import csv
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _new_hampshire_town_ward_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    review_section = config.raw.get("reviewCharts", {})
    use_house_comparison = review_section.get("comparisonContest") == "U.S. House"
    counties: dict[str, dict[str, int]] = {}
    review_rows: list[dict[str, Any]] = []
    comparison_rows = 0

    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {
            "state",
            "election_year",
            "county",
            "local_unit",
            "pres_harris",
            "pres_trump",
            "pres_other",
            "pres_total",
            "gov_dem",
            "gov_rep",
            "gov_other",
            "gov_total",
        }
        if use_house_comparison:
            required.update({"house_dem", "house_rep", "house_other", "house_total"})
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"New Hampshire town/ward CSV missing columns: {', '.join(missing)}")

        for index, row in enumerate(reader, start=2):
            state = str(row.get("state") or "").strip().upper()
            if state != config.code:
                raise ValueError(f"New Hampshire town/ward row {index} has wrong state: {row.get('state')!r}")
            year = int_text(row.get("election_year"))
            if year != config.election_year:
                raise ValueError(f"New Hampshire town/ward row {index} has wrong election year: {row.get('election_year')!r}")
            county = _county_name(row.get("county"))
            local_unit = str(row.get("local_unit") or "").strip()
            if not county or not local_unit:
                raise ValueError(f"New Hampshire town/ward row {index} is missing county/local_unit")

            harris = int_text(row.get("pres_harris"))
            trump = int_text(row.get("pres_trump"))
            other = int_text(row.get("pres_other"))
            total = int_text(row.get("pres_total"))
            if total:
                bucket = counties.setdefault(county, {"harris": 0, "other": 0, "total": 0, "trump": 0})
                bucket["harris"] += harris
                bucket["trump"] += trump
                bucket["other"] += other
                bucket["total"] += total

            gov_dem = int_text(row.get("gov_dem"))
            gov_rep = int_text(row.get("gov_rep"))
            gov_other = int_text(row.get("gov_other"))
            gov_total = int_text(row.get("gov_total"))
            house_dem = int_text(row.get("house_dem"))
            house_rep = int_text(row.get("house_rep"))
            house_other = int_text(row.get("house_other"))
            house_total = int_text(row.get("house_total"))
            comparison_dem = house_dem if use_house_comparison else gov_dem
            comparison_rep = house_rep if use_house_comparison else gov_rep
            comparison_other = house_other if use_house_comparison else gov_other
            comparison_total = house_total if use_house_comparison else gov_total
            if not total:
                continue
            has_comparison = bool(comparison_total)
            if has_comparison:
                comparison_rows += 1
            review_rows.append(
                {
                    "county": county,
                    "localUnit": local_unit,
                    "totalVotes": total,
                    "harris": harris,
                    "trump": trump,
                    "harrisShare": pct(harris, total),
                    "trumpShare": pct(trump, total),
                    "demDropoff": pct(harris - comparison_dem, total) if has_comparison else 0,
                    "repDropoff": pct(trump - comparison_rep, total) if has_comparison else 0,
                    "coverageMode": review_section.get("coverageMode", "presidentVsGovernor") if has_comparison else "voteShareOnly",
                    "comparisonContest": review_section.get("comparisonContest", ""),
                    "comparisonDemVotes": comparison_dem,
                    "comparisonRepVotes": comparison_rep,
                    "comparisonOtherVotes": comparison_other,
                    "sourceId": source.id,
                }
            )

    result_rows = [
        {
            "jurisdictionName": county,
            "jurisdictionCode": county.upper().replace(" COUNTY", ""),
            "level": "county",
            "votes": {
                "Trump": values["trump"],
                "Harris": values["harris"],
                "Other": values["other"],
            },
            "totalVotes": values["total"],
            "margin": values["trump"] - values["harris"],
            "marginPct": pct(values["trump"] - values["harris"], values["total"]),
            "sourceId": source.id,
        }
        for county, values in sorted(counties.items())
        if values["total"]
    ]

    turnout_rows: list[dict[str, Any]] = []
    turnout_metrics: dict[str, Any] = {"nativeTurnoutRows": 0}
    if config.raw.get("turnout", {}).get("format") in {"normalizedTurnoutCsv", "eacTurnoutCsv"}:
        turnout_rows, turnout_metrics = _normalized_turnout_rows(config, sources)

    metrics = {
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": sum(row["totalVotes"] for row in result_rows),
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": review_section.get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": review_section.get("comparisonContest", ""),
        **turnout_metrics,
    }
    return result_rows, sorted(review_rows, key=lambda item: (item["county"], item["localUnit"])), turnout_rows, metrics
