"""Read-only CivicResultMaps traffic report. No per-visitor exports or tracking IDs."""
import argparse
import csv
import json
import math
import os
import statistics
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode


def fetch_days(start, end, project, series):
    kind, where = series
    params = dict(projectId=project, since=f"{start}T00:00:00Z", until=f"{end}T23:59:59.999Z",
                  by="day", limit=100)
    if where:
        params["filter"] = where
    url = f"/v1/query/web-analytics/{kind}/aggregate?" + urlencode(params)
    # On Windows keep the query string out of cmd.exe and its shell metacharacters.
    args = ["npx", "--no-install", "vercel", "api", url, "--method", "GET", "--scope",
            "camreyn-s-projects", "--non-interactive", "--raw"]
    if os.name == "nt":
        args = ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                "npx --no-install vercel api $env:CRM_QUERY --method GET --scope camreyn-s-projects "
                "--non-interactive --raw; exit $LASTEXITCODE"]
    result = subprocess.run(args, check=True, env={**os.environ, "CRM_QUERY": url},
                            capture_output=True, text=True, timeout=90)
    response = json.loads(result.stdout)
    rows = {}
    for row in response["data"]:
        day = date.fromisoformat(row["timestamp"][:10])
        if day in rows or day < start or day > end:
            raise ValueError(f"Unexpected analytics bucket {day}")
        rows[day] = row
    return rows


def summarize(rows):
    threshold = max(500, 3 * statistics.median(row["views"] for row in rows))
    # Screen unusual *days*, not individuals. A viral link can also lose its referrer.
    def suspect(row):
        return row["views"] >= threshold and row["unattributed"] >= 0.90 * row["views"]

    def totals(group):
        return {"days": len(group), **{key: sum(r[key] for r in group) for key in rows[0] if key != "date"}}

    flagged = [row for row in rows if suspect(row)]
    return {
        "raw": totals(rows), "suspectedAutomationDays": totals(flagged),
        "otherDays": totals([r for r in rows if not suspect(r)]),
        "flaggedDates": flagged, "minimumDailyViews": math.ceil(threshold),
        "latestSevenDays": totals(rows[-7:]), "previousSevenDays": totals(rows[-14:-7]),
        "interpretation": "UTC; visitor-days, not people. Flagged days include ordinary traffic. "
                          "Other days may contain automation. Missing referrers alone are not bots.",
    }


def audience(project, dates):
    filters = {
        "all": ("visits", ""),
        "unknown": ("visits", "referrerHostname eq ''"),
        "us": ("visits", "country eq 'US'"),
        "google": ("visits", "country eq 'US' and referrerHostname eq 'google.com'"),
        "loads": ("events", "eventName eq 'state_loaded'"),
        "actions": ("events", "eventName eq 'explorer_action'"),
    }
    with ThreadPoolExecutor(max_workers=3) as pool:
        runs = {key: pool.submit(fetch_days, dates[0], dates[-1], project, series)
                for key, series in filters.items()}
        data = {key: run.result() for key, run in runs.items()}
    rows = []
    for day in dates:
        # A missing baseline is not zero traffic. Filtered series may omit empty buckets.
        baseline = data["all"][day]
        def value(series, key):
            return data[series][day][key] if day in data[series] else 0
        rows.append(dict(date=day.isoformat(), visitorDays=baseline["visitors"], views=baseline["pageviews"],
                         unattributed=value("unknown", "pageviews"), usVisitorDays=value("us", "visitors"),
                         usGoogleVisitorDays=value("google", "visitors"), workspaceLoads=value("loads", "count"),
                         explorerActions=value("actions", "count")))
    return summarize(rows)


def search_console(stream, dates):
    """Google Search Console Performance > Search results > Export > Chart.csv."""
    daily = {}
    for row in csv.DictReader(stream):
        day = date.fromisoformat(row["Date"])
        if day in daily:
            raise ValueError("Expected a single Search Console chart row per date")
        clicks, impressions = int(row["Clicks"]), int(row["Impressions"])
        position = float(row["Position"]) if impressions else None
        if clicks < 0 or impressions < 0 or (impressions and not math.isfinite(position)):
            raise ValueError("Invalid Search Console chart metrics")
        daily[day] = (clicks, impressions, position)

    def week(days):
        missing = [day.isoformat() for day in days if day not in daily]
        if missing:
            return {"missingDates": missing}
        clicks = sum(daily[day][0] for day in days)
        impressions = sum(daily[day][1] for day in days)
        rank = sum(daily[day][1] * (daily[day][2] or 0) for day in days)
        return dict(clicks=clicks, impressions=impressions,
                    ctrPercent=round(100 * clicks / impressions, 2) if impressions else None,
                    approximatePosition=round(rank / impressions, 2) if impressions else None)
    return {"latestSevenDays": week(dates[-7:]), "previousSevenDays": week(dates[-14:-7])}


if __name__ == "__main__":
    today = datetime.now(timezone.utc).date()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--end", type=date.fromisoformat, default=today - timedelta(days=1))
    parser.add_argument("--link", type=Path, default=Path(".vercel/project.json"))
    parser.add_argument("--search-console", type=Path, help="Local US Web search Chart.csv export")
    args = parser.parse_args()
    if args.end >= today:
        parser.error("Use the last complete UTC day or earlier.")
    link = json.loads(args.link.read_text(encoding="utf-8"))
    if link.get("projectName") != "civicresultmaps" or not link.get("projectId", "").startswith("prj_"):
        parser.error("Expected a linked civicresultmaps project.")
    dates = [args.end - timedelta(days=i) for i in reversed(range(30))]
    report = audience(link["projectId"], dates)
    report.update(start=str(dates[0]), end=str(args.end), searchConsole=None)
    if args.search_console:
        with args.search_console.open(encoding="utf-8-sig", newline="") as stream:
            report["searchConsole"] = search_console(stream, dates)
    print(json.dumps(report, indent=2, allow_nan=False))
