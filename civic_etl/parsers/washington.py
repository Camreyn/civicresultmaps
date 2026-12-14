from __future__ import annotations

import csv
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name, _candidate_bucket
from .turnout import _normalized_turnout_rows


WASHINGTON_COUNTY_CODES = {
    "AD": "Adams County",
    "AS": "Asotin County",
    "BE": "Benton County",
    "CM": "Clallam County",
    "CH": "Chelan County",
    "CR": "Clark County",
    "CU": "Columbia County",
    "CZ": "Cowlitz County",
    "DG": "Douglas County",
    "FE": "Ferry County",
    "FR": "Franklin County",
    "GA": "Garfield County",
    "GY": "Grays Harbor County",
    "GR": "Grant County",
    "IS": "Island County",
    "JE": "Jefferson County",
    "KI": "King County",
    "KP": "Kitsap County",
    "KS": "Kittitas County",
    "KT": "Klickitat County",
    "LE": "Lewis County",
    "LI": "Lincoln County",
    "MA": "Mason County",
    "OK": "Okanogan County",
    "PA": "Pacific County",
    "PI": "Pierce County",
    "PE": "Pend Oreille County",
    "SJ": "San Juan County",
    "SK": "Skagit County",
    "SM": "Skamania County",
    "SN": "Snohomish County",
    "SP": "Spokane County",
    "ST": "Stevens County",
    "TH": "Thurston County",
    "WK": "Wahkiakum County",
    "WL": "Walla Walla County",
    "WM": "Whatcom County",
    "WT": "Whitman County",
    "YA": "Yakima County",
}


def _washington_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    result_section = config.raw["certifiedResults"]
    review_section = config.raw["reviewCharts"]
    comparison_section = config.raw.get("comparisonContest", {})
    result_source = sources[result_section["sourceId"]]
    review_source = sources[review_section["sourceId"]]
    statewide_source_id = result_section.get("statewideSourceId")
    candidate_rules = result_section.get("candidateRules", {})
    dem_needles = candidate_rules.get("harris", ["Kamala"])
    rep_needles = candidate_rules.get("trump", ["Donald"])

    counties: dict[str, dict[str, int]] = {}
    with _artifact_path(result_source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"County", "Race", "Candidate", "Votes"}
        missing = required.difference(reader.fieldnames or [])
        if missing:
            raise ValueError(f"Washington county source missing columns: {', '.join(sorted(missing))}")

        for row in reader:
            if str(row.get("Race") or "").strip() != result_section.get("presidentContest", "United States President/Vice President"):
                continue
            county = _county_name(row.get("County"))
            if not county:
                continue
            votes = int_text(row.get("Votes"))
            bucket = _candidate_bucket(str(row.get("Candidate") or ""), dem_needles, rep_needles)
            values = counties.setdefault(county, {"harris": 0, "other": 0, "total": 0, "trump": 0})
            if bucket == "dem":
                values["harris"] += votes
            elif bucket == "rep":
                values["trump"] += votes
            else:
                values["other"] += votes
            values["total"] += votes

    if statewide_source_id:
        statewide_source = sources[statewide_source_id]
        statewide = {"harris": 0, "other": 0, "total": 0, "trump": 0}
        with _artifact_path(statewide_source).open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            required = {"Race", "Candidate", "Votes"}
            missing = required.difference(reader.fieldnames or [])
            if missing:
                raise ValueError(f"Washington statewide source missing columns: {', '.join(sorted(missing))}")

            for row in reader:
                if str(row.get("Race") or "").strip() != result_section.get("statewidePresidentContest", "President/Vice President"):
                    continue
                votes = int_text(row.get("Votes"))
                bucket = _candidate_bucket(str(row.get("Candidate") or ""), dem_needles, rep_needles)
                if bucket == "dem":
                    statewide["harris"] += votes
                elif bucket == "rep":
                    statewide["trump"] += votes
                else:
                    statewide["other"] += votes
                statewide["total"] += votes

        county_totals = {
            "harris": sum(values["harris"] for values in counties.values()),
            "other": sum(values["other"] for values in counties.values()),
            "total": sum(values["total"] for values in counties.values()),
            "trump": sum(values["trump"] for values in counties.values()),
        }
        if county_totals != statewide:
            raise ValueError(f"Washington county totals do not match statewide export: {county_totals} != {statewide}")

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
            "sourceId": result_source.id,
        }
        for county, values in sorted(counties.items())
        if values["total"]
    ]

    precincts: dict[tuple[str, str, str], dict[str, int]] = {}
    senate_dem_needles = comparison_section.get("democraticCandidateContains", ["Maria Cantwell"])
    senate_rep_needles = comparison_section.get("republicanCandidateContains", ["Raul Garcia"])
    with _artifact_path(review_source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"Race", "CountyCode", "Candidate", "PrecinctName", "PrecinctCode", "Votes"}
        missing = required.difference(reader.fieldnames or [])
        if missing:
            raise ValueError(f"Washington precinct source missing columns: {', '.join(sorted(missing))}")

        contests = {
            review_section.get("presidentContest", "President/Vice President"),
            comparison_section.get("contestName", "U.S. Senator"),
        }
        for row in reader:
            race = str(row.get("Race") or "").strip()
            if race not in contests:
                continue
            precinct_code = str(row.get("PrecinctCode") or "").strip()
            precinct_name = str(row.get("PrecinctName") or "").strip()
            if precinct_code == "-1" or precinct_name.lower() == "total":
                continue
            county_code = str(row.get("CountyCode") or "").strip().upper()
            county = WASHINGTON_COUNTY_CODES.get(county_code)
            if not county:
                raise ValueError(f"unknown Washington county code in precinct source: {county_code!r}")

            key = (county, precinct_code, precinct_name)
            values = precincts.setdefault(
                key,
                {
                    "pres_harris": 0,
                    "pres_other": 0,
                    "pres_total": 0,
                    "pres_trump": 0,
                    "sen_dem": 0,
                    "sen_rep": 0,
                    "sen_total": 0,
                },
            )
            votes = int_text(row.get("Votes"))
            candidate = str(row.get("Candidate") or "")

            if race == review_section.get("presidentContest", "President/Vice President"):
                bucket = _candidate_bucket(candidate, dem_needles, rep_needles)
                if bucket == "dem":
                    values["pres_harris"] += votes
                elif bucket == "rep":
                    values["pres_trump"] += votes
                else:
                    values["pres_other"] += votes
                values["pres_total"] += votes
            else:
                bucket = _candidate_bucket(candidate, senate_dem_needles, senate_rep_needles)
                if bucket == "dem":
                    values["sen_dem"] += votes
                elif bucket == "rep":
                    values["sen_rep"] += votes
                values["sen_total"] += votes

    review_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    for (county, precinct_code, precinct_name), values in sorted(precincts.items()):
        total = values["pres_total"]
        if not total:
            continue
        has_senate = bool(values["sen_total"])
        if has_senate:
            comparison_rows += 1
        review_rows.append(
            {
                "county": county,
                "localUnit": f"{precinct_name} ({precinct_code})",
                "totalVotes": total,
                "harris": values["pres_harris"],
                "trump": values["pres_trump"],
                "harrisShare": pct(values["pres_harris"], total),
                "trumpShare": pct(values["pres_trump"], total),
                "demDropoff": pct(values["pres_harris"] - values["sen_dem"], total) if has_senate else 0,
                "repDropoff": pct(values["pres_trump"] - values["sen_rep"], total) if has_senate else 0,
                "coverageMode": "presidentVsSenate" if has_senate else "voteShareOnly",
                "sourceId": review_source.id,
            }
        )

    certified_total = sum(row["totalVotes"] for row in result_rows)
    review_presidential_total = sum(row["totalVotes"] for row in review_rows)
    turnout_rows: list[dict[str, Any]] = []
    turnout_metrics: dict[str, Any] = {"nativeTurnoutRows": 0}
    if config.raw.get("turnout", {}).get("format") in {"normalizedTurnoutCsv", "eacTurnoutCsv"}:
        turnout_rows, turnout_metrics = _normalized_turnout_rows(config, sources)

    metrics = {
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": certified_total,
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": review_section.get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": comparison_section.get("label"),
        "nativeReviewPresidentialVotes": review_presidential_total,
        "nativeReviewCertifiedVoteGap": certified_total - review_presidential_total,
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
