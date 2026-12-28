import unittest
from datetime import date, timedelta
from io import StringIO
from unittest.mock import patch

from scripts.traffic_report import audience, search_console, summarize, weekly_breakdowns


class TrafficReportTests(unittest.TestCase):
    def test_flags_whole_days_without_discarding_referrals_or_claiming_bot_counts(self):
        rows = [dict(date=str(i), views=100, unattributed=100, usGoogleVisitorDays=0)
                for i in range(27)]
        rows += [dict(date="27", views=800, unattributed=719, usGoogleVisitorDays=40),
                 dict(date="28", views=800, unattributed=720, usGoogleVisitorDays=20),
                 dict(date="29", views=499, unattributed=499, usGoogleVisitorDays=0)]
        report = summarize(rows)
        self.assertEqual(report["flaggedDates"], [rows[28]])
        self.assertEqual(report["raw"]["usGoogleVisitorDays"], 60)
        for key, total in report["raw"].items():
            self.assertEqual(total, report["suspectedAutomationDays"][key] + report["otherDays"][key])

    def test_chart_weighs_position_by_impressions_and_marks_missing_days(self):
        dates = [date(2026, 1, 1) + timedelta(days=i) for i in range(14)]
        header = "Date,Clicks,Impressions,CTR,Position\n"
        chart = header + "".join(f"{d},1,10,10%,2\n" for d in dates[-7:-1])
        chart += f"{dates[-1]},6,60,10%,10\n"
        result = search_console(StringIO(chart), dates)
        self.assertEqual(result["latestSevenDays"], dict(clicks=12, impressions=120,
                                                          ctrPercent=10, approximatePosition=6))
        self.assertEqual(len(result["previousSevenDays"]["missingDates"]), 7)
        with self.assertRaises(ValueError):
            search_console(StringIO(chart + f"{dates[-1]},6,60,10%,10\n"), dates)

    def test_weekly_breakdowns_sanitize_visit_labels_and_preserve_action_verbs(self):
        dates = [date(2026, 1, 1) + timedelta(days=i) for i in range(14)]
        calls = []

        def fetcher(start, end, project, kind, *, by, where):
            calls.append((start, end, project, kind, by, where))
            if kind == "events":
                return [{"eventData/action": "county_share", "count": 4, "visitors": 3},
                        {"eventData/action": "download", "count": 2, "visitors": 2}]
            if by == "route":
                return [{"route": "/states/[state]?state=WI&fips=55025", "pageviews": 5, "visitors": 4}]
            if by == "deviceType":
                return [{"deviceType": "desktop", "pageviews": 5, "visitors": 4}]
            return [{"referrerHostname": "https://Google.com/path?q=secret", "pageviews": 5,
                     "visitors": 4}, {"referrerHostname": "", "pageviews": 1, "visitors": 1}]

        result = weekly_breakdowns("prj_test", dates, fetcher)
        self.assertEqual(set(result), {"latestSevenDays", "previousSevenDays"})
        self.assertEqual(result["latestSevenDays"]["route"]["status"], "ok")
        self.assertEqual(result["latestSevenDays"]["route"]["rows"],
                         [{"route": "/states/[state]", "pageviews": 5, "visitors": 4}])
        self.assertEqual(result["latestSevenDays"]["referrerHostname"]["rows"][0]["referrerHostname"],
                         "google.com")
        actions = result["latestSevenDays"]["explorerActions"]["rows"]
        self.assertEqual(next(row for row in actions if row["action"] == "county_share"),
                         {"action": "county_share", "count": 4, "observed": True, "visitors": 3})
        self.assertEqual(next(row for row in actions if row["action"] == "neighbor_compare"),
                         {"action": "neighbor_compare", "count": 0, "observed": False})
        self.assertTrue(all("?" not in str(row) and "#" not in str(row) for row in result.values()))
        self.assertEqual(len(calls), 8)
        self.assertIn((dates[-7], dates[-1], "prj_test", "events", "eventData/action",
                       "eventName eq 'explorer_action'"), calls)

    def test_weekly_breakdowns_report_missing_and_error_without_zero_usage_claim(self):
        dates = [date(2026, 1, 1) + timedelta(days=i) for i in range(14)]

        def fetcher(start, end, project, kind, *, by, where):
            if by == "route":
                raise RuntimeError("private CLI details must not reach the report")
            return []

        result = weekly_breakdowns("prj_test", dates, fetcher)
        self.assertEqual(result["latestSevenDays"]["route"], {
            "start": "2026-01-08", "end": "2026-01-14", "status": "error", "rows": [],
            "message": "Aggregate query failed; verify the Vercel CLI and project link.",
        })
        self.assertEqual(result["latestSevenDays"]["deviceType"]["status"], "missing")
        self.assertIn("not a zero-usage assertion", result["latestSevenDays"]["deviceType"]["message"])
        self.assertEqual(result["latestSevenDays"]["explorerActions"]["rows"], [])

    def test_unavailable_daily_baseline_is_not_reported_as_zero(self):
        dates = [date(2026, 1, 1) + timedelta(days=i) for i in range(30)]
        with patch("scripts.traffic_report.fetch_days", return_value={}):
            result = audience("prj_test", dates)
        self.assertEqual(result["status"], "missing")
        self.assertIsNone(result["raw"])
        self.assertIsNone(result["flaggedDates"])
        self.assertIn("no totals were calculated", result["message"])
        self.assertNotIn("prj_test", str(result))
