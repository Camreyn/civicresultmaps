from __future__ import annotations

import json
from typing import Any

from ..models import EtlConfig, SourceConfig
from .comparison import _local_comparison_review_rows
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _indiana_enr_county_json_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    source_path = _artifact_path(source)
    base_dir = source_path.parent
    president_data = json.loads(source_path.read_text(encoding="utf-8-sig"))
    comparison_data = json.loads((base_dir / section.get("comparisonFile", "OffCatC_1006_A.json")).read_text(encoding="utf-8-sig"))

    def regions(payload: dict[str, Any]) -> list[dict[str, Any]]:
        value = payload.get("Root", {}).get("OfficeCategory", {}).get("Regions", {}).get("Region", [])
        return value if isinstance(value, list) else [value]

    def candidate_votes(region: dict[str, Any]) -> tuple[int, int, int, int]:
        candidates = region.get("RegionSummary", {}).get("Race", {}).get("Candidates", {}).get("Candidate", [])
        candidates = candidates if isinstance(candidates, list) else [candidates]
        dem = 0
        rep = 0
        other = 0
        for candidate in candidates:
            votes = int_text(candidate.get("TOTAL"))
            party = str(candidate.get("PARTY") or "").strip().upper()
            if party == "D":
                dem += votes
            elif party == "R":
                rep += votes
            else:
                other += votes
        return dem, rep, other, dem + rep + other

    comparison_by_county: dict[str, dict[str, int]] = {}
    for region in regions(comparison_data):
        county = _county_name(region.get("MAP_JURISDICTION_NAME"))
        if not county:
            continue
        dem, rep, _other, total = candidate_votes(region)
        comparison_by_county[county] = {"dem": dem, "rep": rep, "total": total}

    result_rows: list[dict[str, Any]] = []
    review_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    for region in regions(president_data):
        county = _county_name(region.get("MAP_JURISDICTION_NAME"))
        if not county:
            continue
        harris, trump, other, total = candidate_votes(region)
        if not total:
            continue
        result_row = {
            "jurisdictionName": county,
            "jurisdictionCode": str(region.get("MAP_FIPS") or "").strip(),
            "level": "county",
            "votes": {
                "Trump": trump,
                "Harris": harris,
                "Other": other,
            },
            "totalVotes": total,
            "margin": trump - harris,
            "marginPct": pct(trump - harris, total),
            "sourceId": source.id,
        }
        result_rows.append(result_row)

        comparison = comparison_by_county.get(county, {"dem": 0, "rep": 0, "total": 0})
        has_comparison = bool(comparison["total"])
        if has_comparison:
            comparison_rows += 1
        review_rows.append(
            {
                "county": county,
                "localUnit": "County total",
                "totalVotes": total,
                "harris": harris,
                "trump": trump,
                "harrisShare": pct(harris, total),
                "trumpShare": pct(trump, total),
                "demDropoff": pct(harris - comparison["dem"], total) if has_comparison else 0,
                "repDropoff": pct(trump - comparison["rep"], total) if has_comparison else 0,
                "coverageMode": section.get("comparisonCoverageMode", "presidentVsSenate") if has_comparison else "voteShareOnly",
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
        "nativeReviewWarning": config.raw.get("reviewCharts", {}).get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": section.get("comparisonContestLabel", "United States Senator"),
        **turnout_metrics,
    }
    return sorted(result_rows, key=lambda item: item["jurisdictionName"]), sorted(review_rows, key=lambda item: item["county"]), turnout_rows, metrics


def indiana_rows(config: EtlConfig, sources: dict[str, SourceConfig]):
    results, review, turnout, metrics = _indiana_enr_county_json_rows(config, sources)
    if config.raw.get("reviewCharts", {}).get("format") == "localComparisonCsv":
        review, review_metrics = _local_comparison_review_rows(
            config,
            sources,
            results,
            missing_label="Indiana MIT/OpenElections supplemental precinct review",
        )
        metrics = {**metrics, **review_metrics}
    return results, review, turnout, metrics
