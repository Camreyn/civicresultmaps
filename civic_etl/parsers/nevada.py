from __future__ import annotations

import csv
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path
from .comparison import _county_comparison_review_rows, _local_comparison_review_rows
from .jurisdictions import _nevada_jurisdiction_name
from .turnout import _normalized_turnout_rows


def _nevada_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    other_columns = section.get("otherColumns", [])

    result_rows: list[dict[str, Any]] = []
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"state", "election_year", "jurisdiction_name", "trump", "harris", *other_columns}
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Nevada statewide results CSV missing columns: {', '.join(missing)}")

        for index, row in enumerate(reader, start=2):
            state = str(row.get("state") or "").strip().upper()
            if state != config.code:
                raise ValueError(f"Nevada results row {index} has wrong state: {row.get('state')!r}")
            year = int_text(row.get("election_year"))
            if year != config.election_year:
                raise ValueError(f"Nevada results row {index} has wrong election year: {row.get('election_year')!r}")
            county = _nevada_jurisdiction_name(row.get("jurisdiction_name"))
            if not county:
                raise ValueError(f"Nevada results row {index} is missing jurisdiction_name")

            trump = int_text(row.get("trump"))
            harris = int_text(row.get("harris"))
            other = sum(int_text(row.get(column)) for column in other_columns)
            total = trump + harris + other
            if not total:
                continue
            result_rows.append(
                {
                    "jurisdictionName": county,
                    "jurisdictionCode": county.upper().replace(" COUNTY", ""),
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
            )

    turnout_rows: list[dict[str, Any]] = []
    turnout_metrics: dict[str, Any] = {"nativeTurnoutRows": 0}
    if config.raw.get("turnout", {}).get("format") in {"normalizedTurnoutCsv", "eacTurnoutCsv"}:
        turnout_rows, turnout_metrics = _normalized_turnout_rows(config, sources)

    review_rows, review_metrics = _local_comparison_review_rows(
        config,
        sources,
        result_rows,
        missing_label="Nevada local results",
        county_normalizer=_nevada_jurisdiction_name,
    )
    if not review_rows:
        review_rows, review_metrics = _county_comparison_review_rows(
            config,
            sources,
            result_rows,
            missing_label="Nevada statewide results",
            county_normalizer=_nevada_jurisdiction_name,
        )
    metrics = {
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": sum(row["totalVotes"] for row in result_rows),
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        **review_metrics,
        **turnout_metrics,
    }
    return sorted(result_rows, key=lambda item: item["jurisdictionName"]), review_rows, turnout_rows, metrics
