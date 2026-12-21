from __future__ import annotations

import csv
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


def _ma_pd43_precinct_key(row: dict[str, str]) -> tuple[str, str, str]:
    return (
        str(row.get("City/Town") or "").strip(),
        str(row.get("Ward") or "").strip(),
        str(row.get("Pct") or "").strip(),
    )


def _ma_pd43_local_unit(ward: str, precinct: str) -> str:
    ward_value = ward if ward and ward != "-" else ""
    precinct_value = precinct if precinct and precinct != "-" else ""
    if ward_value and precinct_value:
        return f"Ward {ward_value}, Precinct {precinct_value}"
    if ward_value:
        return f"Ward {ward_value}"
    if precinct_value:
        return f"Precinct {precinct_value}"
    return "Municipality total"


def _massachusetts_pd43_county_result_rows(
    source: SourceConfig,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {
            "county",
            "harris_votes",
            "trump_votes",
            "other_votes",
            "total_votes",
        }
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Massachusetts PD43+ county totals CSV missing columns: {', '.join(missing)}")

        for index, row in enumerate(reader, start=2):
            county = _county_name(row.get("county"))
            if not county:
                raise ValueError(f"Massachusetts county totals row {index} is missing county")
            harris = int_text(row.get("harris_votes"))
            trump = int_text(row.get("trump_votes"))
            other = int_text(row.get("other_votes"))
            total = int_text(row.get("total_votes"))
            if total != harris + trump + other:
                raise ValueError(f"Massachusetts county totals row {index} total does not equal candidate vote sum")
            rows.append(
                {
                    "jurisdictionName": county,
                    "jurisdictionCode": county.upper(),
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

    return rows


def _massachusetts_pd43_rows(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    certified_section = config.raw["certifiedResults"]
    review_section = config.raw.get("reviewCharts", {})
    president_source = sources[certified_section["sourceId"]]
    senate_source = sources[review_section["sourceId"]]
    comparison_label = review_section.get("comparisonContest", "United States Senator")

    municipalities: dict[str, dict[str, int]] = {}
    precincts: dict[tuple[str, str, str], dict[str, int]] = {}
    with _artifact_path(president_source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {
            "City/Town",
            "Ward",
            "Pct",
            "Harris/ Walz",
            "Trump/ Vance",
            "Total Votes Cast",
        }
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Massachusetts PD43+ presidential CSV missing columns: {', '.join(missing)}")

        for row in reader:
            city, ward, precinct = _ma_pd43_precinct_key(row)
            if not city or city.upper() == "TOTALS":
                continue
            harris = int_text(row.get("Harris/ Walz"))
            trump = int_text(row.get("Trump/ Vance"))
            total = int_text(row.get("Total Votes Cast"))
            if not total:
                continue
            other = max(total - harris - trump, 0)
            values = municipalities.setdefault(city, {"harris": 0, "trump": 0, "other": 0, "total": 0})
            values["harris"] += harris
            values["trump"] += trump
            values["other"] += other
            values["total"] += total
            precincts[(city, ward, precinct)] = {
                "harris": harris,
                "trump": trump,
                "other": other,
                "total": total,
            }

    senate_rows: dict[tuple[str, str, str], dict[str, int]] = {}
    with _artifact_path(senate_source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {
            "City/Town",
            "Ward",
            "Pct",
            "Elizabeth Ann Warren",
            "John Deaton",
            "All Others",
            "Total Votes Cast",
        }
        missing = sorted(required.difference(set(reader.fieldnames or [])))
        if missing:
            raise ValueError(f"Massachusetts PD43+ U.S. Senate CSV missing columns: {', '.join(missing)}")

        for row in reader:
            key = _ma_pd43_precinct_key(row)
            if not key[0] or key[0].upper() == "TOTALS":
                continue
            total = int_text(row.get("Total Votes Cast"))
            if not total:
                continue
            senate_rows[key] = {
                "dem": int_text(row.get("Elizabeth Ann Warren")),
                "rep": int_text(row.get("John Deaton")),
                "other": int_text(row.get("All Others")),
                "total": total,
            }

    county_source_id = certified_section.get("countySourceId")
    if county_source_id:
        result_rows = _massachusetts_pd43_county_result_rows(sources[county_source_id])
    else:
        result_rows = []
        for city, values in sorted(municipalities.items()):
            total = values["total"]
            if not total:
                continue
            result_rows.append(
                {
                    "jurisdictionName": city,
                    "jurisdictionCode": city.upper(),
                    "level": "city",
                    "votes": {
                        "Trump": values["trump"],
                        "Harris": values["harris"],
                        "Other": values["other"],
                    },
                    "totalVotes": total,
                    "margin": values["trump"] - values["harris"],
                    "marginPct": pct(values["trump"] - values["harris"], total),
                    "sourceId": president_source.id,
                }
            )

    review_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    for (city, ward, precinct), values in sorted(precincts.items()):
        total = values["total"]
        if not total:
            continue
        senate = senate_rows.get((city, ward, precinct))
        if senate:
            comparison_rows += 1
        local_unit = _ma_pd43_local_unit(ward, precinct)
        review_rows.append(
            {
                "county": city,
                "localUnit": local_unit,
                "totalVotes": total,
                "harris": values["harris"],
                "trump": values["trump"],
                "harrisShare": pct(values["harris"], total),
                "trumpShare": pct(values["trump"], total),
                "demDropoff": pct(values["harris"] - senate["dem"], total) if senate else 0,
                "repDropoff": pct(values["trump"] - senate["rep"], total) if senate else 0,
                "coverageMode": "presidentVsSenate" if senate else "voteShareOnly",
                "comparisonContest": comparison_label if senate else "",
                "comparisonDemVotes": senate["dem"] if senate else 0,
                "comparisonRepVotes": senate["rep"] if senate else 0,
                "comparisonOtherVotes": senate["other"] if senate else 0,
                "sourceId": senate_source.id if senate else president_source.id,
            }
        )

    turnout_rows: list[dict[str, Any]] = []
    turnout_metrics: dict[str, Any] = {"nativeTurnoutRows": 0}
    if config.raw.get("turnout", {}).get("format") in {"normalizedTurnoutCsv", "eacTurnoutCsv"}:
        turnout_rows, turnout_metrics = _normalized_turnout_rows(config, sources)

    certified_total = sum(row["totalVotes"] for row in result_rows)
    metrics = {
        "nativeResultRows": len(result_rows),
        "nativeResultTotalVotes": certified_total,
        "nativeTrumpVotes": sum(row["votes"]["Trump"] for row in result_rows),
        "nativeHarrisVotes": sum(row["votes"]["Harris"] for row in result_rows),
        "nativeOtherVotes": sum(row["votes"]["Other"] for row in result_rows),
        "nativeReviewRows": len(review_rows),
        "nativeReviewWarning": review_section.get("warning", ""),
        "nativeComparisonRows": comparison_rows,
        "nativeComparisonContest": comparison_label,
        "nativeReviewPresidentialVotes": sum(row["totalVotes"] for row in review_rows),
        "nativeReviewCertifiedVoteGap": certified_total - sum(row["totalVotes"] for row in review_rows),
        **turnout_metrics,
    }
    return result_rows, review_rows, turnout_rows, metrics
