from __future__ import annotations

import csv
import json
import re
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path


def _connecticut_ems_vote_totals(rows: list[dict[str, Any]], candidate_ids: list[str]) -> int:
    selected = {str(candidate_id) for candidate_id in candidate_ids}
    total = 0
    for row in rows:
        for candidate_id, payload in row.items():
            if str(candidate_id) in selected:
                total += int_text(payload.get("V"))
    return total


def _connecticut_ems_contest_total(rows: list[dict[str, Any]]) -> int:
    return sum(int_text(payload.get("V")) for row in rows for payload in row.values())


_CONNECTICUT_SOV_TICKET_COLUMNS = [
    "harris_and_walz",
    "trump_and_vance",
    "stein_and_ware",
    "oliver_and_ter_maat",
    "kennedy_jr_and_shanahan",
    "ayyadurai_and_ellis",
    "de_la_cruz_and_garcia",
    "fox_and_mcvay",
    "mcneil_and_mcneil",
    "potus_and_kennedy",
    "sonski_and_onak",
    "west_and_abdullah",
]


def _connecticut_sov_town_rows(
    section: dict[str, Any],
    sources: dict[str, SourceConfig],
    town_ids: dict[str, str],
    crosswalk_rows: dict[str, dict[str, str]],
) -> tuple[dict[str, dict[str, Any]], str]:
    source_id = str(section.get("statementOfVoteTownSourceId") or "")
    if not source_id:
        return {}, ""
    if source_id not in sources:
        raise ValueError(f"Connecticut SOV town source is not registered: {source_id}")
    source = sources[source_id]
    required = {
        "town_id",
        "town_name",
        "planning_region_geoid",
        "planning_region_name",
        "jurisdiction_tag",
        *_CONNECTICUT_SOV_TICKET_COLUMNS,
        "other_votes",
        "total_votes",
        "source_id",
    }
    output: dict[str, dict[str, Any]] = {}
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Connecticut SOV town CSV missing columns: {', '.join(missing)}")
        for index, row in enumerate(reader, start=2):
            town_id = str(row.get("town_id") or "").strip()
            if not town_id or town_id in output:
                raise ValueError(f"Connecticut SOV town CSV row {index} has a missing or duplicate town ID")
            if town_id not in town_ids or str(row.get("town_name") or "").strip() != town_ids[town_id]:
                raise ValueError(f"Connecticut SOV town CSV row {index} does not match EMS town metadata")
            crosswalk = crosswalk_rows[town_id]
            expected_metadata = {
                "planning_region_geoid": crosswalk["planning_region_geoid"],
                "planning_region_name": crosswalk["planning_region_name"],
                "jurisdiction_tag": crosswalk["jurisdiction_tag"],
                "source_id": source.id,
            }
            for field, expected in expected_metadata.items():
                if str(row.get(field) or "").strip() != expected:
                    raise ValueError(f"Connecticut SOV town CSV row {index} has invalid {field}")
            values: dict[str, int] = {}
            for field in [*_CONNECTICUT_SOV_TICKET_COLUMNS, "other_votes", "total_votes"]:
                raw = str(row.get(field) or "").strip()
                if not re.fullmatch(r"\d+", raw):
                    raise ValueError(f"Connecticut SOV town CSV row {index} has invalid {field}")
                values[field] = int(raw)
            calculated_other = sum(
                values[field]
                for field in _CONNECTICUT_SOV_TICKET_COLUMNS
                if field not in {"harris_and_walz", "trump_and_vance"}
            )
            calculated_total = values["harris_and_walz"] + values["trump_and_vance"] + calculated_other
            if values["other_votes"] != calculated_other or values["total_votes"] != calculated_total:
                raise ValueError(f"Connecticut SOV town CSV row {index} does not reconcile")
            output[town_id] = values
    if set(output) != set(town_ids):
        raise ValueError(
            f"Connecticut SOV town CSV expected {len(town_ids)} exact town IDs, got {len(output)}"
        )
    return output, source.id


def _connecticut_ems_town_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    review_section = config.raw.get("reviewCharts", {})
    turnout_section = config.raw.get("turnout", {})
    source = sources[section["sourceId"]]
    source_dir = _artifact_path(source)
    if not source_dir.is_dir():
        raise ValueError(f"Connecticut EMS source must be a directory: {source.local_file}")

    lookup = json.loads((source_dir / "Lookupdata.json").read_text(encoding="utf-8-sig"))
    town_votes = json.loads((source_dir / "townVotes_Electiondata.json").read_text(encoding="utf-8-sig"))
    turnout = json.loads((source_dir / "voterTurnout_Electiondata.json").read_text(encoding="utf-8-sig"))

    town_ids = {str(town_id): str(name).strip() for town_id, name in lookup.get("townIds", {}).items()}
    crosswalk_source_id = str(section.get("planningRegionCrosswalkSourceId") or "")
    if not crosswalk_source_id or crosswalk_source_id not in sources:
        raise ValueError("Connecticut EMS config is missing planningRegionCrosswalkSourceId")
    crosswalk_source = sources[crosswalk_source_id]
    crosswalk_rows: dict[str, dict[str, str]] = {}
    with _artifact_path(crosswalk_source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {
            "ems_town_id",
            "ems_town_name",
            "planning_region_geoid",
            "planning_region_name",
            "jurisdiction_tag",
        }
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Connecticut planning-region crosswalk missing columns: {', '.join(missing)}")
        for index, row in enumerate(reader, start=2):
            town_id = str(row.get("ems_town_id") or "").strip()
            if not town_id or town_id in crosswalk_rows:
                raise ValueError(f"Connecticut planning-region crosswalk row {index} has a missing or duplicate town ID")
            crosswalk_rows[town_id] = {key: str(value or "").strip() for key, value in row.items()}
    if len(crosswalk_rows) != len(town_ids):
        raise ValueError(f"Connecticut planning-region crosswalk expected {len(town_ids)} towns, got {len(crosswalk_rows)}")
    sov_town_rows, presidential_source_id = _connecticut_sov_town_rows(
        section, sources, town_ids, crosswalk_rows
    )
    presidential_source_id = presidential_source_id or source.id
    president_office = str(section.get("presidentOfficeId", "16518"))
    comparison_office = str(review_section.get("comparisonOfficeId", "16524"))
    harris_ids = [str(value) for value in section.get("harrisCandidateIds", [])]
    trump_ids = [str(value) for value in section.get("trumpCandidateIds", [])]
    comparison_dem_ids = [str(value) for value in review_section.get("comparisonDemCandidateIds", [])]
    comparison_rep_ids = [str(value) for value in review_section.get("comparisonRepCandidateIds", [])]

    planning_region_totals: dict[str, dict[str, Any]] = {}
    review_rows: list[dict[str, Any]] = []
    turnout_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    ems_president_total_votes = 0

    for town_id in sorted(town_ids, key=lambda value: int_text(value)):
        town_name = town_ids[town_id]
        crosswalk = crosswalk_rows.get(town_id)
        if not town_name or not crosswalk:
            raise ValueError(f"Connecticut EMS town {town_id} is missing town or planning-region metadata")
        if crosswalk.get("ems_town_name") != town_name:
            raise ValueError(
                f"Connecticut EMS town ID/name drift for {town_id}: "
                f"{town_name!r} versus {crosswalk.get('ems_town_name')!r}"
            )
        planning_region_geoid = crosswalk.get("planning_region_geoid", "")
        planning_region_name = crosswalk.get("planning_region_name", "")
        jurisdiction_tag = crosswalk.get("jurisdiction_tag", "")
        if (
            not re.fullmatch(r"09\d{3}", planning_region_geoid)
            or not planning_region_name.endswith("Planning Region")
            or jurisdiction_tag != f"county:{planning_region_geoid}"
        ):
            raise ValueError(f"Connecticut EMS town {town_name} has invalid planning-region metadata")

        contests = town_votes.get(town_id, {})
        president_rows = contests.get(president_office, [])
        comparison_contest_rows = contests.get(comparison_office, [])
        harris = _connecticut_ems_vote_totals(president_rows, harris_ids)
        trump = _connecticut_ems_vote_totals(president_rows, trump_ids)
        total = _connecticut_ems_contest_total(president_rows)
        other = total - harris - trump
        if other < 0:
            raise ValueError(f"Connecticut EMS town {town_name} has invalid presidential totals")
        ems_president_total_votes += total
        if sov_town_rows:
            sov = sov_town_rows[town_id]
            harris = sov["harris_and_walz"]
            trump = sov["trump_and_vance"]
            other = sov["other_votes"]
            total = sov["total_votes"]

        region = planning_region_totals.setdefault(
            planning_region_geoid,
            {
                "name": planning_region_name,
                "jurisdictionTag": jurisdiction_tag,
                "trump": 0,
                "harris": 0,
                "other": 0,
                "total": 0,
                "towns": 0,
            },
        )
        if region["name"] != planning_region_name or region["jurisdictionTag"] != jurisdiction_tag:
            raise ValueError(f"Connecticut planning-region metadata conflicts for GEOID {planning_region_geoid}")
        region["trump"] += trump
        region["harris"] += harris
        region["other"] += other
        region["total"] += total
        region["towns"] += 1

        comparison_dem = _connecticut_ems_vote_totals(comparison_contest_rows, comparison_dem_ids)
        comparison_rep = _connecticut_ems_vote_totals(comparison_contest_rows, comparison_rep_ids)
        comparison_total = _connecticut_ems_contest_total(comparison_contest_rows)
        comparison_other = comparison_total - comparison_dem - comparison_rep
        has_comparison = bool(comparison_total)
        if has_comparison:
            comparison_rows += 1
        review_rows.append(
            {
                "county": planning_region_name,
                "localUnit": town_name,
                "totalVotes": total,
                "harris": harris,
                "trump": trump,
                "harrisShare": pct(harris, total),
                "trumpShare": pct(trump, total),
                "demDropoff": pct(harris - comparison_dem, total) if has_comparison else 0,
                "repDropoff": pct(trump - comparison_rep, total) if has_comparison else 0,
                "coverageMode": review_section.get("coverageMode", "presidentVsSenate")
                if has_comparison
                else "voteShareOnly",
                "comparisonContest": review_section.get("comparisonContest", ""),
                "comparisonDemVotes": comparison_dem,
                "comparisonRepVotes": comparison_rep,
                "comparisonOtherVotes": comparison_other,
                "comparisonDemCandidatePresent": comparison_dem > 0,
                "comparisonRepCandidatePresent": comparison_rep > 0,
                "sourceId": presidential_source_id,
                "comparisonSourceId": source.id,
            }
        )

        turnout_record = turnout.get(town_id)
        if not turnout_record:
            raise ValueError(f"Connecticut EMS town {town_name} is missing turnout metadata")
        registered_voters = int_text(turnout_record.get("EV"))
        voters_checked = int_text(turnout_record.get("VV"))
        turnout_rows.append(
            {
                "county": planning_region_name,
                "localUnit": town_name,
                "level": turnout_section.get("sourceLevel", "town"),
                "ballotsCast": voters_checked,
                "registeredVoters": registered_voters,
                "turnoutPct": pct(voters_checked, registered_voters),
                "denominatorType": turnout_section.get("denominatorType", "registeredVoters"),
                "registrationDenominatorTiming": turnout_section.get(
                    "registrationDenominatorTiming",
                    "emsReported",
                ),
                "warningRequired": bool(turnout_section.get("warningRequired", True)),
                "sourceId": source.id,
            }
        )

    result_rows = [
        {
            "jurisdictionName": values["name"],
            "jurisdictionCode": f"CT-{geoid}",
            "jurisdictionTag": values["jurisdictionTag"],
            "level": "county",
            "county": values["name"],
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
        for geoid, values in sorted(planning_region_totals.items())
    ]

    metrics = {
        "nativeResultRows": len(result_rows),
        "nativeTownResultRows": len(town_ids),
        "nativePlanningRegionRows": len(result_rows),
        "nativePlanningRegionCrosswalkRows": len(crosswalk_rows),
        "nativePlanningRegionTownCounts": {
            geoid: values["towns"] for geoid, values in sorted(planning_region_totals.items())
        },
        "nativeResultTotalVotes": sum(row["totalVotes"] for row in result_rows),
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        "nativePresidentSourceId": presidential_source_id,
        "nativeComparisonSourceId": source.id,
        "nativeStatementOfVoteTownRows": len(sov_town_rows),
        "nativeEmsPresidentTotalVotes": ems_president_total_votes,
        "nativeStatementOfVoteAdjustmentVotes": sum(row["totalVotes"] for row in result_rows)
        - ems_president_total_votes,
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": review_section.get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": review_section.get("comparisonContest", ""),
        "nativeComparisonDemVotes": sum(row["comparisonDemVotes"] for row in review_rows),
        "nativeComparisonRepVotes": sum(row["comparisonRepVotes"] for row in review_rows),
        "nativeComparisonOtherVotes": sum(row["comparisonOtherVotes"] for row in review_rows),
        "nativeTurnoutRows": len(turnout_rows),
        "nativeRegisteredVoters": sum(row["registeredVoters"] for row in turnout_rows),
        "nativeBallotsCast": sum(row["ballotsCast"] for row in turnout_rows),
        "nativeTurnoutParser": turnout_section.get("format", "connecticutEmsTownJson"),
        "nativeTurnoutWarningRows": sum(1 for row in turnout_rows if row["warningRequired"]),
    }
    return result_rows, review_rows, turnout_rows, metrics
