from __future__ import annotations

import re
from typing import Any

from ..models import EtlConfig, SourceConfig
from ..xlsx import read_xlsx_sheet
from .common import int_text, pct, _artifact_path, _column_index, _row_value, _county_name
from .turnout import _normalized_turnout_rows


KS_HOUSE_WIDE_SHEETS = {
    "JOHNSON": {"county": "Johnson", "localUnitColumn": 1, "firstCandidateColumn": 2},
    "SEDGWICK": {"county": "Sedgwick", "localUnitColumn": 0, "firstCandidateColumn": 1},
    "SHAWNEE": {"county": "Shawnee", "localUnitColumn": 1, "firstCandidateColumn": 2},
    "WYANDOTTE": {"county": "Wyandotte", "localUnitColumn": 0, "firstCandidateColumn": 1},
}

KS_HOUSE_WIDE_CANDIDATE_PARTIES = {
    "dem nancy boyda": "dem",
    "dem sharice davids": "dem",
    "esau freeman": "dem",
    "lib john hauer": "other",
    "lib steve roberts": "other",
    "prasanth reddy": "rep",
    "rep derek schmidt": "rep",
    "rep prasanth reddy": "rep",
    "ron estes": "rep",
    "sharice davids": "dem",
    "steve roberts": "other",
    "write-in": "other",
}


def _ks_party_bucket(value: Any) -> str:
    label = " ".join(str(value or "").strip().lower().split())
    if not label:
        return "other"
    if label in KS_HOUSE_WIDE_CANDIDATE_PARTIES:
        return KS_HOUSE_WIDE_CANDIDATE_PARTIES[label]
    if label.startswith(("dem", "democratic")):
        return "dem"
    if label.startswith(("rep", "republican")):
        return "rep"
    return "other"


def _ks_result_values() -> dict[str, int]:
    return {
        "comparison_dem": 0,
        "comparison_other": 0,
        "comparison_rep": 0,
        "comparison_total": 0,
        "pres_harris": 0,
        "pres_other": 0,
        "pres_total": 0,
        "pres_trump": 0,
    }


def _ks_add_presidential_row(target: dict[str, int], party: Any, votes: int) -> None:
    bucket = _ks_party_bucket(party)
    if bucket == "dem":
        target["pres_harris"] += votes
    elif bucket == "rep":
        target["pres_trump"] += votes
    else:
        target["pres_other"] += votes
    target["pres_total"] += votes


def _ks_add_comparison_row(target: dict[str, int], party: Any, votes: int) -> None:
    bucket = _ks_party_bucket(party)
    if bucket == "dem":
        target["comparison_dem"] += votes
    elif bucket == "rep":
        target["comparison_rep"] += votes
    else:
        target["comparison_other"] += votes
    target["comparison_total"] += votes


def _ks_row_text(row: list[Any], columns: dict[str, int], name: str) -> str:
    return str(_row_value(row, columns, name) or "").strip()


def _ks_int_text(value: Any) -> int:
    try:
        return int_text(value)
    except ValueError:
        return 0


def _kansas_president_rows(
    source: SourceConfig,
    sheet_name: str,
) -> tuple[dict[str, dict[str, int]], dict[tuple[str, str], dict[str, int]]]:
    rows = read_xlsx_sheet(_artifact_path(source), sheet_name)
    if not rows:
        raise ValueError("Kansas presidential workbook is empty")
    columns = _column_index(rows[0])
    required = {"County", "Precinct", "Party", "Votes"}
    missing = sorted(required.difference(columns))
    if missing:
        raise ValueError(f"Kansas presidential workbook missing columns: {', '.join(missing)}")

    counties: dict[str, dict[str, int]] = {}
    precincts: dict[tuple[str, str], dict[str, int]] = {}
    for row in rows[1:]:
        county = _county_name(_ks_row_text(row, columns, "County"))
        local_unit = _ks_row_text(row, columns, "Precinct")
        if not county or not local_unit:
            continue
        votes = int_text(_row_value(row, columns, "Votes"))
        county_values = counties.setdefault(county, _ks_result_values())
        precinct_values = precincts.setdefault((county, local_unit), _ks_result_values())
        party = _row_value(row, columns, "Party")
        _ks_add_presidential_row(county_values, party, votes)
        _ks_add_presidential_row(precinct_values, party, votes)

    return counties, precincts


def _kansas_house_rows(source: SourceConfig, section: dict[str, Any]) -> dict[tuple[str, str], dict[str, int]]:
    precincts: dict[tuple[str, str], dict[str, int]] = {}
    rows = read_xlsx_sheet(_artifact_path(source), section.get("sheetName", "OfficialPrecinctLevelResults"))
    if rows:
        columns = _column_index(rows[0])
        required = {"County", "Precinct", "Party", "Votes"}
        missing = sorted(required.difference(columns))
        if missing:
            raise ValueError(f"Kansas U.S. House workbook missing columns: {', '.join(missing)}")
        for row in rows[1:]:
            county = _county_name(_ks_row_text(row, columns, "County"))
            local_unit = _ks_row_text(row, columns, "Precinct")
            if not county or not local_unit:
                continue
            values = precincts.setdefault((county, local_unit), _ks_result_values())
            _ks_add_comparison_row(
                values,
                _row_value(row, columns, "Party"),
                int_text(_row_value(row, columns, "Votes")),
            )

    for sheet_name in section.get("wideSheets", list(KS_HOUSE_WIDE_SHEETS)):
        sheet_config = KS_HOUSE_WIDE_SHEETS[sheet_name]
        county = _county_name(sheet_config["county"])
        rows = read_xlsx_sheet(_artifact_path(source), sheet_name)
        if len(rows) < 2:
            continue
        candidate_header = rows[1]
        local_unit_column = int(sheet_config["localUnitColumn"])
        first_candidate_column = int(sheet_config["firstCandidateColumn"])
        for row in rows[2:]:
            local_unit = str(row[local_unit_column] if len(row) > local_unit_column else "").strip()
            if not local_unit or re.fullmatch(r"county totals", local_unit, re.IGNORECASE):
                continue
            values = precincts.setdefault((county, local_unit), _ks_result_values())
            for column in range(first_candidate_column, max(len(row), len(candidate_header))):
                candidate = candidate_header[column] if len(candidate_header) > column else ""
                if not str(candidate or "").strip():
                    continue
                votes = _ks_int_text(row[column] if len(row) > column else 0)
                _ks_add_comparison_row(values, candidate, votes)

    return precincts


def _kansas_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    certified_section = config.raw["certifiedResults"]
    review_section = config.raw.get("reviewCharts", {})
    president_source = sources[certified_section["sourceId"]]
    house_source = sources[review_section["sourceId"]]
    counties, precincts = _kansas_president_rows(
        president_source,
        certified_section.get("sheetName", "2024 Presidential Results"),
    )
    house_precincts = _kansas_house_rows(house_source, review_section)

    result_rows = [
        {
            "jurisdictionName": county,
            "jurisdictionCode": county.upper().replace(" COUNTY", ""),
            "level": "county",
            "votes": {
                "Trump": values["pres_trump"],
                "Harris": values["pres_harris"],
                "Other": values["pres_other"],
            },
            "totalVotes": values["pres_total"],
            "margin": values["pres_trump"] - values["pres_harris"],
            "marginPct": pct(values["pres_trump"] - values["pres_harris"], values["pres_total"]),
            "sourceId": president_source.id,
        }
        for county, values in sorted(counties.items())
        if values["pres_total"]
    ]

    comparison_rows = 0
    review_rows: list[dict[str, Any]] = []
    for (county, local_unit), values in sorted(precincts.items()):
        total = values["pres_total"]
        if not total:
            continue
        comparison = house_precincts.get((county, local_unit))
        has_comparison = bool(comparison and comparison["comparison_total"])
        if has_comparison:
            comparison_rows += 1
        review_rows.append(
            {
                "county": county,
                "localUnit": local_unit,
                "totalVotes": total,
                "harris": values["pres_harris"],
                "trump": values["pres_trump"],
                "harrisShare": pct(values["pres_harris"], total),
                "trumpShare": pct(values["pres_trump"], total),
                "demDropoff": pct(values["pres_harris"] - comparison["comparison_dem"], total)
                if has_comparison and comparison
                else 0,
                "repDropoff": pct(values["pres_trump"] - comparison["comparison_rep"], total)
                if has_comparison and comparison
                else 0,
                "coverageMode": review_section.get("coverageMode", "presidentVsUSHouse")
                if has_comparison
                else "voteShareOnly",
                "comparisonContest": review_section.get(
                    "comparisonContest",
                    "United States House of Representatives",
                ),
                "comparisonDemVotes": comparison["comparison_dem"] if comparison else 0,
                "comparisonRepVotes": comparison["comparison_rep"] if comparison else 0,
                "comparisonOtherVotes": comparison["comparison_other"] if comparison else 0,
                "sourceId": house_source.id if has_comparison else president_source.id,
            }
        )

    turnout_rows: list[dict[str, Any]] = []
    turnout_metrics: dict[str, Any] = {"nativeTurnoutRows": 0}
    if config.raw.get("turnout", {}).get("format") in {"normalizedTurnoutCsv", "eacTurnoutCsv"}:
        turnout_rows, turnout_metrics = _normalized_turnout_rows(config, sources)

    result_total = sum(row["totalVotes"] for row in result_rows)
    trump = sum(row["votes"]["Trump"] for row in result_rows)
    harris = sum(row["votes"]["Harris"] for row in result_rows)
    other = sum(row["votes"]["Other"] for row in result_rows)
    metrics = {
        "nativeComparisonContest": review_section.get(
            "comparisonContest",
            "United States House of Representatives",
        ),
        "nativeComparisonRows": comparison_rows,
        "nativeHarrisVotes": harris,
        "nativeKansasHousePrecinctRows": len(house_precincts),
        "nativeOtherVotes": other,
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": result_total,
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": review_section.get("warning", ""),
        "nativeTrumpVotes": trump,
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
