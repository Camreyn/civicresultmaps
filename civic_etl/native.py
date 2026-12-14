"""Dispatch by exact state and source format; keep validation common to all native readers."""

from __future__ import annotations

from dataclasses import dataclass
from functools import partial
from typing import Any, Callable

from .models import EtlConfig, SourceConfig
from .parsers.common import _source_map, int_text, pct as pct
from .parsers.history import _historical_baseline_rows, _historical_review_rows
from .parsers.jurisdictions import _alaska_jurisdiction_name, _missouri_jurisdiction_name
from .parsers.turnout import _normalized_turnout_rows
from .parsers.arizona import _arizona_rows
from .parsers.arkansas import _arkansas_totalresults_rows
from .parsers.clarity import _clarity_county_json_rows, _wv_clarity_county_detailxml_rows
from .parsers.colorado import _colorado_clarity_detailxml_rows
from .parsers.connecticut import _connecticut_ems_town_rows
from .parsers.county_csv import _county_president_csv_rows
from .parsers.delaware import _delaware_official_report_rows
from .parsers.florida import _florida_rows
from .parsers.georgia import _georgia_rows
from .parsers.hawaii import _hawaii_office_text_rows
from .parsers.illinois import _illinois_official_csv_rows
from .parsers.indiana import indiana_rows
from .parsers.kansas import _kansas_rows
from .parsers.kentucky import _kentucky_general_recap_text_rows
from .parsers.louisiana import _louisiana_sos_precinct_csv_rows
from .parsers.maine import _maine_sos_xlsx_rows
from .parsers.maryland import _maryland_precinct_rows
from .parsers.massachusetts import _massachusetts_pd43_rows
from .parsers.michigan import _michigan_rows
from .parsers.minnesota import _minnesota_rows
from .parsers.mississippi import _mississippi_election_recap_rows
from .parsers.montana import _montana_precinct_xlsx_rows
from .parsers.nevada import _nevada_rows
from .parsers.new_hampshire import _new_hampshire_town_ward_rows
from .parsers.new_mexico import _new_mexico_sos_mapdata_rows
from .parsers.north_carolina import _north_carolina_rows
from .parsers.ohio import ohio_rows
from .parsers.oklahoma import _oklahoma_rows
from .parsers.pennsylvania import _pennsylvania_rows
from .parsers.rhode_island import _rhode_island_county_president_rows
from .parsers.south_carolina import _south_carolina_election_history_rows
from .parsers.texas import _texas_county_json_rows
from .parsers.vermont import _vermont_static_json_rows
from .parsers.virginia import _virginia_rows
from .parsers.washington import _washington_rows
from .parsers.wisconsin import wisconsin_rows
from .wyoming import build_wyoming_sos_general_zip_rows

Sources = dict[str, SourceConfig]
Rows = list[dict[str, Any]]
Metrics = dict[str, Any]
ParsedRows = tuple[Rows, Rows, Rows, Metrics] | tuple[Rows, Rows, Rows, Rows, Metrics]


@dataclass(frozen=True)
class Parser:
    name: str
    read: Callable[[EtlConfig, Sources], ParsedRows]
    # Some formats always publish historicalRows, even without a baseline CSV.
    include_baselines: bool = False


def _wyoming_rows(config: EtlConfig, sources: Sources) -> ParsedRows:
    return build_wyoming_sos_general_zip_rows(config, sources, _normalized_turnout_rows)


PARSERS = {
    ("AK", "countyPresidentCsv"): Parser(
        "nativeAlaskaStatewideSummaryCsv",
        partial(_county_president_csv_rows, missing_label="Alaska official statewide summary",
                county_normalizer=_alaska_jurisdiction_name),
    ),
    ("AR", "arkansasTotalResultsFederalJson"): Parser(
        "nativeArkansasTotalResultsFederalJson", _arkansas_totalresults_rows,
    ),
    ("AZ", "arizonaCanvassCountyCsv"): Parser(
        "nativeArizonaCanvassCountyCsv", _arizona_rows, include_baselines=True,
    ),
    ("CA", "countyPresidentCsv"): Parser(
        "nativeCaliforniaCountyPresidentCsv",
        partial(_county_president_csv_rows, missing_label="California official Statement of Vote"),
        include_baselines=True,
    ),
    ("CO", "coloradoClarityDetailXml"): Parser(
        "nativeColoradoClarityDetailXml", _colorado_clarity_detailxml_rows,
    ),
    ("CT", "connecticutEmsTownJson"): Parser(
        "nativeConnecticutEmsTownJson", _connecticut_ems_town_rows, include_baselines=True,
    ),
    ("DE", "delawareOfficialReportHtml"): Parser(
        "nativeDelawareOfficialReportHtml", _delaware_official_report_rows,
    ),
    ("FL", "floridaDetailHtml"): Parser(
        "nativeFloridaDetailHtml", _florida_rows, include_baselines=True,
    ),
    ("GA", "georgiaMediaExportJson"): Parser(
        "nativeGeorgiaMediaExportJson", _georgia_rows, include_baselines=True,
    ),
    ("HI", "hawaiiOfficeText"): Parser(
        "nativeHawaiiOfficeText", _hawaii_office_text_rows,
    ),
    ("IA", "iowaClarityCountyDetailXmlDirectory"): Parser(
        "nativeIowaClarityCountyDetailXmlDirectory", _wv_clarity_county_detailxml_rows, include_baselines=True,
    ),
    ("IA", "iowaClarityJson"): Parser(
        "nativeIowaClarityJson", _clarity_county_json_rows,
    ),
    ("ID", "countyPresidentCsv"): Parser(
        "nativeIdahoCountyPresidentCsv",
        partial(_county_president_csv_rows, missing_label="Idaho official county results"),
    ),
    ("IL", "illinoisElectionResultsByOfficeCsvDirectory"): Parser(
        "nativeIllinoisElectionResultsByOfficeCsvDirectory", _illinois_official_csv_rows,
    ),
    ("IN", "indianaEnrCountyJson"): Parser(
        "nativeIndianaEnrCountyJson", indiana_rows, include_baselines=True,
    ),
    ("KS", "kansasPresidentialResultsXlsx"): Parser(
        "nativeKansasPresidentialHouseXlsx", _kansas_rows,
    ),
    ("KY", "kentuckyGeneralRecapTextDirectory"): Parser(
        "nativeKentuckyGeneralRecapTextDirectory", _kentucky_general_recap_text_rows, include_baselines=True,
    ),
    ("LA", "louisianaSosPrecinctCsvDirectory"): Parser(
        "nativeLouisianaSosPrecinctCsvDirectory", _louisiana_sos_precinct_csv_rows,
    ),
    ("MA", "massachusettsPd43PrecinctCsv"): Parser(
        "nativeMassachusettsPd43PrecinctCsv", _massachusetts_pd43_rows, include_baselines=True,
    ),
    ("MD", "marylandPrecinctCsv"): Parser(
        "nativeMarylandPrecinctCsv", _maryland_precinct_rows,
    ),
    ("ME", "maineSosCountyTownXlsx"): Parser(
        "nativeMaineSosCountyTownXlsx", _maine_sos_xlsx_rows,
    ),
    ("MI", "michiganCountyTab"): Parser(
        "nativeMichiganMvic", _michigan_rows, include_baselines=True,
    ),
    ("MN", "minnesotaPrecinctResultsXlsx"): Parser(
        "nativeMinnesotaPrecinctResultsXlsx", _minnesota_rows,
    ),
    ("MO", "countyPresidentCsv"): Parser(
        "nativeMissouriCountyPresidentCsv",
        partial(_county_president_csv_rows, missing_label="Missouri official county results",
                county_normalizer=_missouri_jurisdiction_name),
        include_baselines=True,
    ),
    ("MS", "mississippiElectionRecapCsv"): Parser(
        "nativeMississippiElectionRecapCsv", _mississippi_election_recap_rows,
    ),
    ("MT", "montanaPrecinctResultsXlsx"): Parser(
        "nativeMontanaPrecinctResultsXlsx", _montana_precinct_xlsx_rows,
    ),
    ("NC", "northCarolinaPrecinctResultsZip"): Parser(
        "nativeNorthCarolinaPrecinctResultsZip", _north_carolina_rows, include_baselines=True,
    ),
    ("NE", "countyPresidentCsv"): Parser(
        "nativeNebraskaCountyPresidentCsv",
        partial(_county_president_csv_rows, missing_label="Nebraska official canvass"),
        include_baselines=True,
    ),
    ("NH", "newHampshireTownWardCsv"): Parser(
        "nativeNewHampshireTownWardCsv", _new_hampshire_town_ward_rows,
    ),
    ("NM", "newMexicoSosMapDataJson"): Parser(
        "nativeNewMexicoSosMapDataJson", _new_mexico_sos_mapdata_rows,
    ),
    ("NV", "nevadaStatewideGeneralCsv"): Parser(
        "nativeNevadaStatewideGeneralCsv", _nevada_rows, include_baselines=True,
    ),
    ("NY", "countyPresidentCsv"): Parser(
        "nativeNewYorkCountyPresidentCsv",
        partial(_county_president_csv_rows, missing_label="New York official county results"),
        include_baselines=True,
    ),
    ("OH", "ohioStatewideRaceSummaryXlsx"): Parser("nativeOhioOfficialXlsx", ohio_rows),
    ("OK", "oklahomaOfficialCsvZip"): Parser(
        "nativeOklahomaOfficialCsvZip", _oklahoma_rows,
    ),
    ("OR", "countyPresidentCsv"): Parser(
        "nativeOregonCountyPresidentCsv",
        partial(_county_president_csv_rows, missing_label="Oregon official abstract"),
    ),
    ("PA", "pennsylvaniaBulkCsv"): Parser(
        "nativePennsylvaniaBulkCsv", _pennsylvania_rows, include_baselines=True,
    ),
    ("RI", "countyPresidentCsv"): Parser(
        "nativeRhodeIslandBoeCsv", _rhode_island_county_president_rows, include_baselines=True,
    ),
    ("SC", "southCarolinaElectionHistoryCsv"): Parser(
        "nativeSouthCarolinaElectionHistoryCsv", _south_carolina_election_history_rows,
    ),
    ("TX", "texasCountyJson"): Parser(
        "nativeTexasCountyJson", _texas_county_json_rows, include_baselines=True,
    ),
    ("VA", "virginiaElectionStatsContestCsv"): Parser(
        "nativeVirginiaElectionStatsContestCsv", _virginia_rows, include_baselines=True,
    ),
    ("VT", "vermontStaticElectionJson"): Parser(
        "nativeVermontStaticElectionJson", _vermont_static_json_rows,
    ),
    ("WA", "washingtonCsvExports"): Parser(
        "nativeWashingtonCsvExports", _washington_rows,
    ),
    ("WI", "wisconsinWardByWardXlsx"): Parser(
        "nativeWisconsinWardByWardXlsx", wisconsin_rows, include_baselines=True,
    ),
    ("WV", "clarityCountyJson"): Parser(
        "nativeWestVirginiaClarityJson", _clarity_county_json_rows,
    ),
    ("WV", "westVirginiaClarityCountyDetailXmlDirectory"): Parser(
        "nativeWestVirginiaClarityCountyDetailXmlDirectory", _wv_clarity_county_detailxml_rows,
    ),
    ("WY", "wyomingSosGeneralZip"): Parser(
        "nativeWyomingSosGeneralZip", _wyoming_rows,
    ),
}


def _select_parser(config: EtlConfig) -> Parser | None:
    source_format = config.raw.get("certifiedResults", {}).get("format")
    parser = PARSERS.get((config.code, source_format))
    if parser is None and source_format == "countyPresidentCsv":
        return Parser(
            "nativeCountyPresidentCsv",
            partial(_county_president_csv_rows, missing_label=f"{config.name} official county results"),
            include_baselines=True,
        )
    if (config.code == "TX" and parser is not None
            and config.raw.get("reviewCharts", {}).get("format") == "texasVtdZipPrecinctComparison"):
        return Parser("nativeTexasCountyJsonVtdReview", parser.read, include_baselines=True)
    return parser


def _assert_native_expected(config: EtlConfig, metrics: dict[str, Any]) -> None:
    checks = {
        "nativeResultRows": config.expected.result_rows,
        "nativeResultTotalVotes": config.expected.state_total,
        "nativeTrumpVotes": config.expected.trump,
        "nativeHarrisVotes": config.expected.harris,
        "nativeOtherVotes": config.expected.other,
        "nativeReviewRows": config.expected.review_rows,
        "nativeTurnoutRows": config.expected.turnout_rows,
    }
    expected_historical_rows = int_text(config.raw.get("expected", {}).get("historicalBaselineRows"))
    if expected_historical_rows and "nativeHistoricalRows" in metrics:
        checks["nativeHistoricalRows"] = expected_historical_rows
    expected_historical_review_rows = int_text(config.raw.get("expected", {}).get("historicalReviewRows"))
    if expected_historical_review_rows and "nativeHistoricalReviewRows" in metrics:
        checks["nativeHistoricalReviewRows"] = expected_historical_review_rows
    mismatches = {
        key: {"actual": metrics.get(key), "expected": expected}
        for key, expected in checks.items()
        if expected and metrics.get(key) != expected
    }
    if mismatches:
        raise ValueError(f"native {config.code} validation failed: {mismatches}")


def _with_historical_baselines(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
    payload: dict[str, Any],
) -> dict[str, Any]:
    section = config.raw.get("historicalBaselines", {})
    if section.get("format") != "historicalPresidentialCsv":
        return payload
    if "historicalRows" in payload:
        return payload

    historical_rows, historical_metrics = _historical_baseline_rows(config, sources)
    return {
        **payload,
        "historicalRows": historical_rows,
        "metrics": {**payload.get("metrics", {}), **historical_metrics},
    }


def _with_historical_review(
    config: EtlConfig,
    sources: dict[str, SourceConfig],
    payload: dict[str, Any],
) -> dict[str, Any]:
    section = config.raw.get("historicalReview", {})
    if section.get("format") != "historicalReviewCsv":
        return payload
    if "historicalReviewRows" in payload:
        return payload

    historical_review_rows, historical_review_metrics = _historical_review_rows(config, sources)
    return {
        **payload,
        "historicalReviewRows": historical_review_rows,
        "metrics": {**payload.get("metrics", {}), **historical_review_metrics},
    }


def _build_native_payload(config: EtlConfig) -> dict[str, Any] | None:
    sources = _source_map(config)
    turnout_format = config.raw.get("turnout", {}).get("format")
    if config.raw.get("turnoutOnly") and turnout_format in {"normalizedTurnoutCsv", "eacTurnoutCsv"}:
        turnout_rows, metrics = _normalized_turnout_rows(config, sources)
        historical_rows, historical_metrics = _historical_baseline_rows(config, sources)
        return {
            "parser": f"native{turnout_format[0].upper()}{turnout_format[1:]}",
            "resultRows": [],
            "reviewRows": [],
            "turnoutRows": turnout_rows,
            "historicalRows": historical_rows,
            "metrics": {**metrics, **historical_metrics},
        }

    parser = _select_parser(config)
    if parser is None:
        return None

    parsed = parser.read(config, sources)
    results, review, turnout = parsed[:3]
    payload = {
        "parser": parser.name,
        "resultRows": results,
        "reviewRows": review,
        "turnoutRows": turnout,
        "metrics": parsed[-1],
    }
    if len(parsed) == 5:
        payload["historicalRows"] = parsed[3]
    elif parser.include_baselines:
        historical, metrics = _historical_baseline_rows(config, sources)
        payload["historicalRows"] = historical
        payload["metrics"] = {**parsed[-1], **metrics}
    return payload


def build_native_payload(config: EtlConfig) -> dict[str, Any] | None:
    payload = _build_native_payload(config)
    if payload is None:
        return None

    sources = _source_map(config)
    payload = _with_historical_baselines(config, sources, payload)
    payload = _with_historical_review(config, sources, payload)
    _assert_native_expected(config, payload.get("metrics", {}))
    return payload
