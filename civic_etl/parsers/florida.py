from __future__ import annotations

import csv
import io
import re
import zipfile
from html.parser import HTMLParser
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name
from .turnout import _normalized_turnout_rows


class _HtmlTableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[list[str]] = []
        self._in_row = False
        self._in_cell = False
        self._current_row: list[str] = []
        self._current_cell: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "tr":
            self._in_row = True
            self._current_row = []
        elif tag.lower() in {"td", "th"} and self._in_row:
            self._in_cell = True
            self._current_cell = []

    def handle_data(self, data: str) -> None:
        if self._in_cell:
            self._current_cell.append(data)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in {"td", "th"} and self._in_cell:
            text = " ".join("".join(self._current_cell).split())
            self._current_row.append(text)
            self._in_cell = False
        elif tag == "tr" and self._in_row:
            if self._current_row:
                self.rows.append(self._current_row)
            self._in_row = False


def _florida_extract_totals(source: SourceConfig) -> dict[str, Any]:
    with _artifact_path(source).open("r", encoding="latin-1", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter="	"))

    president_by_county: dict[str, dict[str, int]] = {}
    senate_by_county: dict[str, dict[str, int]] = {}
    race_codes = set()
    president_rows = 0
    senate_rows = 0

    for row in rows:
        race_code = str(row.get("RaceCode", "")).strip().upper()
        race_codes.add(race_code)
        county = _county_name(row.get("CountyName", ""))
        if not county:
            continue
        party = str(row.get("PartyCode", "")).strip().upper()
        votes = int_text(row.get("CanVotes"))

        if race_code == "PRE":
            president_rows += 1
            current = president_by_county.setdefault(county, {"Trump": 0, "Harris": 0, "Other": 0})
            if party == "REP":
                current["Trump"] += votes
            elif party == "DEM":
                current["Harris"] += votes
            else:
                current["Other"] += votes
        elif race_code == "USS":
            senate_rows += 1
            current = senate_by_county.setdefault(county, {"REP": 0, "DEM": 0})
            if party in current:
                current[party] += votes

    return {
        "rows": rows,
        "raceCodes": sorted(code for code in race_codes if code),
        "presidentByCounty": president_by_county,
        "senateByCounty": senate_by_county,
        "presidentRows": president_rows,
        "senateRows": senate_rows,
    }


def _verify_florida_extract(
    review_section: dict[str, Any],
    sources: dict[str, SourceConfig],
    result_rows: list[dict[str, Any]],
    review_rows: list[dict[str, Any]],
) -> dict[str, Any]:
    source_id = review_section.get("verificationSourceId")
    if not source_id:
        return {}

    extract = _florida_extract_totals(sources[source_id])
    president_by_county = extract["presidentByCounty"]
    senate_by_county = extract["senateByCounty"]
    mismatches: list[str] = []

    for row in result_rows:
        county = row["jurisdictionName"]
        expected = president_by_county.get(county)
        if expected != row["votes"]:
            mismatches.append(f"{county} presidential extract mismatch")

    for row in review_rows:
        county = row["county"]
        expected = senate_by_county.get(county)
        if not expected:
            mismatches.append(f"{county} senate extract missing")
            continue
        if expected["DEM"] != row.get("comparisonDemVotes") or expected["REP"] != row.get("comparisonRepVotes"):
            mismatches.append(f"{county} senate extract mismatch")

    if mismatches:
        preview = "; ".join(mismatches[:6])
        raise ValueError(f"Florida official extract verification failed: {preview}")

    return {
        "nativeExtractRows": len(extract["rows"]),
        "nativeExtractRaceCount": len(extract["raceCodes"]),
        "nativeExtractPresidentRows": extract["presidentRows"],
        "nativeExtractSenateRows": extract["senateRows"],
        "nativeExtractCountyCount": len(president_by_county),
        "nativeExtractSourceId": source_id,
        "nativeExtractVerificationPassed": True,
        "nativeCountyDistributionAnalysis": bool(review_section.get("countyDistributionAnalysis")),
    }

def _florida_precinct_zip_review_rows(
    review_section: dict[str, Any],
    sources: dict[str, SourceConfig],
    result_rows: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    source = sources[review_section["sourceId"]]
    precincts: dict[tuple[str, str, str], dict[str, Any]] = {}
    county_files = 0
    source_rows = 0
    president_totals = {"Harris": 0, "Trump": 0, "Other": 0, "Special": 0}
    senate_totals = {"DEM": 0, "REP": 0, "Other": 0, "Special": 0}
    special_names = {"writeinvotes", "overvotes", "undervotes"}

    with zipfile.ZipFile(_artifact_path(source)) as archive:
        names = sorted(
            name
            for name in archive.namelist()
            if re.search(r"_PctResults20241105\.txt$", name, re.IGNORECASE)
        )
        county_files = len(names)
        for name in names:
            with archive.open(name) as raw_handle:
                handle = io.TextIOWrapper(raw_handle, encoding="latin-1", newline="")
                for line in handle:
                    if not line.strip():
                        continue
                    source_rows += 1
                    columns = line.rstrip("\r\n").split("\t")
                    if len(columns) < 19:
                        continue
                    county = _county_name(columns[1])
                    precinct = str(columns[5]).strip()
                    location = str(columns[6]).strip()
                    contest = str(columns[11]).strip()
                    candidate = str(columns[14]).strip()
                    party = str(columns[15]).strip().upper()
                    votes = int_text(columns[18])
                    key = (county, precinct, location)
                    current = precincts.setdefault(
                        key,
                        {
                            "county": county,
                            "precinct": precinct,
                            "location": location,
                            "registeredVoters": int_text(columns[7]),
                            "harris": 0,
                            "trump": 0,
                            "presidentOther": 0,
                            "presidentSpecial": 0,
                            "senateDem": 0,
                            "senateRep": 0,
                            "senateOther": 0,
                            "senateSpecial": 0,
                        },
                    )

                    if contest == "President and Vice President":
                        if party == "DEM":
                            current["harris"] += votes
                            president_totals["Harris"] += votes
                        elif party == "REP":
                            current["trump"] += votes
                            president_totals["Trump"] += votes
                        elif candidate.lower() in special_names:
                            current["presidentSpecial"] += votes
                            president_totals["Special"] += votes
                        else:
                            current["presidentOther"] += votes
                            president_totals["Other"] += votes
                    elif contest == "United States Senator":
                        if party == "DEM":
                            current["senateDem"] += votes
                            senate_totals["DEM"] += votes
                        elif party == "REP":
                            current["senateRep"] += votes
                            senate_totals["REP"] += votes
                        elif candidate.lower() in special_names:
                            current["senateSpecial"] += votes
                            senate_totals["Special"] += votes
                        else:
                            current["senateOther"] += votes
                            senate_totals["Other"] += votes

    review_rows: list[dict[str, Any]] = []
    for row in precincts.values():
        total = row["harris"] + row["trump"] + row["presidentOther"]
        if total <= 0 or row["senateDem"] + row["senateRep"] <= 0:
            continue
        local_unit = row["precinct"]
        if row["location"]:
            local_unit = f"{row['precinct']} - {row['location']}"
        review_rows.append(
            {
                "county": row["county"],
                "localUnit": local_unit,
                "precinct": row["precinct"],
                "precinctPollingLocation": row["location"],
                "totalVotes": total,
                "registeredVoters": row["registeredVoters"],
                "harris": row["harris"],
                "trump": row["trump"],
                "harrisShare": pct(row["harris"], total),
                "trumpShare": pct(row["trump"], total),
                "demDropoff": pct(row["harris"] - row["senateDem"], total),
                "repDropoff": pct(row["trump"] - row["senateRep"], total),
                "coverageMode": review_section.get("coverageMode", "presidentVsSenatePrecinct"),
                "comparisonContest": review_section.get("comparisonContest", ""),
                "comparisonDemVotes": row["senateDem"],
                "comparisonRepVotes": row["senateRep"],
                "comparisonOtherVotes": row["senateOther"],
                "sourceId": source.id,
            }
        )

    registered_total = sum(row["registeredVoters"] for row in precincts.values())
    president_candidate_total = president_totals["Harris"] + president_totals["Trump"] + president_totals["Other"]
    certified_total = sum(row["totalVotes"] for row in result_rows)
    return review_rows, {
        "nativeComparisonRows": len(review_rows),
        "nativePrecinctZipFiles": county_files,
        "nativePrecinctZipRows": source_rows,
        "nativePrecinctZipPrecinctRows": len(precincts),
        "nativePrecinctZipReviewableRows": len(review_rows),
        "nativePrecinctZipRegisteredVoters": registered_total,
        "nativePrecinctZipZeroRegistrationRows": sum(1 for row in precincts.values() if row["registeredVoters"] == 0),
        "nativePrecinctZipPresidentCandidateTotal": president_candidate_total,
        "nativePrecinctZipPresidentCandidateTotalDelta": president_candidate_total - certified_total,
        "nativePrecinctZipTrumpVotes": president_totals["Trump"],
        "nativePrecinctZipHarrisVotes": president_totals["Harris"],
        "nativePrecinctZipOtherVotes": president_totals["Other"],
        "nativePrecinctZipPresidentSpecialRowsVotes": president_totals["Special"],
        "nativePrecinctZipSenateDemVotes": senate_totals["DEM"],
        "nativePrecinctZipSenateRepVotes": senate_totals["REP"],
        "nativePrecinctZipSenateOtherVotes": senate_totals["Other"],
        "nativePrecinctZipSenateSpecialRowsVotes": senate_totals["Special"],
        "nativePrecinctZipSourceId": source.id,
    }

def _florida_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["certifiedResults"]
    source = sources[section["sourceId"]]

    parser = _HtmlTableParser()
    parser.feed(_artifact_path(source).read_text(encoding="utf-8", errors="replace"))

    result_rows: list[dict[str, Any]] = []
    for row in parser.rows:
        if len(row) < 10:
            continue
        label = " ".join(str(row[0]).strip().split()).lower()
        if label in {"county", "total", "% votes"}:
            continue
        county = _county_name(row[0])
        if not county:
            continue
        trump = int_text(row[1])
        harris = int_text(row[2])
        other = sum(int_text(value) for value in row[3:])
        total = trump + harris + other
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

    review_rows: list[dict[str, Any]] = []
    comparison_rows = 0
    review_section = config.raw.get("reviewCharts", {})
    if review_section.get("format") == "floridaDetailHtmlCountyComparison":
        review_source = sources[review_section["sourceId"]]
        review_parser = _HtmlTableParser()
        review_parser.feed(_artifact_path(review_source).read_text(encoding="utf-8", errors="replace"))
        header = next((row for row in review_parser.rows if row and row[0].strip().lower() == "county"), [])
        header_lower = [cell.lower() for cell in header]

        def candidate_index(needle: str) -> int:
            needle_lower = needle.lower()
            for index, label in enumerate(header_lower):
                if needle_lower in label:
                    return index
            raise ValueError(f"Florida comparison source missing candidate column containing {needle!r}")

        rep_index = candidate_index(review_section["repCandidateContains"])
        dem_index = candidate_index(review_section["demCandidateContains"])
        president_by_county = {row["jurisdictionName"]: row for row in result_rows}

        for row in review_parser.rows:
            if len(row) <= max(rep_index, dem_index):
                continue
            label = " ".join(str(row[0]).strip().split()).lower()
            if label in {"county", "total", "% votes"}:
                continue
            county = _county_name(row[0])
            president = president_by_county.get(county)
            if not county or not president:
                continue
            comparison_rep = int_text(row[rep_index])
            comparison_dem = int_text(row[dem_index])
            if not comparison_rep and not comparison_dem:
                continue
            total = president["totalVotes"]
            comparison_rows += 1
            review_rows.append(
                {
                    "county": county,
                    "localUnit": county,
                    "totalVotes": total,
                    "harris": president["votes"]["Harris"],
                    "trump": president["votes"]["Trump"],
                    "harrisShare": pct(president["votes"]["Harris"], total),
                    "trumpShare": pct(president["votes"]["Trump"], total),
                    "demDropoff": pct(president["votes"]["Harris"] - comparison_dem, total),
                    "repDropoff": pct(president["votes"]["Trump"] - comparison_rep, total),
                    "coverageMode": review_section.get("coverageMode", "presidentVsSenate"),
                    "comparisonContest": review_section.get("comparisonContest", ""),
                    "comparisonDemVotes": comparison_dem,
                    "comparisonRepVotes": comparison_rep,
                    "sourceId": review_source.id,
                }
            )
    precinct_metrics: dict[str, Any] = {}
    if review_section.get("format") == "floridaPrecinctZipPresidentSenate":
        review_rows, precinct_metrics = _florida_precinct_zip_review_rows(review_section, sources, result_rows)
        comparison_rows = precinct_metrics["nativeComparisonRows"]

    verification_review_rows = review_rows if review_section.get("format") == "floridaDetailHtmlCountyComparison" else []
    verification_metrics = _verify_florida_extract(review_section, sources, result_rows, verification_review_rows)
    if review_section.get("format") == "floridaPrecinctZipPresidentSenate":
        verification_metrics["nativeExtractSenateVerificationSkipped"] = True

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
        "nativeComparisonContest": review_section.get("comparisonContest", ""),
        **precinct_metrics,
        **verification_metrics,
        **turnout_metrics,
    }
    return (
        sorted(result_rows, key=lambda item: item["jurisdictionName"]),
        sorted(review_rows, key=lambda item: (item["county"], item.get("localUnit", ""))),
        turnout_rows,
        metrics,
    )
