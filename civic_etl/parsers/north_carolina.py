from __future__ import annotations

import csv
import zipfile
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _north_carolina_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    president_contest = section.get("presidentContest", "US PRESIDENT")
    comparison_section = config.raw.get("comparisonContest", {})
    comparison_contest = comparison_section.get("contestName", "NC GOVERNOR")
    review_section = config.raw.get("reviewCharts", {})
    real_precinct_filter = review_section.get("realPrecinctFilter", {})
    real_precinct_column = real_precinct_filter.get("column", "Real Precinct")
    real_precinct_value = str(real_precinct_filter.get("includeValue", "Y")).strip().upper()

    precincts: dict[tuple[str, str], dict[str, int]] = {}
    counties: dict[str, dict[str, int]] = {}
    comparison_rows = 0
    review_excluded_reporting_units: set[tuple[str, str]] = set()
    review_excluded_presidential_votes = 0
    with zipfile.ZipFile(_artifact_path(source)) as archive:
        names = archive.namelist()
        if not names:
            raise ValueError("North Carolina precinct results ZIP is empty")
        with archive.open(names[0]) as raw:
            text = (line.decode("utf-8-sig", errors="replace") for line in raw)
            reader = csv.DictReader(text, delimiter="\t")
            required = {"County", "Precinct", "Contest Name", "Choice Party", "Total Votes"}
            if real_precinct_filter:
                required.add(real_precinct_column)
            missing = required.difference(reader.fieldnames or [])
            if missing:
                raise ValueError(f"North Carolina precinct source missing columns: {', '.join(sorted(missing))}")

            for row in reader:
                contest = str(row.get("Contest Name") or "").strip()
                if contest not in {president_contest, comparison_contest}:
                    continue

                county = _county_name(row.get("County"))
                precinct = str(row.get("Precinct") or "").strip()
                party = str(row.get("Choice Party") or "").strip().upper()
                votes = int_text(row.get("Total Votes"))
                if not county or not precinct:
                    continue

                if contest == president_contest:
                    county_bucket = counties.setdefault(county, {"harris": 0, "other": 0, "total": 0, "trump": 0})
                    if party == "DEM":
                        county_bucket["harris"] += votes
                    elif party == "REP":
                        county_bucket["trump"] += votes
                    else:
                        county_bucket["other"] += votes
                    county_bucket["total"] += votes

                is_review_unit = True
                if real_precinct_filter:
                    is_review_unit = str(row.get(real_precinct_column) or "").strip().upper() == real_precinct_value
                if not is_review_unit:
                    if contest == president_contest:
                        review_excluded_reporting_units.add((county, precinct))
                        review_excluded_presidential_votes += votes
                    continue

                key = (county, precinct)
                bucket = precincts.setdefault(
                    key,
                    {
                        "gov_dem": 0,
                        "gov_rep": 0,
                        "gov_total": 0,
                        "pres_dem": 0,
                        "pres_other": 0,
                        "pres_rep": 0,
                        "pres_total": 0,
                    },
                )

                if contest == president_contest:
                    if party == "DEM":
                        bucket["pres_dem"] += votes
                    elif party == "REP":
                        bucket["pres_rep"] += votes
                    else:
                        bucket["pres_other"] += votes
                    bucket["pres_total"] += votes
                elif party == "DEM":
                    bucket["gov_dem"] += votes
                    bucket["gov_total"] += votes
                elif party == "REP":
                    bucket["gov_rep"] += votes
                    bucket["gov_total"] += votes
                else:
                    bucket["gov_total"] += votes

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
            "sourceId": source.id,
        }
        for county_name, values in sorted(counties.items())
        if values["total"]
    ]

    review_rows: list[dict[str, Any]] = []
    for (county, precinct), values in sorted(precincts.items()):
        total = values["pres_total"]
        if not total:
            continue
        has_comparison = bool(values["gov_total"])
        if has_comparison:
            comparison_rows += 1
        review_rows.append(
            {
                "county": county,
                "localUnit": precinct,
                "totalVotes": total,
                "harris": values["pres_dem"],
                "trump": values["pres_rep"],
                "harrisShare": pct(values["pres_dem"], total),
                "trumpShare": pct(values["pres_rep"], total),
                "demDropoff": pct(values["pres_dem"] - values["gov_dem"], total) if has_comparison else 0,
                "repDropoff": pct(values["pres_rep"] - values["gov_rep"], total) if has_comparison else 0,
                "coverageMode": "presidentVsGovernor" if has_comparison else "voteShareOnly",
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
        "nativeReviewWarning": review_section.get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": comparison_section.get("label"),
        "nativeReviewReportingUnitFilter": f"{real_precinct_column}={real_precinct_value}" if real_precinct_filter else "",
        "nativeReviewExcludedReportingUnits": len(review_excluded_reporting_units),
        "nativeReviewExcludedPresidentialVotes": review_excluded_presidential_votes,
        "nativeReviewPresidentialVotes": sum(row["totalVotes"] for row in review_rows),
        "nativeReviewCertifiedVoteGap": sum(row["totalVotes"] for row in result_rows) - sum(row["totalVotes"] for row in review_rows),
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
