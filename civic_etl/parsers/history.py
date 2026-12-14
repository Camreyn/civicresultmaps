from __future__ import annotations

import csv
import re
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .jurisdictions import (
    _nevada_jurisdiction_name,
    _maryland_jurisdiction_name,
    _louisiana_parish_name,
    _rhode_island_jurisdiction_name,
    _connecticut_planning_region_name,
)


def _historical_baseline_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    section = config.raw.get("historicalBaselines", {})
    if section.get("format") != "historicalPresidentialCsv":
        return [], {"nativeHistoricalRows": 0}

    source = sources[section["sourceId"]]
    rows: list[dict[str, Any]] = []
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {
            "state",
            "election_year",
            "jurisdiction_name",
            "source_id",
            "source_level",
            "row_method",
            "dem_votes",
            "rep_votes",
            "other_votes",
            "total_votes",
        }
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Historical baseline CSV missing columns: {', '.join(missing)}")

        for index, row in enumerate(reader, start=2):
            state = str(row.get("state") or "").strip().upper()
            if state != config.code:
                raise ValueError(f"Historical baseline row {index} has wrong state: {row.get('state')!r}")
            county = (
                _nevada_jurisdiction_name(row.get("jurisdiction_name"))
                if config.code == "NV"
                else _rhode_island_jurisdiction_name(row.get("jurisdiction_name"))
                if config.code == "RI"
                else _connecticut_planning_region_name(row.get("jurisdiction_name"))
                if config.code == "CT"
                else _maryland_jurisdiction_name(row.get("jurisdiction_name"))
                if config.code == "MD"
                else _louisiana_parish_name(row.get("jurisdiction_name"))
                if config.code == "LA"
                else _county_name(row.get("jurisdiction_name"))
            )
            if not county:
                raise ValueError(f"Historical baseline row {index} is missing jurisdiction_name")
            rows.append(
                {
                    "electionYear": int_text(row.get("election_year")),
                    "sourceId": row.get("source_id") or source.id,
                    "sourceLevel": row.get("source_level") or "county",
                    "rowMethod": row.get("row_method") or "historicalPresidentialCsv",
                    "jurisdictionName": county,
                    "localUnit": row.get("local_unit") or county,
                    "demVotes": int_text(row.get("dem_votes")),
                    "repVotes": int_text(row.get("rep_votes")),
                    "otherVotes": int_text(row.get("other_votes")),
                    "totalVotes": int_text(row.get("total_votes")),
                    "sourceUrl": row.get("source_url") or source.url,
                    "sourceDocumentId": source.id,
                    "jurisdictionTag": (row.get("jurisdiction_tag") or "").strip() or None,
                    "jurisdictionGeoid": (row.get("jurisdiction_geoid") or "").strip() or None,
                    "sourceDisplayName": (row.get("source_display_name") or row.get("source_jurisdiction_name") or row.get("jurisdiction_name") or county),
                    "sourceJurisdictionName": (row.get("source_jurisdiction_name") or row.get("source_display_name") or row.get("jurisdiction_name") or county),
                }
            )

    expected_rows = int_text(section.get("expected", {}).get("rowCount"))
    if expected_rows and len(rows) != expected_rows:
        raise ValueError(f"Historical baseline expected {expected_rows} rows, got {len(rows)}")
    years = sorted({row["electionYear"] for row in rows})
    return rows, {
        "nativeHistoricalRows": len(rows),
        "nativeHistoricalYears": years,
        "nativeHistoricalWarning": section.get("warning", ""),
    }


def _historical_review_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    section = config.raw.get("historicalReview", {})
    if section.get("format") != "historicalReviewCsv":
        return [], {"nativeHistoricalReviewRows": 0, "nativeHistoricalReviewYears": []}

    source = sources[section["sourceId"]]
    rows: list[dict[str, Any]] = []
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {
            "state",
            "election_year",
            "county",
            "local_unit",
            "level",
            "dem_candidate",
            "rep_candidate",
            "dem_votes",
            "rep_votes",
            "other_votes",
            "total_votes",
            "comparison_contest",
            "comparison_dem_candidate",
            "comparison_rep_candidate",
            "comparison_dem_votes",
            "comparison_rep_votes",
            "comparison_other_votes",
            "coverage_mode",
            "source_id",
            "comparison_source_id",
        }
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Historical review CSV missing columns: {', '.join(missing)}")

        for index, row in enumerate(reader, start=2):
            state = str(row.get("state") or "").strip().upper()
            if state != config.code:
                raise ValueError(f"Historical review row {index} has wrong state: {row.get('state')!r}")
            election_year = int_text(row.get("election_year"))
            county = _county_name(row.get("county"))
            local_unit = str(row.get("local_unit") or "").strip()
            level = str(row.get("level") or "local").strip().lower()
            dem_candidate = str(row.get("dem_candidate") or "").strip()
            rep_candidate = str(row.get("rep_candidate") or "").strip()
            comparison_contest = str(row.get("comparison_contest") or "").strip()
            comparison_dem_candidate = str(row.get("comparison_dem_candidate") or "").strip()
            comparison_rep_candidate = str(row.get("comparison_rep_candidate") or "").strip()
            if not election_year or not county or not local_unit:
                raise ValueError(f"Historical review row {index} is missing year, county, or local_unit")
            if not dem_candidate or not rep_candidate:
                raise ValueError(f"Historical review row {index} is missing presidential candidate labels")

            dem_votes = int_text(row.get("dem_votes"))
            rep_votes = int_text(row.get("rep_votes"))
            other_votes = int_text(row.get("other_votes"))
            presidential_sum = dem_votes + rep_votes + other_votes
            total_votes = int_text(row.get("total_votes")) if str(row.get("total_votes") or "").strip() else presidential_sum
            comparison_dem_votes = int_text(row.get("comparison_dem_votes"))
            comparison_rep_votes = int_text(row.get("comparison_rep_votes"))
            comparison_other_votes = int_text(row.get("comparison_other_votes"))
            comparison_total_votes = comparison_dem_votes + comparison_rep_votes + comparison_other_votes
            vote_fields = {
                "dem_votes": dem_votes,
                "rep_votes": rep_votes,
                "other_votes": other_votes,
                "total_votes": total_votes,
                "comparison_dem_votes": comparison_dem_votes,
                "comparison_rep_votes": comparison_rep_votes,
                "comparison_other_votes": comparison_other_votes,
            }
            negative_fields = [name for name, value in vote_fields.items() if value < 0]
            if negative_fields:
                raise ValueError(f"Historical review row {index} has negative votes in: {', '.join(negative_fields)}")
            if total_votes <= 0 or total_votes != presidential_sum:
                raise ValueError(
                    f"Historical review row {index} total_votes must equal dem_votes + rep_votes + other_votes"
                )

            has_comparison = bool(comparison_contest)
            if has_comparison and (
                not comparison_dem_candidate
                or not comparison_rep_candidate
                or comparison_total_votes <= 0
            ):
                raise ValueError(f"Historical review row {index} has an incomplete comparison contest")
            if not has_comparison and (
                comparison_dem_candidate
                or comparison_rep_candidate
                or comparison_total_votes
            ):
                raise ValueError(
                    f"Historical review row {index} has comparison values without comparison_contest"
                )

            jurisdiction_tag = (row.get("jurisdiction_tag") or "").strip() or None
            if jurisdiction_tag and not re.fullmatch(r"county:\d{5}", jurisdiction_tag):
                raise ValueError(f"Historical review row {index} has invalid jurisdiction_tag: {jurisdiction_tag!r}")
            row_source_id = str(row.get("source_id") or source.id).strip()
            comparison_source_id = str(row.get("comparison_source_id") or row_source_id).strip()
            unknown_source_ids = [
                source_id
                for source_id in {row_source_id, comparison_source_id}
                if source_id not in sources
            ]
            if unknown_source_ids:
                raise ValueError(
                    f"Historical review row {index} references unknown source ids: {', '.join(sorted(unknown_source_ids))}"
                )
            source_url = str(row.get("source_url") or sources[row_source_id].url).strip()
            if source_url != sources[row_source_id].url:
                raise ValueError(
                    f"Historical review row {index} source_url does not match source_id {row_source_id}"
                )
            coverage_mode = str(row.get("coverage_mode") or "").strip() or (
                "historicalComparison" if has_comparison else "voteShareOnly"
            )
            rows.append(
                {
                    "electionYear": election_year,
                    "county": county,
                    "jurisdictionTag": jurisdiction_tag,
                    "localUnit": local_unit,
                    "level": level,
                    "demCandidate": dem_candidate,
                    "repCandidate": rep_candidate,
                    "demVotes": dem_votes,
                    "repVotes": rep_votes,
                    "otherVotes": other_votes,
                    "totalVotes": total_votes,
                    "demShare": pct(dem_votes, total_votes),
                    "repShare": pct(rep_votes, total_votes),
                    "demDropoff": pct(dem_votes - comparison_dem_votes, total_votes) if has_comparison else 0,
                    "repDropoff": pct(rep_votes - comparison_rep_votes, total_votes) if has_comparison else 0,
                    "comparisonContest": comparison_contest,
                    "comparisonDemCandidate": comparison_dem_candidate,
                    "comparisonRepCandidate": comparison_rep_candidate,
                    "comparisonDemVotes": comparison_dem_votes,
                    "comparisonRepVotes": comparison_rep_votes,
                    "comparisonOtherVotes": comparison_other_votes,
                    "comparisonDemCandidatePresent": bool(has_comparison and comparison_dem_candidate),
                    "comparisonRepCandidatePresent": bool(has_comparison and comparison_rep_candidate),
                    "coverageMode": coverage_mode,
                    "sourceId": row_source_id,
                    "comparisonSourceId": comparison_source_id,
                    "sourceUrl": source_url,
                }
            )

    expected = section.get("expected", {})
    expected_rows = int_text(expected.get("rowCount"))
    if expected_rows and len(rows) != expected_rows:
        raise ValueError(f"Historical review expected {expected_rows} rows, got {len(rows)}")
    years = sorted({row["electionYear"] for row in rows})
    expected_years = sorted(int_text(value) for value in expected.get("years", []) if int_text(value))
    if expected_years and years != expected_years:
        raise ValueError(f"Historical review expected years {expected_years}, got {years}")
    row_counts_by_year = {year: sum(1 for row in rows if row["electionYear"] == year) for year in years}
    expected_counts = {int_text(year): int_text(count) for year, count in expected.get("rowCountsByYear", {}).items()}
    mismatched_counts = {
        year: {"actual": row_counts_by_year.get(year, 0), "expected": count}
        for year, count in expected_counts.items()
        if count and row_counts_by_year.get(year, 0) != count
    }
    if mismatched_counts:
        raise ValueError(f"Historical review row-count reconciliation failed: {mismatched_counts}")

    return rows, {
        "nativeHistoricalReviewRows": len(rows),
        "nativeHistoricalReviewYears": years,
        "nativeHistoricalReviewRowsByYear": row_counts_by_year,
        "nativeHistoricalReviewComparisonRows": sum(1 for row in rows if row["comparisonContest"]),
        "nativeHistoricalReviewWarning": section.get("warning", ""),
    }
