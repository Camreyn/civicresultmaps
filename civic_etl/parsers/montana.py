from __future__ import annotations

from typing import Any

from ..models import EtlConfig, SourceConfig
from ..xlsx import read_xlsx_sheet
from .common import int_text, pct, _artifact_path, _column_index, _row_value, _county_name
from .turnout import _normalized_turnout_rows


def _montana_precinct_xlsx_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    rows = read_xlsx_sheet(_artifact_path(source), section.get("sheetName", "Sheet1"))
    if len(rows) < 2:
        raise ValueError("Montana precinct workbook has too few rows")

    columns = _column_index(rows[0])
    required = ["County ID", "CountyName", "PrecinctName", "Race Name", "Last Name", "Party", "Votes"]
    missing = [name for name in required if name not in columns]
    if missing:
        raise ValueError(f"Montana precinct source missing columns: {', '.join(missing)}")

    president_contest = section.get("presidentContest", "PRESIDENT & VICE PRESIDENT")
    comparison_section = config.raw.get("reviewCharts", {})
    senate_contest = comparison_section.get("comparisonContest", "UNITED STATES SENATOR")
    certified_totals = section.get("statewideTotals", {})

    counties: dict[str, dict[str, int]] = {}
    precincts: dict[tuple[str, str, str], dict[str, int]] = {}

    for row in rows[1:]:
        race = str(_row_value(row, columns, "Race Name") or "").strip()
        if race not in {president_contest, senate_contest}:
            continue

        county = _county_name(_row_value(row, columns, "CountyName"))
        if not county:
            continue
        county_id = str(_row_value(row, columns, "County ID") or "").strip()
        precinct_name = str(_row_value(row, columns, "PrecinctName") or "").strip()
        if not precinct_name:
            continue

        key = (county, county_id, precinct_name)
        values = precincts.setdefault(
            key,
            {
                "pres_harris": 0,
                "pres_other": 0,
                "pres_total": 0,
                "pres_trump": 0,
                "sen_dem": 0,
                "sen_other": 0,
                "sen_rep": 0,
                "sen_total": 0,
            },
        )
        votes = int_text(_row_value(row, columns, "Votes"))
        party = str(_row_value(row, columns, "Party") or "").strip().upper()
        last = str(_row_value(row, columns, "Last Name") or "").strip().upper()

        if race == president_contest:
            bucket = counties.setdefault(county, {"harris": 0, "other": 0, "total": 0, "trump": 0})
            if party == "DEM" or last == "HARRIS":
                bucket["harris"] += votes
                values["pres_harris"] += votes
            elif party == "REP" or last == "TRUMP":
                bucket["trump"] += votes
                values["pres_trump"] += votes
            else:
                bucket["other"] += votes
                values["pres_other"] += votes
            bucket["total"] += votes
            values["pres_total"] += votes
        else:
            if party == "DEM" or last == "TESTER":
                values["sen_dem"] += votes
            elif party == "REP" or last == "SHEEHY":
                values["sen_rep"] += votes
            else:
                values["sen_other"] += votes
            values["sen_total"] += votes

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
    for (county, county_id, precinct_name), values in sorted(precincts.items()):
        total = values["pres_total"]
        if not total:
            continue
        has_senate = bool(values["sen_total"])
        if has_senate:
            comparison_rows += 1
        review_rows.append(
            {
                "county": county,
                "localUnit": f"{precinct_name} ({county_id})" if county_id else precinct_name,
                "totalVotes": total,
                "harris": values["pres_harris"],
                "trump": values["pres_trump"],
                "harrisShare": pct(values["pres_harris"], total),
                "trumpShare": pct(values["pres_trump"], total),
                "demDropoff": pct(values["pres_harris"] - values["sen_dem"], total) if has_senate else 0,
                "repDropoff": pct(values["pres_trump"] - values["sen_rep"], total) if has_senate else 0,
                "coverageMode": "presidentVsSenate" if has_senate else "voteShareOnly",
                "comparisonContest": senate_contest,
                "comparisonDemVotes": values["sen_dem"],
                "comparisonRepVotes": values["sen_rep"],
                "comparisonOtherVotes": values["sen_other"],
                "sourceId": source.id,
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
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": result_total,
        "nativeTrumpVotes": trump,
        "nativeHarrisVotes": harris,
        "nativeOtherVotes": other,
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": config.raw.get("reviewCharts", {}).get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": senate_contest,
        "nativeStatewideCertifiedVotes": int_text(certified_totals.get("total")),
        "nativeStatewideCertifiedVoteGap": result_total - int_text(certified_totals.get("total")) if certified_totals.get("total") is not None else 0,
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
