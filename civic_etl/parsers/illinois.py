from __future__ import annotations

import csv
import re
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _illinois_jurisdiction_name(raw: Any) -> str:
    value = str(raw or "").strip()
    if not value:
        return ""
    if re.match(r"^city\s+of\s+", value, re.IGNORECASE):
        city = re.sub(r"^city\s+of\s+", "", value, flags=re.IGNORECASE)
        return f"City of {city.title()}"
    return _county_name(value)


ILLINOIS_ELECTION_AUTHORITY_COUNTY_ROLLUPS = {
    "City of Bloomington": "McLean County",
    "City of Chicago": "Cook County",
    "City of Danville": "Vermilion County",
    "City of East St. Louis": "St. Clair County",
    "City of Galesburg": "Knox County",
    "City of Rockford": "Winnebago County",
}

ILLINOIS_COUNTY_NAME_OVERRIDES = {
    "DeKALB County": "DeKalb County",
    "DeWITT County": "De Witt County",
    "DuPAGE County": "DuPage County",
    "JoDAVIESS County": "Jo Daviess County",
    "LaSALLE County": "LaSalle County",
    "McDONOUGH County": "McDonough County",
    "McHENRY County": "McHenry County",
    "McLEAN County": "McLean County",
}


def _illinois_county_rollup_name(raw: Any) -> str:
    jurisdiction = _illinois_jurisdiction_name(raw)
    if not jurisdiction:
        return ""
    return ILLINOIS_COUNTY_NAME_OVERRIDES.get(
        jurisdiction,
        ILLINOIS_ELECTION_AUTHORITY_COUNTY_ROLLUPS.get(jurisdiction, jurisdiction),
    )


ILLINOIS_NON_CANDIDATE_ROWS = {"Over Votes", "Under Votes", "Blank Ballots"}


def _illinois_party_bucket(party: Any, candidate: Any) -> str | None:
    if str(candidate or "").strip() in ILLINOIS_NON_CANDIDATE_ROWS:
        return None
    normalized = str(party or "").strip().upper()
    if "DEMOCRATIC" in normalized:
        return "dem"
    if "REPUBLICAN" in normalized:
        return "rep"
    return "other"


def _illinois_result_key(row: dict[str, Any]) -> tuple[str, str, str]:
    return (
        str(row.get("JurisdictionID") or "").strip(),
        str(row.get("JurisName") or "").strip(),
        str(row.get("PrecinctName") or "").strip(),
    )


def _illinois_official_csv_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    artifact_dir = _artifact_path(source)
    if not artifact_dir.is_dir():
        raise ValueError(f"Illinois official result source must be a directory: {artifact_dir}")

    presidential_files = sorted(artifact_dir.glob("*PRESIDENT AND VICE PRESIDENT*.csv"))
    if len(presidential_files) != 1:
        raise ValueError(f"expected one Illinois presidential CSV, found {len(presidential_files)}")
    house_files = sorted(artifact_dir.glob("*CONGRESS*.csv"))
    if not house_files:
        raise ValueError("Illinois official result directory does not contain U.S. House comparison CSVs")

    presidential_by_precinct: dict[tuple[str, str, str], dict[str, Any]] = {}
    jurisdiction_totals: dict[str, dict[str, int]] = {}
    with presidential_files[0].open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {
            "JurisdictionID",
            "JurisName",
            "CandidateName",
            "PrecinctName",
            "Registration",
            "PartyName",
            "VoteCount",
        }
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Illinois presidential CSV missing columns: {', '.join(missing)}")

        for row in reader:
            key = _illinois_result_key(row)
            jurisdiction = _illinois_county_rollup_name(row.get("JurisName"))
            if not jurisdiction:
                continue
            precinct = presidential_by_precinct.setdefault(
                key,
                {
                    "county": jurisdiction,
                    "localUnit": key[2],
                    "harris": 0,
                    "trump": 0,
                    "other": 0,
                    "totalVotes": 0,
                    "registeredVoters": int_text(row.get("Registration")),
                    "sourceId": source.id,
                },
            )
            votes = int_text(row.get("VoteCount"))
            candidate = str(row.get("CandidateName") or "").strip()
            if candidate == "Kamala D. Harris":
                precinct["harris"] += votes
                precinct["totalVotes"] += votes
            elif candidate == "Donald J. Trump":
                precinct["trump"] += votes
                precinct["totalVotes"] += votes
            elif candidate not in ILLINOIS_NON_CANDIDATE_ROWS:
                precinct["other"] += votes
                precinct["totalVotes"] += votes

    for row in presidential_by_precinct.values():
        bucket = jurisdiction_totals.setdefault(row["county"], {"harris": 0, "trump": 0, "other": 0, "total": 0})
        bucket["harris"] += row["harris"]
        bucket["trump"] += row["trump"]
        bucket["other"] += row["other"]
        bucket["total"] += row["totalVotes"]

    result_rows = [
        {
            "jurisdictionName": jurisdiction,
            "jurisdictionCode": jurisdiction.upper().replace(" COUNTY", ""),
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
        for jurisdiction, values in sorted(jurisdiction_totals.items())
    ]

    house_by_precinct: dict[tuple[str, str, str], dict[str, Any]] = {}
    for path in house_files:
        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            required = {"JurisdictionID", "JurisName", "CandidateName", "ContestName", "PrecinctName", "PartyName", "VoteCount"}
            missing = sorted(required.difference(set(reader.fieldnames or [])))
            if missing:
                raise ValueError(f"Illinois House CSV {path.name} missing columns: {', '.join(missing)}")
            for row in reader:
                key = _illinois_result_key(row)
                comparison = house_by_precinct.setdefault(
                    key,
                    {"dem": 0, "rep": 0, "other": 0, "districts": set(), "sourceFiles": set()},
                )
                comparison["districts"].add(str(row.get("ContestName") or "").strip())
                comparison["sourceFiles"].add(path.name)
                bucket = _illinois_party_bucket(row.get("PartyName"), row.get("CandidateName"))
                if bucket:
                    comparison[bucket] += int_text(row.get("VoteCount"))

    review_rows: list[dict[str, Any]] = []
    missing_presidential_rows = 0
    multi_district_precincts = 0
    uncontested_precincts = 0
    for key, comparison in house_by_precinct.items():
        president = presidential_by_precinct.get(key)
        if not president:
            missing_presidential_rows += 1
            continue
        districts = sorted(comparison["districts"])
        if len(districts) != 1:
            multi_district_precincts += 1
            continue
        if comparison["dem"] <= 0 or comparison["rep"] <= 0:
            uncontested_precincts += 1
            continue
        total = president["totalVotes"]
        if total <= 0:
            continue
        review_rows.append(
            {
                "county": president["county"],
                "localUnit": president["localUnit"],
                "totalVotes": total,
                "harris": president["harris"],
                "trump": president["trump"],
                "harrisShare": pct(president["harris"], total),
                "trumpShare": pct(president["trump"], total),
                "demDropoff": pct(president["harris"] - comparison["dem"], total),
                "repDropoff": pct(president["trump"] - comparison["rep"], total),
                "coverageMode": "presidentVsHouseContestedPrecinct",
                "comparisonContest": districts[0],
                "comparisonDemVotes": comparison["dem"],
                "comparisonRepVotes": comparison["rep"],
                "comparisonOtherVotes": comparison["other"],
                "excludedJoinCaveat": "Illinois review rows omit precinct keys that appear in multiple House districts and House rows without both Democratic and Republican candidate votes.",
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
        "nativeComparisonRows": len(review_rows),
        "nativeComparisonContest": config.raw.get("reviewCharts", {}).get("comparisonContest", "U.S. House"),
        "nativeReviewPresidentialVotes": sum(row["totalVotes"] for row in review_rows),
        "nativeReviewMissingPresidentialRows": missing_presidential_rows,
        "nativeReviewMultiDistrictPrecinctsOmitted": multi_district_precincts,
        "nativeReviewUncontestedHousePrecinctsOmitted": uncontested_precincts,
        "nativeReviewWarning": config.raw.get("reviewCharts", {}).get("warning", ""),
        **turnout_metrics,
    }
    return (
        sorted(result_rows, key=lambda item: item["jurisdictionName"]),
        sorted(review_rows, key=lambda item: (item["county"], item["localUnit"])),
        turnout_rows,
        metrics,
    )
