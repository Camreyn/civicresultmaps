from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
import zipfile
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _clarity_county_json_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    source_path = _artifact_path(source)
    base_dir = source_path.parent

    details = json.loads(source_path.read_text(encoding="utf-8-sig"))
    summary = json.loads((base_dir / section.get("summaryFile", "sum.json")).read_text(encoding="utf-8-sig"))
    summary_by_key = {str(item.get("K")): item for item in summary.get("Contests", [])}
    detail_by_key = {str(item.get("K")): item for item in details.get("Contests", [])}

    president_key = str(section.get("presidentContestKey", "1000"))
    president_summary = summary_by_key.get(president_key)
    president_detail = detail_by_key.get(president_key)
    if not president_summary or not president_detail:
        raise ValueError(f"Iowa Clarity JSON missing president contest {president_key}")

    def party_index(contest: dict[str, Any], party: str) -> int:
        parties = [str(value).strip().upper() for value in contest.get("P", [])]
        try:
            return parties.index(party)
        except ValueError as exc:
            raise ValueError(f"Iowa contest {contest.get('K')} missing {party} candidate") from exc

    pres_dem_index = party_index(president_summary, "DEM")
    pres_rep_index = party_index(president_summary, "REP")
    result_rows: list[dict[str, Any]] = []
    for county_raw, votes in zip(president_detail.get("P", []), president_detail.get("V", [])):
        county = _county_name(county_raw)
        if not county:
            continue
        harris = int_text(votes[pres_dem_index] if len(votes) > pres_dem_index else 0)
        trump = int_text(votes[pres_rep_index] if len(votes) > pres_rep_index else 0)
        other = sum(int_text(value) for index, value in enumerate(votes) if index not in {pres_dem_index, pres_rep_index})
        total = harris + trump + other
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

    comparison_pattern = re.compile(section.get("comparisonContestRegex", r"United States Representative District"), re.IGNORECASE)
    comparison_by_county: dict[str, dict[str, int]] = {}
    for contest_key, contest_summary in summary_by_key.items():
        contest_name = str(contest_summary.get("C") or "")
        if not comparison_pattern.search(contest_name):
            continue
        contest_detail = detail_by_key.get(contest_key)
        if not contest_detail:
            continue
        dem_index = party_index(contest_summary, "DEM")
        rep_index = party_index(contest_summary, "REP")
        for county_raw, votes in zip(contest_detail.get("P", []), contest_detail.get("V", [])):
            county = _county_name(county_raw)
            if not county:
                continue
            bucket = comparison_by_county.setdefault(county, {"dem": 0, "rep": 0, "total": 0})
            dem = int_text(votes[dem_index] if len(votes) > dem_index else 0)
            rep = int_text(votes[rep_index] if len(votes) > rep_index else 0)
            bucket["dem"] += dem
            bucket["rep"] += rep
            bucket["total"] += sum(int_text(value) for value in votes)

    review_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    for row in sorted(result_rows, key=lambda item: item["jurisdictionName"]):
        county = row["jurisdictionName"]
        total = row["totalVotes"]
        comparison = comparison_by_county.get(county, {"dem": 0, "rep": 0, "total": 0})
        has_comparison = bool(comparison["total"])
        if has_comparison:
            comparison_rows += 1
        review_rows.append(
            {
                "county": county,
                "localUnit": "County total",
                "totalVotes": total,
                "harris": row["votes"]["Harris"],
                "trump": row["votes"]["Trump"],
                "harrisShare": pct(row["votes"]["Harris"], total),
                "trumpShare": pct(row["votes"]["Trump"], total),
                "demDropoff": pct(row["votes"]["Harris"] - comparison["dem"], total) if has_comparison else 0,
                "repDropoff": pct(row["votes"]["Trump"] - comparison["rep"], total) if has_comparison else 0,
                "coverageMode": section.get("comparisonCoverageMode", "presidentVsUSHouse") if has_comparison else "voteShareOnly",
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
        "nativeReviewWarning": config.raw.get("reviewCharts", {}).get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": section.get("comparisonContestLabel", "United States Representative"),
        **turnout_metrics,
    }
    return sorted(result_rows, key=lambda item: item["jurisdictionName"]), review_rows, turnout_rows, metrics


def _wv_choice_precinct_votes(contest: ET.Element | None, party: str | None = None) -> dict[str, int]:
    votes_by_precinct: dict[str, int] = {}
    if contest is None:
        return votes_by_precinct
    for choice in contest.findall("Choice"):
        choice_party = str(choice.attrib.get("party") or "").strip().upper()
        if party is not None and choice_party != party:
            continue
        for vote_type in choice.findall("VoteType"):
            for precinct in vote_type.findall("Precinct"):
                name = str(precinct.attrib.get("name") or "").strip()
                if not name:
                    continue
                votes_by_precinct[name] = votes_by_precinct.get(name, 0) + int_text(precinct.attrib.get("votes"))
    return votes_by_precinct


def _wv_clarity_county_detailxml_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    source_dir = _artifact_path(source)
    if not source_dir.is_dir():
        raise ValueError(f"West Virginia county detail XML source must be a directory: {source_dir}")

    president_pattern = re.compile(section.get("presidentContestRegex", r"^U\.S\. PRESIDENT$"), re.IGNORECASE)
    comparison_pattern = re.compile(section.get("comparisonContestRegex", r"^U\.S\. SENATOR$"), re.IGNORECASE)
    result_rows: list[dict[str, Any]] = []
    review_rows: list[dict[str, Any]] = []
    turnout_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    missing_comparison_counties: list[str] = []

    for zip_path in sorted(source_dir.glob("*/detailxml.zip")):
        with zipfile.ZipFile(zip_path) as archive:
            with archive.open("detail.xml") as detail_file:
                root = ET.parse(detail_file).getroot()

        region = root.findtext("Region") or zip_path.parent.name
        county = _county_name(region)
        contests = root.findall("Contest")
        president = next((contest for contest in contests if president_pattern.search(contest.attrib.get("text", ""))), None)
        comparison = next((contest for contest in contests if comparison_pattern.search(contest.attrib.get("text", ""))), None)
        if president is None:
            raise ValueError(f"West Virginia county report missing U.S. President contest: {zip_path}")

        pres_dem = _wv_choice_precinct_votes(president, "DEM")
        pres_rep = _wv_choice_precinct_votes(president, "REP")
        pres_all = _wv_choice_precinct_votes(president)
        comp_dem = _wv_choice_precinct_votes(comparison, "DEM")
        comp_rep = _wv_choice_precinct_votes(comparison, "REP")
        comp_all = _wv_choice_precinct_votes(comparison)

        precinct_names = sorted(pres_all)
        harris = sum(pres_dem.values())
        trump = sum(pres_rep.values())
        total = sum(pres_all.values())
        other = total - harris - trump
        if total:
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

        if comparison is None:
            missing_comparison_counties.append(county)

        voter_turnout = root.find("VoterTurnout")
        if voter_turnout is not None:
            for precinct in voter_turnout.findall("./Precincts/Precinct"):
                local_unit = str(precinct.attrib.get("name") or "").strip()
                if not local_unit:
                    continue
                turnout_rows.append(
                    {
                        "county": county,
                        "localUnit": local_unit,
                        "level": "precinct",
                        "ballotsCast": int_text(precinct.attrib.get("ballotsCast")),
                        "registeredVoters": int_text(precinct.attrib.get("totalVoters")),
                        "turnoutPct": float(precinct.attrib.get("voterTurnout") or 0),
                        "denominatorType": "registeredVoters",
                        "registrationDenominatorTiming": "officialCountyReport",
                        "warningRequired": False,
                        "sourceId": source.id,
                    }
                )

        for precinct in precinct_names:
            row_total = pres_all.get(precinct, 0)
            if not row_total:
                continue
            comparison_total = comp_all.get(precinct, 0)
            has_comparison = comparison_total > 0
            if has_comparison:
                comparison_rows += 1
            review_rows.append(
                {
                    "county": county,
                    "localUnit": precinct,
                    "totalVotes": row_total,
                    "harris": pres_dem.get(precinct, 0),
                    "trump": pres_rep.get(precinct, 0),
                    "harrisShare": pct(pres_dem.get(precinct, 0), row_total),
                    "trumpShare": pct(pres_rep.get(precinct, 0), row_total),
                    "demDropoff": pct(pres_dem.get(precinct, 0) - comp_dem.get(precinct, 0), row_total) if has_comparison else 0,
                    "repDropoff": pct(pres_rep.get(precinct, 0) - comp_rep.get(precinct, 0), row_total) if has_comparison else 0,
                    "coverageMode": section.get("comparisonCoverageMode", "presidentVsSenate") if has_comparison else "voteShareOnly",
                    "sourceId": source.id,
                }
            )

    metrics = {
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": sum(row["totalVotes"] for row in result_rows),
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": config.raw.get("reviewCharts", {}).get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": section.get("comparisonContestLabel", "United States Senator"),
        "nativeTurnoutRows": len(turnout_rows),
        "nativeTurnoutBallotsCast": sum(row["ballotsCast"] for row in turnout_rows),
        "nativeTurnoutRegisteredVoters": sum(row["registeredVoters"] for row in turnout_rows),
        "nativeMissingComparisonCounties": missing_comparison_counties,
    }
    return sorted(result_rows, key=lambda item: item["jurisdictionName"]), sorted(review_rows, key=lambda item: (item["county"], item["localUnit"])), sorted(turnout_rows, key=lambda item: (item["county"], item["localUnit"])), metrics
