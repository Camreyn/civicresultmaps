from __future__ import annotations

import csv
from typing import Any

from ..models import EtlConfig, SourceConfig
from ..xlsx import read_xlsx_sheet
from .common import int_text, pct, _artifact_path, _candidate_column, _county_name
from .turnout import _truthy, _normalized_turnout_rows


def _wisconsin_contest_rows(section: dict[str, Any], sources: dict[str, SourceConfig]) -> list[dict[str, Any]]:
    source = sources[section["sourceId"]]
    rows = read_xlsx_sheet(_artifact_path(source), section.get("sheetName", "Sheet2"))
    if len(rows) < section.get("dataStartRow", 11):
        raise ValueError("Wisconsin ward workbook has too few rows")

    header = rows[section.get("candidateHeaderRow", 10) - 1]
    dem_index = _candidate_column(header, section["majorCandidates"]["dem"])
    rep_index = _candidate_column(header, section["majorCandidates"]["rep"])
    total_index = int(section.get("totalColumnIndex", 3))
    ward_index = int(section.get("wardColumnIndex", 2))
    county_index = int(section.get("countyColumnIndex", 1))
    other_indexes = [
        index
        for index in range(rep_index + 1, len(header))
        if index != dem_index and index != rep_index and str(header[index] or "").strip()
    ]

    county = ""
    output: list[dict[str, Any]] = []
    for row in rows[section.get("dataStartRow", 11) - 1 :]:
        if len(row) <= max(total_index, dem_index, rep_index, ward_index):
            continue
        if len(row) > county_index and row[county_index]:
            county = _county_name(row[county_index])
        ward = str(row[ward_index] if len(row) > ward_index else "").strip()
        if not county or not ward or "subtotals" in ward.lower() or ward.lower().startswith("total"):
            continue

        total = int_text(row[total_index])
        dem = int_text(row[dem_index])
        rep = int_text(row[rep_index])
        other = sum(int_text(row[index] if len(row) > index else 0) for index in other_indexes)
        if total == 0:
            continue

        output.append(
            {
                "county": county,
                "localUnit": ward,
                "totalVotes": total,
                "dem": dem,
                "rep": rep,
                "other": other,
                "sourceId": source.id,
            }
        )

    return output


def _wisconsin_ward_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    presidential_source_id = sources[section["sourceId"]].id
    presidential_rows = _wisconsin_contest_rows(section, sources)
    comparison_section = config.raw.get("comparisonContest")
    comparison_by_key: dict[tuple[str, str], dict[str, Any]] = {}
    if comparison_section:
        comparison_rows = _wisconsin_contest_rows(comparison_section, sources)
        comparison_by_key = {(row["county"], row["localUnit"]): row for row in comparison_rows}
        presidential_keys = {(row["county"], row["localUnit"]) for row in presidential_rows}
        comparison_keys = set(comparison_by_key)
        if presidential_keys != comparison_keys:
            raise ValueError(
                "Wisconsin comparison contest rows do not match presidential rows: "
                f"{len(presidential_keys - comparison_keys)} missing comparison rows, "
                f"{len(comparison_keys - presidential_keys)} extra comparison rows"
            )

    counties: dict[str, dict[str, int]] = {}
    review_rows: list[dict[str, Any]] = []
    for row in presidential_rows:
        county = row["county"]
        total = row["totalVotes"]
        harris = row["dem"]
        trump = row["rep"]
        other = row["other"]
        bucket = counties.setdefault(county, {"harris": 0, "other": 0, "total": 0, "trump": 0})
        bucket["harris"] += harris
        bucket["trump"] += trump
        bucket["other"] += other
        bucket["total"] += total

        comparison = comparison_by_key.get((county, row["localUnit"]))
        dem_dropoff = pct(harris - comparison["dem"], total) if comparison else 0
        rep_dropoff = pct(trump - comparison["rep"], total) if comparison else 0
        review_rows.append(
            {
                "county": county,
                "localUnit": row["localUnit"],
                "totalVotes": total,
                "harris": harris,
                "trump": trump,
                "harrisShare": pct(harris, total),
                "trumpShare": pct(trump, total),
                "demDropoff": dem_dropoff,
                "repDropoff": rep_dropoff,
                "coverageMode": "presidentVsSenate" if comparison else "voteShareOnly",
                "sourceId": row["sourceId"],
            }
        )

    result_rows = [
        {
            "jurisdictionName": county_name,
            "jurisdictionCode": county_name.upper().replace(" COUNTY", ""),
            "level": "county",
            "votes": {
                "Trump": values["trump"],
                "Harris": values["harris"],
                "Other": values["other"],
            },
            "totalVotes": values["total"],
            "margin": values["trump"] - values["harris"],
            "marginPct": pct(values["trump"] - values["harris"], values["total"]),
            "sourceId": presidential_source_id,
        }
        for county_name, values in sorted(counties.items())
    ]

    metrics = {
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": sum(row["totalVotes"] for row in result_rows),
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": config.raw.get("reviewCharts", {}).get("warning", ""),
        "nativeComparisonRows": len(comparison_by_key),
        "nativeComparisonContest": comparison_section.get("label") if comparison_section else None,
        "nativeTurnoutRows": 0,
    }
    return result_rows, review_rows, metrics


def _wisconsin_turnout_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    section = config.raw.get("turnout")
    if not section:
        return [], {"nativeTurnoutRows": 0}

    if section.get("format") in {"normalizedTurnoutCsv", "eacTurnoutCsv"}:
        return _normalized_turnout_rows(config, sources)

    source = sources[section["sourceId"]]
    required = {
        "state",
        "county",
        "municipality",
        "ward",
        "source_level",
        "ballots_cast",
        "registered_voters",
        "registration_denominator_timing",
        "denominator_type",
        "coverage_status",
        "warning_required",
        "source_url",
    }

    output: list[dict[str, Any]] = []
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        missing = sorted(required.difference(reader.fieldnames or []))
        if missing:
            raise ValueError(f"Wisconsin turnout CSV missing columns: {', '.join(missing)}")

        for index, row in enumerate(reader, start=2):
            if str(row.get("state", "")).strip().upper() != config.code:
                raise ValueError(f"Wisconsin turnout row {index} has wrong state: {row.get('state')!r}")

            county = _county_name(row.get("county"))
            source_level = str(row.get("source_level") or "local").strip().lower()
            municipality = str(row.get("municipality") or "").strip()
            ward = str(row.get("ward") or "").strip()
            local_unit = " - ".join(part for part in [municipality, ward] if part) or "County total"
            ballots = int_text(row.get("ballots_cast"))
            registered = int_text(row.get("registered_voters"))
            timing = str(row.get("registration_denominator_timing") or "unknown").strip()
            warning_required = _truthy(row.get("warning_required"))

            output.append(
                {
                    "county": county,
                    "localUnit": local_unit,
                    "level": source_level,
                    "ballotsCast": ballots,
                    "registeredVoters": registered,
                    "turnoutPct": pct(ballots, registered) if registered else None,
                    "denominatorType": row.get("denominator_type") or section.get("denominatorType", "registered_voters"),
                    "registrationDenominatorTiming": timing,
                    "warningRequired": warning_required,
                    "sourceId": source.id,
                }
            )

    expected = section.get("expected", {})
    metrics = {
        "nativeTurnoutRows": len(output),
        "nativeTurnoutCoverageStatus": section.get("coverageStatus", "partial"),
        "nativeTurnoutCoveredCounties": len({row["county"] for row in output}),
        "nativeTurnoutMissingCountyCount": section.get("missingCountyCount"),
        "nativeTurnoutWarningRows": sum(1 for row in output if row["warningRequired"]),
        "nativeRegisteredVoters": sum(row["registeredVoters"] for row in output),
        "nativeBallotsCast": sum(row["ballotsCast"] for row in output),
    }
    expected_checks = {
        "rowCount": metrics["nativeTurnoutRows"],
        "warningRows": metrics["nativeTurnoutWarningRows"],
        "partialBallotsCastTotal": metrics["nativeBallotsCast"],
        "partialRegisteredVotersTotal": metrics["nativeRegisteredVoters"],
    }
    mismatches = {
        key: {"actual": actual, "expected": expected[key]}
        for key, actual in expected_checks.items()
        if expected.get(key) is not None and actual != expected[key]
    }
    if mismatches:
        raise ValueError(f"Wisconsin partial turnout validation failed: {mismatches}")

    return output, metrics


def wisconsin_rows(config: EtlConfig, sources: dict[str, SourceConfig]):
    results, review, metrics = _wisconsin_ward_rows(config, sources)
    turnout, turnout_metrics = _wisconsin_turnout_rows(config, sources)
    return results, review, turnout, {**metrics, **turnout_metrics}
