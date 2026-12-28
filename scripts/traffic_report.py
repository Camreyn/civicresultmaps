"""Read-only CivicResultMaps traffic report. No per-visitor exports or tracking IDs."""
import argparse
import csv
import json
import math
import os
import re
import statistics
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit


BREAKDOWN_DIMENSIONS = ("route", "deviceType", "referrerHostname")
EXPLORER_ACTION_VERBS = (
    "county_map_open", "county_select", "state_change", "layer_change",
    "precinct_select", "comparison_pin", "comparison_year_change", "source_open",
    "download", "county_share", "neighbor_compare", "embed_copy",
)
_SAFE_LABEL = re.compile(r"[^\w./:@()\[\]\- ]", re.UNICODE)


def fetch_aggregate(start, end, project, kind, *, by, where=""):
    params = dict(projectId=project, since=f"{start}T00:00:00Z", until=f"{end}T23:59:59.999Z",
                  by=by, limit=100)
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
    if not isinstance(response.get("data"), list):
        raise ValueError("Vercel aggregate response is missing data rows")
    return response["data"]


def fetch_days(start, end, project, series):
    kind, where = series
    data = fetch_aggregate(start, end, project, kind, by="day", where=where)
    rows = {}
    for row in data:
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


def _safe_label(value, fallback):
    """Keep aggregate labels useful without echoing URLs, query strings, or control text."""
    if value is None:
        return fallback
    text = str(value).strip()
    if not text:
        return fallback
    text = text.split("?", 1)[0].split("#", 1)[0]
    text = _SAFE_LABEL.sub("", text)
    return text[:200] or fallback


def _safe_route(value):
    text = _safe_label(value, "(unknown)")
    if text.startswith(("http://", "https://")):
        text = urlsplit(text).path or "/"
    return text if text.startswith(("/", "(")) else f"/{text}"


def _safe_hostname(value):
    if value is None or not str(value).strip():
        return "(direct)"
    text = str(value).strip()
    # Vercel returns a hostname, but parsing a scheme-bearing value keeps a
    # malformed or fixture value from reintroducing a path or query string.
    parsed = urlsplit(text if "://" in text else f"//{text}")
    hostname = parsed.hostname
    if not hostname:
        return "(unknown)"
    return _safe_label(hostname.lower().rstrip("."), "(unknown)")


def _metric(row, key):
    value = row.get(key)
    if isinstance(value, bool):
        return None
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if number >= 0 else None


def _visit_rows(rows, dimension):
    buckets = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        if dimension == "route":
            label = _safe_route(row.get(dimension))
        elif dimension == "referrerHostname":
            label = _safe_hostname(row.get(dimension))
        else:
            label = _safe_label(row.get(dimension), "(unknown)")
        bucket = buckets.setdefault(label, {})
        for key in ("visitors", "pageviews"):
            value = _metric(row, key)
            if value is not None:
                bucket[key] = bucket.get(key, 0) + value

    normalized = []
    for label, metrics in buckets.items():
        if not metrics:
            continue
        normalized.append({dimension: label, **metrics})
    return sorted(normalized, key=lambda row: (
        -row.get("pageviews", row.get("visitors", 0)),
        -row.get("visitors", 0),
        row[dimension],
    ))


def _action_rows(rows):
    counts = {}
    visitors = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        action = row.get("eventData/action", row.get("action"))
        if action not in EXPLORER_ACTION_VERBS:
            continue
        count = _metric(row, "count")
        if count is None:
            continue
        counts[action] = counts.get(action, 0) + count
        visitor_count = _metric(row, "visitors")
        if visitor_count is not None:
            visitors[action] = visitors.get(action, 0) + visitor_count

    normalized = []
    for action in EXPLORER_ACTION_VERBS:
        row = {"action": action, "count": counts.get(action, 0),
               "observed": action in counts}
        if action in visitors:
            row["visitors"] = visitors[action]
        normalized.append(row)
    return normalized


def _breakdown_result(rows, dimension, *, is_action=False):
    if not rows:
        return {
            "status": "missing",
            "rows": [],
            "message": "No aggregate rows returned; this is not a zero-usage assertion.",
        }
    return {
        "status": "ok",
        "rows": _action_rows(rows) if is_action else _visit_rows(rows, dimension),
    }


def _breakdown_error():
    # Do not echo CLI arguments, URLs, project identifiers, or stderr into a
    # report that may be copied into a public issue or review note.
    return {
        "status": "error",
        "rows": [],
        "message": "Aggregate query failed; verify the Vercel CLI and project link.",
    }


def weekly_breakdowns(project, dates, fetcher=None):
    """Return sanitized aggregate dimensions for the two complete UTC weeks."""
    if len(dates) < 14:
        raise ValueError("At least 14 complete UTC dates are required for weekly breakdowns")
    fetcher = fetcher or fetch_aggregate
    periods = {
        "latestSevenDays": dates[-7:],
        "previousSevenDays": dates[-14:-7],
    }
    queries = {}
    for period_name, period_dates in periods.items():
        start, end = period_dates[0], period_dates[-1]
        for dimension in BREAKDOWN_DIMENSIONS:
            queries[(period_name, dimension)] = (start, end, "visits", dimension, "")
        queries[(period_name, "explorerActions")] = (
            start, end, "events", "eventData/action", "eventName eq 'explorer_action'",
        )

    def run(item):
        period_name, dimension = item
        start, end, kind, by, where = queries[item]
        try:
            rows = fetcher(start, end, project, kind, by=by, where=where)
            result = _breakdown_result(rows, dimension, is_action=dimension == "explorerActions")
        except Exception:
            result = _breakdown_error()
        return period_name, dimension, {
            "start": start.isoformat(), "end": end.isoformat(), **result,
        }

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(run, queries))
    breakdowns = {period_name: {} for period_name in periods}
    for period_name, dimension, result in results:
        breakdowns[period_name][dimension] = result
    return breakdowns


def _unavailable_report(dates, status, message):
    """Keep an unavailable baseline explicit without exposing CLI/URL details."""
    return {
        "status": status,
        "start": dates[0].isoformat(),
        "end": dates[-1].isoformat(),
        "raw": None,
        "suspectedAutomationDays": None,
        "otherDays": None,
        "flaggedDates": None,
        "minimumDailyViews": None,
        "latestSevenDays": None,
        "previousSevenDays": None,
        "message": message,
        "interpretation": "No traffic totals were calculated because the daily baseline was unavailable; "
                          "this is not a zero-usage assertion.",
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
    try:
        with ThreadPoolExecutor(max_workers=3) as pool:
            runs = {key: pool.submit(fetch_days, dates[0], dates[-1], project, series)
                    for key, series in filters.items()}
            data = {key: run.result() for key, run in runs.items()}
    except Exception:
        return _unavailable_report(
            dates, "error", "Daily baseline aggregate query failed; verify the Vercel CLI and project link.",
        )
    missing_baseline = [day.isoformat() for day in dates if day not in data["all"]]
    if missing_baseline:
        return _unavailable_report(
            dates, "missing", "Daily baseline aggregate is missing complete UTC dates; no totals were calculated.",
        )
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
    report = summarize(rows)
    report["weeklyBreakdowns"] = weekly_breakdowns(project, dates)
    return report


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
