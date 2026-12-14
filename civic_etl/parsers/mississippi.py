from __future__ import annotations

import csv
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _mississippi_election_recap_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    president_office = section.get("presidentOffice", "United States-President")
    comparison_section = config.raw.get("reviewCharts", {})
    comparison_office = comparison_section.get("comparisonOffice", "United States-Senate")

    counties: dict[str, dict[str, int]] = {}
    comparison: dict[str, dict[str, int]] = {}
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"County", "Office", "Candidate", "Party", "County Total", "State Total"}
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Mississippi election recap CSV missing columns: {', '.join(missing)}")

        for row in reader:
            office = str(row.get("Office") or "").strip()
            if office not in {president_office, comparison_office}:
                continue
            county = _county_name(row.get("County"))
            if not county:
                continue
            party = str(row.get("Party") or "").strip().lower()
            votes = int_text(row.get("County Total"))
            if office == president_office:
                bucket = counties.setdefault(county, {"harris": 0, "other": 0, "total": 0, "trump": 0})
                if party == "democrat":
                    bucket["harris"] += votes
                elif party == "republican":
                    bucket["trump"] += votes
                else:
                    bucket["other"] += votes
                bucket["total"] += votes
            else:
                bucket = comparison.setdefault(county, {"dem": 0, "other": 0, "rep": 0, "total": 0})
                if party == "democrat":
                    bucket["dem"] += votes
                elif party == "republican":
                    bucket["rep"] += votes
                else:
                    bucket["other"] += votes
                bucket["total"] += votes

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

    review_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    for row in result_rows:
        county = row["jurisdictionName"]
        comparison_values = comparison.get(county, {"dem": 0, "other": 0, "rep": 0, "total": 0})
        has_comparison = bool(comparison_values["total"])
        if has_comparison:
            comparison_rows += 1
        total = row["totalVotes"]
        review_rows.append(
            {
                "county": county,
                "localUnit": "County total",
                "totalVotes": total,
                "harris": row["votes"]["Harris"],
                "trump": row["votes"]["Trump"],
                "harrisShare": pct(row["votes"]["Harris"], total),
                "trumpShare": pct(row["votes"]["Trump"], total),
                "demDropoff": pct(row["votes"]["Harris"] - comparison_values["dem"], total) if has_comparison else 0,
                "repDropoff": pct(row["votes"]["Trump"] - comparison_values["rep"], total) if has_comparison else 0,
                "coverageMode": comparison_section.get("coverageMode", "presidentVsSenate") if has_comparison else "voteShareOnly",
                "comparisonContest": comparison_section.get("comparisonContest", ""),
                "comparisonDemVotes": comparison_values["dem"],
                "comparisonRepVotes": comparison_values["rep"],
                "comparisonOtherVotes": comparison_values["other"],
                "sourceId": source.id,
            }
        )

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
        "nativeReviewWarning": comparison_section.get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": comparison_section.get("comparisonContest", ""),
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
