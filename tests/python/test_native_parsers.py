import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from civic_etl.native import _select_parser, build_native_payload
from civic_etl.parsers.connecticut import _connecticut_ems_vote_totals
from civic_etl.parsers.kentucky import _ky_clean_local
from civic_etl.parsers.new_mexico import _new_mexico_unique_rows
from civic_etl.pipeline import load_config, native_parser_digest


class NativeParserTests(unittest.TestCase):
    def test_dispatch_is_scoped_to_state_and_format(self):
        tx = load_config("etl/state-configs/tx.json")
        self.assertEqual(_select_parser(tx).name, "nativeTexasCountyJsonVtdReview")
        without_review = replace(tx, raw={**tx.raw, "reviewCharts": {}})
        self.assertEqual(_select_parser(without_review).name, "nativeTexasCountyJson")
        self.assertIsNone(build_native_payload(replace(tx, code="ZZ")))
        generic = replace(tx, code="ZZ", raw={"certifiedResults": {"format": "countyPresidentCsv"}})
        self.assertEqual(_select_parser(generic).name, "nativeCountyPresidentCsv")

    def test_all_configured_states_keep_their_parser_identities(self):
        expected = {
            "AK": "nativeAlaskaStatewideSummaryCsv",
            "AL": "nativeCountyPresidentCsv",
            "AR": "nativeArkansasTotalResultsFederalJson",
            "AZ": "nativeArizonaCanvassCountyCsv",
            "CA": "nativeCaliforniaCountyPresidentCsv",
            "CO": "nativeColoradoClarityDetailXml",
            "CT": "nativeConnecticutEmsTownJson",
            "DC": "nativeCountyPresidentCsv",
            "DE": "nativeDelawareOfficialReportHtml",
            "FL": "nativeFloridaDetailHtml",
            "GA": "nativeGeorgiaMediaExportJson",
            "HI": "nativeHawaiiOfficeText",
            "IA": "nativeIowaClarityCountyDetailXmlDirectory",
            "ID": "nativeIdahoCountyPresidentCsv",
            "IL": "nativeIllinoisElectionResultsByOfficeCsvDirectory",
            "IN": "nativeIndianaEnrCountyJson",
            "KS": "nativeKansasPresidentialHouseXlsx",
            "KY": "nativeKentuckyGeneralRecapTextDirectory",
            "LA": "nativeLouisianaSosPrecinctCsvDirectory",
            "MA": "nativeMassachusettsPd43PrecinctCsv",
            "MD": "nativeMarylandPrecinctCsv",
            "ME": "nativeMaineSosCountyTownXlsx",
            "MI": "nativeMichiganMvic",
            "MN": "nativeMinnesotaPrecinctResultsXlsx",
            "MO": "nativeMissouriCountyPresidentCsv",
            "MS": "nativeMississippiElectionRecapCsv",
            "MT": "nativeMontanaPrecinctResultsXlsx",
            "NC": "nativeNorthCarolinaPrecinctResultsZip",
            "ND": "nativeCountyPresidentCsv",
            "NE": "nativeNebraskaCountyPresidentCsv",
            "NH": "nativeNewHampshireTownWardCsv",
            "NJ": "nativeCountyPresidentCsv",
            "NM": "nativeNewMexicoSosMapDataJson",
            "NV": "nativeNevadaStatewideGeneralCsv",
            "NY": "nativeNewYorkCountyPresidentCsv",
            "OH": "nativeOhioOfficialXlsx",
            "OK": "nativeOklahomaOfficialCsvZip",
            "OR": "nativeOregonCountyPresidentCsv",
            "PA": "nativePennsylvaniaBulkCsv",
            "RI": "nativeRhodeIslandBoeCsv",
            "SC": "nativeSouthCarolinaElectionHistoryCsv",
            "SD": "nativeCountyPresidentCsv",
            "TN": "nativeCountyPresidentCsv",
            "TX": "nativeTexasCountyJsonVtdReview",
            "UT": "nativeCountyPresidentCsv",
            "VA": "nativeVirginiaElectionStatsContestCsv",
            "VT": "nativeVermontStaticElectionJson",
            "WA": "nativeWashingtonCsvExports",
            "WI": "nativeWisconsinWardByWardXlsx",
            "WV": "nativeWestVirginiaClarityCountyDetailXmlDirectory",
            "WY": "nativeWyomingSosGeneralZip",
        }
        for state, name in expected.items():
            with self.subTest(state=state):
                config = load_config(f"etl/state-configs/{state.lower()}.json")
                self.assertEqual(_select_parser(config).name, name)

    def test_independent_readers_keep_state_specific_rules(self):
        rows = [{"2": {"V": "1,200"}, "3": {"V": 90}}, {"2": {"V": 8}}]
        self.assertEqual(_connecticut_ems_vote_totals(rows, ["2"]), 1208)
        self.assertEqual(_ky_clean_local("A102 West 1,200 ballots cast"), "A102 West")
        one = {"CountyID": 1, "CandidateID": 2}
        two = {**one, "CountyID": 2}
        self.assertEqual(_new_mexico_unique_rows([one, one, two], "county"), ([one, two], 1))

    def test_lineage_fingerprint_tracks_extracted_reader_bytes(self):
        original = Path.read_bytes
        before = native_parser_digest()

        def changed(path):
            data = original(path)
            return data + b"# new implementation" if path.name == "texas.py" else data

        with patch.object(Path, "read_bytes", changed):
            self.assertNotEqual(native_parser_digest(), before)
        self.assertEqual(native_parser_digest(), before)
