import unittest
from datetime import date, timedelta
from io import StringIO

from scripts.traffic_report import search_console, summarize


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
