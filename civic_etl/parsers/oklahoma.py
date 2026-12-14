from __future__ import annotations

import csv
import zipfile
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _oklahoma_zip_csv_rows(source: SourceConfig) -> list[dict[str, Any]]:
    archive_path = _artifact_path(source)
    with zipfile.ZipFile(archive_path) as archive:
        csv_names = [name for name in archive.namelist() if name.lower().endswith(".csv")]
        if len(csv_names) != 1:
            raise ValueError(f"expected one Oklahoma CSV in {archive_path}, found {len(csv_names)}")
        with archive.open(csv_names[0]) as handle:
            text = handle.read().decode("utf-8-sig")
    return list(csv.DictReader(text.splitlines()))


def _oklahoma_csv_rows(source: SourceConfig) -> list[dict[str, Any]]:
    with _artifact_path(source).open(newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def _oklahoma_party_bucket(row: dict[str, Any]) -> str:
    party = str(row.get("cand_party") or "").strip().upper()
    candidate = str(row.get("cand_name") or "").strip().upper()
    if party == "DEM" or "HARRIS" in candidate:
        return "dem"
    if party == "REP" or "TRUMP" in candidate:
        return "rep"
    return "other"


def _oklahoma_empty_values() -> dict[str, int]:
    return {
        "comparison_dem": 0,
        "comparison_dem_present": 0,
        "comparison_other": 0,
        "comparison_rep": 0,
        "comparison_rep_present": 0,
        "comparison_total": 0,
        "pres_harris": 0,
        "pres_other": 0,
        "pres_total": 0,
        "pres_trump": 0,
    }


def _oklahoma_add_presidential_row(values: dict[str, int], row: dict[str, Any]) -> None:
    votes = int_text(row.get("cand_tot_votes"))
    bucket = _oklahoma_party_bucket(row)
    if bucket == "dem":
        values["pres_harris"] += votes
    elif bucket == "rep":
        values["pres_trump"] += votes
    else:
        values["pres_other"] += votes
    values["pres_total"] += votes


def _oklahoma_add_comparison_row(values: dict[str, int], row: dict[str, Any]) -> None:
    votes = int_text(row.get("cand_tot_votes"))
    bucket = _oklahoma_party_bucket(row)
    if bucket == "dem":
        values["comparison_dem"] += votes
        values["comparison_dem_present"] = 1
    elif bucket == "rep":
        values["comparison_rep"] += votes
        values["comparison_rep_present"] = 1
    else:
        values["comparison_other"] += votes
    values["comparison_total"] += votes


def _oklahoma_county_name(value: Any) -> str:
    return _county_name(str(value or "").strip())


def _oklahoma_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    certified_section = config.raw["certifiedResults"]
    review_section = config.raw.get("reviewCharts", {})
    president_race_id = str(certified_section.get("presidentRaceId", "10001"))
    county_codes = {str(code): _county_name(name) for code, name in certified_section.get("countyCodes", {}).items()}
    county_source = sources[certified_section["sourceId"]]
    precinct_source = sources[review_section["sourceId"]]
    race_source = sources[certified_section.get("raceLevelSourceId", certified_section["sourceId"])]

    county_values: dict[str, dict[str, int]] = {}
    for row in _oklahoma_zip_csv_rows(county_source):
        if str(row.get("race_number") or "") != president_race_id:
            continue
        county = _oklahoma_county_name(row.get("county"))
        if not county:
            continue
        values = county_values.setdefault(county, _oklahoma_empty_values())
        _oklahoma_add_presidential_row(values, row)

    race_level_values = _oklahoma_empty_values()
    for row in _oklahoma_csv_rows(race_source):
        if str(row.get("race_number") or "") == president_race_id:
            _oklahoma_add_presidential_row(race_level_values, row)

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
            "sourceId": county_source.id,
        }
        for county, values in sorted(county_values.items())
        if values["pres_total"]
    ]

    precincts: dict[tuple[str, str], dict[str, int]] = {}
    comparisons: dict[tuple[str, str], dict[str, int]] = {}
    comparison_contests: dict[tuple[str, str], set[str]] = {}
    comparison_needle = str(review_section.get("comparisonRaceContains", "UNITED STATES REPRESENTATIVE")).upper()
    unknown_county_codes: set[str] = set()

    for row in _oklahoma_zip_csv_rows(precinct_source):
        precinct = str(row.get("precinct") or "").strip()
        if len(precinct) < 2:
            continue
        county = county_codes.get(precinct[:2])
        if not county:
            unknown_county_codes.add(precinct[:2])
            continue
        key = (county, precinct)
        race_number = str(row.get("race_number") or "")
        race_description = str(row.get("race_description") or "")
        if race_number == president_race_id:
            values = precincts.setdefault(key, _oklahoma_empty_values())
            _oklahoma_add_presidential_row(values, row)
        elif comparison_needle in race_description.upper():
            values = comparisons.setdefault(key, _oklahoma_empty_values())
            _oklahoma_add_comparison_row(values, row)
            comparison_contests.setdefault(key, set()).add(race_description)

    review_rows: list[dict[str, Any]] = []
    comparable_rows = 0
    house_rows = 0
    zero_total_presidential_precincts = 0
    for (county, precinct), values in sorted(precincts.items()):
        total = values["pres_total"]
        if total <= 0:
            zero_total_presidential_precincts += 1
            continue
        comparison = comparisons.get((county, precinct))
        has_house = bool(comparison and comparison["comparison_total"])
        has_comparable_house = bool(
            has_house
            and comparison
            and comparison["comparison_dem_present"]
            and comparison["comparison_rep_present"]
        )
        if has_house:
            house_rows += 1
        if has_comparable_house:
            comparable_rows += 1
        contests = sorted(comparison_contests.get((county, precinct), []))
        review_rows.append(
            {
                "county": county,
                "localUnit": precinct,
                "totalVotes": total,
                "harris": values["pres_harris"],
                "trump": values["pres_trump"],
                "harrisShare": pct(values["pres_harris"], total),
                "trumpShare": pct(values["pres_trump"], total),
                "demDropoff": pct(values["pres_harris"] - comparison["comparison_dem"], total)
                if has_comparable_house and comparison
                else 0,
                "repDropoff": pct(values["pres_trump"] - comparison["comparison_rep"], total)
                if has_comparable_house and comparison
                else 0,
                "coverageMode": review_section.get("coverageMode", "presidentVsUSHouse")
                if has_comparable_house
                else "voteShareOnly",
                "comparisonContest": contests[0] if len(contests) == 1 else review_section.get("comparisonContest", "United States Representative"),
                "comparisonDemVotes": comparison["comparison_dem"] if comparison else 0,
                "comparisonDemCandidatePresent": bool(comparison and comparison["comparison_dem_present"]),
                "comparisonRepVotes": comparison["comparison_rep"] if comparison else 0,
                "comparisonRepCandidatePresent": bool(comparison and comparison["comparison_rep_present"]),
                "comparisonOtherVotes": comparison["comparison_other"] if comparison else 0,
                "sourceId": precinct_source.id,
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
        "nativeComparisonContest": review_section.get("comparisonContest", "United States Representative"),
        "nativeComparisonRows": comparable_rows,
        "nativeHarrisVotes": harris,
        "nativeOklahomaHousePrecinctRows": house_rows,
        "nativeOklahomaRaceLevelHarrisVotes": race_level_values["pres_harris"],
        "nativeOklahomaRaceLevelOtherVotes": race_level_values["pres_other"],
        "nativeOklahomaRaceLevelTotalVotes": race_level_values["pres_total"],
        "nativeOklahomaRaceLevelTrumpVotes": race_level_values["pres_trump"],
        "nativeOklahomaUnknownCountyCodes": sorted(unknown_county_codes),
        "nativeOklahomaVoteShareOnlyRows": len(review_rows) - comparable_rows,
        "nativeOklahomaZeroTotalPresidentialPrecincts": zero_total_presidential_precincts,
        "nativeOtherVotes": other,
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": result_total,
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": review_section.get("warning", ""),
        "nativeTrumpVotes": trump,
        **turnout_metrics,
    }
    if race_level_values["pres_total"] != result_total:
        raise ValueError(
            f"Oklahoma race-level presidential total {race_level_values['pres_total']} does not match county total {result_total}"
        )
    return result_rows, review_rows, turnout_rows, metrics
