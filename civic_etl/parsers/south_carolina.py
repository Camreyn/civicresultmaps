from __future__ import annotations

import csv
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _sc_csv_rows(source: SourceConfig) -> tuple[list[list[str]], list[str], list[str], int, int]:
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.reader(handle))
    if len(rows) < 3:
        raise ValueError(f"South Carolina Election History CSV has too few rows: {source.local_file}")

    candidate_header = rows[0]
    party_header = rows[1]
    try:
        total_votes_index = candidate_header.index("Total Votes Cast")
        total_ballots_index = candidate_header.index("Total Ballots Cast")
    except ValueError as error:
        raise ValueError(f"South Carolina Election History CSV missing total columns: {source.local_file}") from error

    return rows[2:], candidate_header, party_header, total_votes_index, total_ballots_index


def _sc_party_bucket(party: str, candidate: str) -> str:
    normalized_party = " ".join(str(party or "").strip().lower().split())
    normalized_candidate = " ".join(str(candidate or "").strip().lower().split())
    if normalized_party == "democratic":
        return "dem"
    if normalized_party == "republican":
        return "rep"
    if "kamala" in normalized_candidate and "harris" in normalized_candidate:
        return "dem"
    if "donald" in normalized_candidate and "trump" in normalized_candidate:
        return "rep"
    return "other"


def _sc_values_from_row(row: list[str], candidate_header: list[str], party_header: list[str], total_votes_index: int, total_ballots_index: int) -> dict[str, int]:
    values = {
        "dem": 0,
        "other": 0,
        "rep": 0,
        "total": int_text(row[total_votes_index] if len(row) > total_votes_index else 0),
        "total_ballots": int_text(row[total_ballots_index] if len(row) > total_ballots_index else 0),
    }
    for index in range(2, total_votes_index):
        votes = int_text(row[index] if len(row) > index else 0)
        bucket = _sc_party_bucket(
            party_header[index] if len(party_header) > index else "",
            candidate_header[index] if len(candidate_header) > index else "",
        )
        values[bucket] += votes
    return values


def _south_carolina_election_history_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    result_section = config.raw["certifiedResults"]
    review_section = config.raw.get("reviewCharts", {})
    president_source = sources[result_section["sourceId"]]
    comparison_source = sources[review_section["sourceId"]]

    president_rows, president_header, president_parties, president_total_index, president_ballots_index = _sc_csv_rows(president_source)
    county_results: dict[str, dict[str, int]] = {}
    precincts: dict[tuple[str, str], dict[str, Any]] = {}
    current_county = ""
    presidential_precinct_rows = 0
    zero_presidential_precinct_rows = 0

    for row in president_rows:
        if len(row) < 2:
            continue
        row_type = str(row[0] or "").strip()
        label = str(row[1] or "").strip()
        if row_type == "County":
            current_county = _county_name(label)
            county_results[current_county] = _sc_values_from_row(row, president_header, president_parties, president_total_index, president_ballots_index)
            continue
        if row_type != "Precinct" or not current_county or not label:
            continue

        presidential_precinct_rows += 1
        values = _sc_values_from_row(row, president_header, president_parties, president_total_index, president_ballots_index)
        if not values["total"]:
            zero_presidential_precinct_rows += 1
            continue
        precincts[(current_county, label)] = {
            "county": current_county,
            "localUnit": label,
            "harris": values["dem"],
            "trump": values["rep"],
            "other": values["other"],
            "totalVotes": values["total"],
            "totalBallots": values["total_ballots"],
        }

    comparison_by_key: dict[tuple[str, str], dict[str, int]] = {}
    comparison_precinct_rows = 0
    duplicate_comparison_rows = 0
    for contest_id in review_section.get("comparisonContestIds", []):
        contest_file = _artifact_path(comparison_source) / f"us-house-{contest_id}.csv"
        if not contest_file.exists():
            raise FileNotFoundError(f"missing South Carolina U.S. House comparison CSV: {contest_file}")
        contest_source = SourceConfig(
            id=comparison_source.id,
            category=comparison_source.category,
            url=comparison_source.url,
            local_file=str(contest_file),
            parser=comparison_source.parser,
            authority=comparison_source.authority,
            timestamp_basis=comparison_source.timestamp_basis,
            confidence=comparison_source.confidence,
            status=comparison_source.status,
            raw=comparison_source.raw,
        )
        house_rows, house_header, house_parties, house_total_index, house_ballots_index = _sc_csv_rows(contest_source)
        current_house_county = ""
        for row in house_rows:
            if len(row) < 2:
                continue
            row_type = str(row[0] or "").strip()
            label = str(row[1] or "").strip()
            if row_type == "County":
                current_house_county = _county_name(label)
                continue
            if row_type != "Precinct" or not current_house_county or not label:
                continue

            comparison_precinct_rows += 1
            values = _sc_values_from_row(row, house_header, house_parties, house_total_index, house_ballots_index)
            key = (current_house_county, label)
            if key in comparison_by_key:
                duplicate_comparison_rows += 1
            bucket = comparison_by_key.setdefault(key, {"dem": 0, "other": 0, "rep": 0, "total": 0, "total_ballots": 0})
            bucket["dem"] += values["dem"]
            bucket["rep"] += values["rep"]
            bucket["other"] += values["other"]
            bucket["total"] += values["total"]
            bucket["total_ballots"] += values["total_ballots"]

    review_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    missing_comparison_rows = 0
    for key, row in sorted(precincts.items()):
        comparison = comparison_by_key.get(key)
        has_comparison = bool(comparison and comparison["total"])
        if has_comparison:
            comparison_rows += 1
        else:
            missing_comparison_rows += 1
        total = row["totalVotes"]
        review_rows.append(
            {
                "county": row["county"],
                "localUnit": row["localUnit"],
                "totalVotes": total,
                "harris": row["harris"],
                "trump": row["trump"],
                "harrisShare": pct(row["harris"], total),
                "trumpShare": pct(row["trump"], total),
                "demDropoff": pct(row["harris"] - comparison["dem"], total) if has_comparison else 0,
                "repDropoff": pct(row["trump"] - comparison["rep"], total) if has_comparison else 0,
                "coverageMode": review_section.get("coverageMode", "presidentVsUSHouse") if has_comparison else "voteShareOnly",
                "comparisonContest": review_section.get("comparisonContest", "United States House"),
                "comparisonDemVotes": comparison["dem"] if comparison else 0,
                "comparisonRepVotes": comparison["rep"] if comparison else 0,
                "comparisonOtherVotes": comparison["other"] if comparison else 0,
                "sourceId": president_source.id,
            }
        )

    result_rows = [
        {
            "jurisdictionName": county,
            "jurisdictionCode": county.upper().replace(" COUNTY", ""),
            "level": "county",
            "votes": {
                "Trump": values["rep"],
                "Harris": values["dem"],
                "Other": values["other"],
            },
            "totalVotes": values["total"],
            "margin": values["rep"] - values["dem"],
            "marginPct": pct(values["rep"] - values["dem"], values["total"]),
            "sourceId": president_source.id,
        }
        for county, values in sorted(county_results.items())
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
        "nativeComparisonContest": review_section.get("comparisonContest", "United States House"),
        "nativeMissingComparisonRows": missing_comparison_rows,
        "nativePresidentialPrecinctRows": presidential_precinct_rows,
        "nativeZeroPresidentialPrecinctRows": zero_presidential_precinct_rows,
        "nativeComparisonPrecinctRows": comparison_precinct_rows,
        "nativeDuplicateComparisonRows": duplicate_comparison_rows,
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
