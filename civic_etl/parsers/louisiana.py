from __future__ import annotations

import csv
import re
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path
from .turnout import _normalized_turnout_rows


def _la_party_from_candidate(candidate: str) -> str:
    match = re.search(r"\(([^)]+)\)\s*$", candidate)
    party = match.group(1).upper() if match else ""
    if party == "DEM":
        return "dem"
    if party == "REP":
        return "rep"
    return "other"


def _louisiana_sos_precinct_csv_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]
    source_dir = _artifact_path(source)
    president_race_id = str(section.get("presidentRaceId", "67190"))
    president_path = source_dir / f"ByPrecinct_{president_race_id}.csv"
    if not president_path.exists():
        raise FileNotFoundError(f"missing Louisiana presidential precinct CSV: {president_path}")

    candidate_columns = {"harris": "", "trump": "", "other": []}
    parish_values: dict[str, dict[str, int]] = {}
    precincts: dict[tuple[str, str, str], dict[str, int]] = {}
    with president_path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        fieldnames = reader.fieldnames or []
        for field in fieldnames:
            normalized = field.lower()
            if "kamala" in normalized and "harris" in normalized:
                candidate_columns["harris"] = field
            elif "donald" in normalized and "trump" in normalized:
                candidate_columns["trump"] = field
            elif field not in {"Office", "Parish", "Ward", "Precinct"}:
                candidate_columns["other"].append(field)

        if not candidate_columns["harris"] or not candidate_columns["trump"]:
            raise ValueError("Louisiana presidential CSV is missing Harris or Trump candidate columns")

        for row in reader:
            parish = str(row.get("Parish") or "").strip()
            ward = str(row.get("Ward") or "").strip()
            precinct = str(row.get("Precinct") or "").strip()
            if not parish:
                continue
            harris = int_text(row.get(candidate_columns["harris"]))
            trump = int_text(row.get(candidate_columns["trump"]))
            other = sum(int_text(row.get(column)) for column in candidate_columns["other"])
            total = harris + trump + other
            parish_bucket = parish_values.setdefault(parish, {"harris": 0, "trump": 0, "other": 0, "total": 0})
            parish_bucket["harris"] += harris
            parish_bucket["trump"] += trump
            parish_bucket["other"] += other
            parish_bucket["total"] += total
            if total:
                precincts[(parish, ward, precinct)] = {"harris": harris, "trump": trump, "other": other, "total": total}

    result_rows = [
        {
            "jurisdictionName": f"{parish} Parish",
            "jurisdictionCode": parish.upper().replace(" ", "-"),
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
        for parish, values in sorted(parish_values.items())
        if values["total"]
    ]

    comparison_by_key: dict[tuple[str, str, str], dict[str, Any]] = {}
    comparison_rows = 0
    comparable_rows = 0
    for race_id in section.get("comparisonRaceIds", []):
        race_path = source_dir / f"ByPrecinct_{race_id}.csv"
        if not race_path.exists():
            raise FileNotFoundError(f"missing Louisiana comparison precinct CSV: {race_path}")
        with race_path.open(newline="", encoding="utf-8-sig") as handle:
            reader = csv.DictReader(handle)
            fieldnames = reader.fieldnames or []
            vote_columns = [field for field in fieldnames if field not in {"Office", "Parish", "Ward", "Precinct"}]
            for row in reader:
                parish = str(row.get("Parish") or "").strip()
                ward = str(row.get("Ward") or "").strip()
                precinct = str(row.get("Precinct") or "").strip()
                key = (parish, ward, precinct)
                values = {"dem": 0, "rep": 0, "other": 0}
                dem_present = False
                rep_present = False
                for column in vote_columns:
                    votes = int_text(row.get(column))
                    bucket = _la_party_from_candidate(column)
                    values[bucket] += votes
                    dem_present = dem_present or bucket == "dem"
                    rep_present = rep_present or bucket == "rep"
                total = values["dem"] + values["rep"] + values["other"]
                if total:
                    comparison_rows += 1
                if total and dem_present and rep_present:
                    comparable_rows += 1
                comparison_by_key[key] = {
                    **values,
                    "demPresent": dem_present,
                    "repPresent": rep_present,
                    "total": total,
                    "raceId": str(race_id),
                    "office": str(row.get("Office") or ""),
                }

    review_section = config.raw.get("reviewCharts", {})
    review_rows: list[dict[str, Any]] = []
    for (parish, ward, precinct), president in sorted(precincts.items()):
        total = president["total"]
        comparison = comparison_by_key.get((parish, ward, precinct))
        has_comparison = bool(comparison and comparison["total"])
        has_comparable_house = bool(has_comparison and comparison["demPresent"] and comparison["repPresent"])
        local_unit = f"Ward {ward}, Precinct {precinct}" if ward and precinct else ward or precinct or "Parish vote mode"
        review_rows.append(
            {
                "county": f"{parish} Parish",
                "localUnit": local_unit,
                "totalVotes": total,
                "harris": president["harris"],
                "trump": president["trump"],
                "harrisShare": pct(president["harris"], total),
                "trumpShare": pct(president["trump"], total),
                "demDropoff": pct(president["harris"] - comparison["dem"], total) if has_comparable_house else 0,
                "repDropoff": pct(president["trump"] - comparison["rep"], total) if has_comparable_house else 0,
                "coverageMode": "presidentVsHouse" if has_comparable_house else "oneSidedHouseComparison" if has_comparison else "voteShareOnly",
                "comparisonContest": comparison["office"] if comparison else review_section.get("comparisonContest", ""),
                "comparisonDemVotes": comparison["dem"] if comparison else 0,
                "comparisonDemCandidatePresent": bool(comparison and comparison["demPresent"]),
                "comparisonRepVotes": comparison["rep"] if comparison else 0,
                "comparisonRepCandidatePresent": bool(comparison and comparison["repPresent"]),
                "comparisonOtherVotes": comparison["other"] if comparison else 0,
                "comparisonRaceId": comparison["raceId"] if comparison else "",
                "sourceId": source.id,
            }
        )

    turnout_rows: list[dict[str, Any]] = []
    turnout_metrics: dict[str, Any] = {"nativeTurnoutRows": 0}
    if config.raw.get("turnout", {}).get("format") in {"normalizedTurnoutCsv", "eacTurnoutCsv"}:
        turnout_rows, turnout_metrics = _normalized_turnout_rows(config, sources)

    result_total = sum(row["totalVotes"] for row in result_rows)
    metrics = {
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": result_total,
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": review_section.get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparableComparisonRows": comparable_rows,
        "nativeComparisonContest": review_section.get("comparisonContest", "United States Representative"),
        "nativeReviewPresidentialVotes": sum(row["totalVotes"] for row in review_rows),
        "nativeReviewCertifiedVoteGap": result_total - sum(row["totalVotes"] for row in review_rows),
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
