from __future__ import annotations

import csv
from typing import Any, Callable

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .comparison import _county_comparison_review_rows, _local_comparison_review_rows
from .turnout import _normalized_turnout_rows


def _county_president_csv_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
    *,
    missing_label: str,
    county_normalizer: Callable[[Any], str] = _county_name,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    result_rows: list[dict[str, Any]] = []
    other_columns = list(section.get("otherColumns", []))

    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"state", "election_year", "jurisdiction_name", "trump", "harris", *other_columns}
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"{missing_label} presidential CSV missing columns: {', '.join(missing)}")

        for index, row in enumerate(reader, start=2):
            state = str(row.get("state") or "").strip().upper()
            if state != config.code:
                raise ValueError(f"{missing_label} presidential row {index} has wrong state: {row.get('state')!r}")
            year = int_text(row.get("election_year"))
            if year != config.election_year:
                raise ValueError(f"{missing_label} presidential row {index} has wrong election year: {row.get('election_year')!r}")
            county = county_normalizer(row.get("jurisdiction_name"))
            if not county:
                raise ValueError(f"{missing_label} presidential row {index} is missing jurisdiction_name")

            trump = int_text(row.get("trump"))
            harris = int_text(row.get("harris"))
            other = sum(int_text(row.get(column)) for column in other_columns)
            total = trump + harris + other
            result_rows.append(
                {
                    "jurisdictionName": county,
                    "jurisdictionCode": row.get("jurisdiction_code") or county,
                    "level": row.get("level") or "county",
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
            )

    result_rows = sorted(result_rows, key=lambda item: item["jurisdictionName"])
    review_rows, review_metrics = _local_comparison_review_rows(
        config,
        sources,
        result_rows,
        missing_label=missing_label,
        county_normalizer=county_normalizer,
    )
    if not review_rows and config.capabilities.get("reviewGraphs", False):
        review_rows, review_metrics = _county_comparison_review_rows(
            config,
            sources,
            result_rows,
            missing_label=missing_label,
            county_normalizer=county_normalizer,
        )

    if not review_rows and config.capabilities.get("reviewGraphs", False):
        review_rows = [
            {
                "county": row["jurisdictionName"],
                "localUnit": "County total",
                "totalVotes": row["totalVotes"],
                "harris": row["votes"]["Harris"],
                "trump": row["votes"]["Trump"],
                "harrisShare": pct(row["votes"]["Harris"], row["totalVotes"]),
                "trumpShare": pct(row["votes"]["Trump"], row["totalVotes"]),
                "demDropoff": 0,
                "repDropoff": 0,
                "coverageMode": "voteShareOnly",
                "sourceId": source.id,
            }
            for row in result_rows
        ]
        review_metrics = {
            "nativeReviewRows": len(review_rows),
            "nativeReviewWarning": config.raw.get("reviewCharts", {}).get("warning", ""),
            "nativeComparisonRows": 0,
            "nativeComparisonContest": config.raw.get("reviewCharts", {}).get("comparisonContest", ""),
        }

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
        **review_metrics,
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
