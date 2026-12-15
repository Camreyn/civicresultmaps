import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepareWorkspacePage } from "./workspace-page";
import {
  compactComparisonPage,
  makeNationalCountySnapshot,
  nationalCountyComparisonsToCsv,
  type NationalCountyComparisonRow,
} from "../../src/lib/national-county-comparison";

test.beforeEach(prepareWorkspacePage);

test("county coverage reconciles with Compare and links missing years to the right profile evidence", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/readiness/counties");
  const national = page.getByRole("region", { name: "State coverage counts" });
  await expect(national.getByRole("link", { name: "Wisconsin" })).toBeVisible();
  await expect(page.getByText(/Sample data only/)).toBeVisible();
  await expect(page.getByText(/Where to check earlier sources/)).toHaveCount(0);
  await national.getByRole("link", { name: "Wisconsin" }).click();
  const response = await page.request.get("/api/flips?view=compact&from=2012&to=2024&state=WI&direction=all&limit=5000");
  expect(response.ok()).toBe(true);
  const { meta: { coverage: c, dataRevision } } = await response.json();
  const summary = page.getByRole("region", { name: /counties comparable/ });
  await expect(summary).toContainText("Wisconsin · 2012 to 2024 · " + dataRevision);
  await expect(summary).toContainText(c.matchedCanonicalRows + " of " + c.canonicalRegistryRows + " counties comparable");
  await expect(summary.locator("dd")).toHaveText([
    c.missingFromRows, c.missingToRows, c.missingBothRows, c.notComparableRows,
  ].map(String));
  await expect(summary.getByRole("link", { name: /in Compare/ })).toHaveAttribute("href", "/compare?from=2012&to=2024&state=WI");
  const grid = page.getByRole("region", { name: "County coverage matrix" });
  const dane = grid.getByRole("row", { name: /Dane County/ });
  await expect(dane.getByRole("cell")).toHaveCount(4);
  await expect(dane.getByRole("cell").first()).toContainText("No county match");
  await expect(dane.getByRole("cell").last()).toContainText("Available");
  await expect(dane.getByRole("link", { name: /Compare/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const audit = await new AxeBuilder({ page }).include('[aria-label="County coverage matrix"]')
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(audit.violations).toEqual([]);
  await page.getByRole("link", { name: "Next counties" }).click();
  await expect(page).toHaveURL(/state=WI&page=2#county-grid/);
  await expect(dane).toHaveCount(0);
  await page.getByRole("link", { name: "Previous counties" }).click();
  await dane.getByRole("link", { name: "Dane County" }).click();
  await expect(page).toHaveURL(/\/county\/55025#county-coverage/);
  const profile = page.getByRole("region", { name: "Election coverage details" });
  await expect(profile.getByRole("rowheader")).toHaveText(["2012", "2016", "2020", "2024"]);
  await expect(profile.locator('a[href="#result-2024"]')).toHaveText("Available");
  await profile.locator('a[href="#turnout-2012"]').click();
  await expect(page.locator("#turnout-2012")).toBeInViewport();
  await page.getByRole("link", { name: "Check Compare coverage for Wisconsin" }).click();
  await page.getByRole("combobox", { name: "Start year" }).selectOption("2020");
  await page.getByRole("button", { name: "Check coverage" }).click();
  await expect(summary).toContainText("Wisconsin · 2020 to 2024");
  await expect(grid.getByRole("columnheader")).toHaveCount(5);
  await page.waitForLoadState("load");
  await page.goto("/readiness/counties?from=2024&to=2012");
  await expect(page.getByRole("alert").filter({ hasText: "earlier year first" })).toBeVisible();
  await expect(summary).toHaveCount(0);
});

// Synthetic counts; the real seed fallback intentionally has no national history.
const county: NationalCountyComparisonRow = {
  fips: "55025", jurisdictionTag: "county:55025", county: "Dane County", state: "WI",
  confidence: "exact", direction: "blue_to_red", aliases: [], caveat: null,
  from: makeNationalCountySnapshot({
    year: 2020, demVotes: 60, repVotes: 40, totalVotes: 100, otherVotes: 0,
    confidence: "exact", sourceId: "fixture-2020", sourceAuthority: "Test 2020", sourceUrl: "https://example.org/2020.pdf",
    turnout: { ballotsCast: 112, registeredVoters: 140, turnoutPct: 80, denominatorNote: "Registered voters" },
  }),
  to: makeNationalCountySnapshot({
    year: 2024, demVotes: 45, repVotes: 55, totalVotes: 100, otherVotes: 0,
    confidence: "exact", sourceId: "fixture-2024", sourceAuthority: "Test 2024", sourceUrl: "https://example.org/2024.pdf",
  }),
  marginSwingPct: -30, totalVoteChange: 0, totalVoteChangePct: 0,
  turnoutBallotsChange: null, turnoutBallotsChangePct: null,
};

function result(url: URL, rows = [county]) {
  const { searchParams } = url;
  const state = searchParams.get("state");
  const { data, sources } = compactComparisonPage(rows);
  return {
    data,
    meta: {
      sources, dataRevision: "public:9",
      filters: { ...Object.fromEntries(searchParams), state },
      pagination: { hasMore: false, offset: 0, returned: rows.length, total: rows.length },
      summary: {
        matchedCount: rows.length, selectedCount: rows.length, redToBlue: 0,
        blueToRed: rows.filter(row => row.direction === "blue_to_red").length,
        noFlip: rows.filter(row => row.direction === "no_flip").length,
      },
      coverage: { scope: state ?? "US", canonicalRegistryRows: 1, matchedCanonicalRows: 1, missingBothRows: 0,
        missingFromRows: 0, missingToRows: 0, notComparableRows: 0, caveats: [] },
    },
  };
}

test("saved comparisons restore settings, keep names local and notify on a new revision", async ({ page }) => {
  let revision = "public:9";
  await page.route("**/api/flips?*", async route => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.meta.dataRevision = revision;
    return route.fulfill({ response, json: payload });
  });
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.goto("/compare?state=WI&from=2012&to=2020&q=Dane&direction=no_flip&sort=county&order=asc&pageSize=25&fips=55025&pins=55025,01001");
  const panel = page.locator("#pinned-counties");
  const library = panel.getByText(/Saved comparisons \(/);
  await library.click();
  await panel.getByLabel("Comparison name").fill("LocalOnly");
  await panel.getByRole("button", { name: "Save comparison" }).click();
  await panel.getByRole("button", { name: "Rename LocalOnly" }).click();
  await panel.getByLabel("New comparison name").fill("PrivateLabel");
  await panel.getByRole("button", { name: "Save name" }).click();
  const open = panel.getByRole("link", { name: "Open PrivateLabel" });
  const url = new URL(page.url());
  expect(Object.fromEntries(url.searchParams)).toEqual({
    state: "WI", from: "2012", to: "2020", q: "Dane", direction: "no_flip", sort: "county", order: "asc",
    page: "1", pageSize: "25", fips: "55025", pins: "55025,01001",
  });
  await expect(open).toHaveAttribute("href", url.pathname + url.search);
  const stored = () => page.evaluate(() => localStorage.getItem("crm:county-comparisons:v1"));
  expect(JSON.parse((await stored())!)).toEqual([{ name: "PrivateLabel", query: url.search.slice(1), revision }]);
  await page.getByRole("button", { name: "Share view" }).first().click();
  expect(new URL(await page.getByLabel("Text to copy").first().inputValue()).search).toBe(url.search);
  await page.goto("/compare");
  await library.click();
  revision = "public:10";
  await open.click();
  await expect(page).toHaveURL(url.href);
  await expect(panel.getByRole("table")).toContainText("2012 to 2020");
  const notice = panel.getByText(/Data changed since/);
  await expect(notice).toContainText("Saved revision: public:9. Showing live revision: public:10");
  await page.reload();
  await expect(notice).toBeVisible();
  await library.click();
  await panel.getByRole("button", { name: "Update saved revision" }).click();
  await expect(notice).toHaveCount(0);
  expect(JSON.parse((await stored())!)[0].revision).toBe(revision);
  await panel.getByRole("button", { name: "Delete PrivateLabel" }).click();
  await panel.getByRole("button", { name: "Confirm delete" }).click();
  await expect(open).toHaveCount(0);
  expect(await stored()).toBeNull();
});

test("saved comparisons offer a plain live link when storage writes fail", async ({ page }) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "crm:county-comparisons:v1") throw new DOMException("Full", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await page.goto("/compare?state=WI");
  await page.getByText(/Saved comparisons \(/).click();
  await page.getByLabel("Comparison name").fill("NotInLink");
  await page.getByRole("button", { name: "Save comparison" }).click();
  const fallback = page.getByRole("link", { name: "Bookmark this live comparison" });
  await expect(fallback).toHaveAttribute("href", "/compare" + new URL(page.url()).search);
  await expect(page.getByText("Saved comparisons (0)")).toBeVisible();
});

test("saved comparisons never replace a damaged collection on the next save", async ({ page }) => {
  await page.goto("/compare?state=WI");
  await page.getByText(/Saved comparisons \(/).click();
  await page.getByLabel("Comparison name").fill("New view");
  await page.evaluate(() => localStorage.setItem("crm:county-comparisons:v1", "{"));
  await page.getByRole("button", { name: "Save comparison" }).click();
  await expect(page.getByRole("link", { name: "Bookmark this live comparison" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save comparison" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("crm:county-comparisons:v1"))).toBe("{");
});

test("print brief uses the pinned table and CSV without clipping or printing private names", async ({ page }) => {
  const source = "https://example.org/" + "certified-results-".repeat(8) + "2020.pdf";
  await page.route("**/api/flips?*", route => {
    const payload = result(new URL(route.request().url()), [{
      ...county, caveat: "Fixture caveat", from: { ...county.from, sourceUrl: source, sourceLocation: "Sheet 4",
        turnout: { ...county.from.turnout!, sourceUrl: "https://example.org/turnout" } },
    }]);
    Object.assign(payload.meta, {
      pins: { rows: payload.data, gaps: ["55079", "55009", "55133"].map(fips => ({
        fips, county: "Unmatched County", state: "WI", reason: "missing_from",
      })) },
    });
    return route.fulfill({ json: payload });
  });
  await page.goto("/compare?pins=55025,55079,55009,55133");
  const panel = page.locator("#pinned-counties");
  const table = panel.getByRole("table");
  await expect(table).toContainText("30.00 pp toward R");
  const csv = decodeURIComponent((await panel.getByRole("link", { name: "Download pinned CSV" }).getAttribute("href"))!.split(",")[1]);
  for (const value of ["55025", "55079", "55009", "55133", "Fixture caveat", "No county match in 2020", "public:9", "-30", source]) {
    expect(csv).toContain('"' + value + '"');
  }
  await panel.getByText(/Saved comparisons \(/).click();
  await panel.getByLabel("Comparison name").fill("PrivateName");
  await panel.getByRole("button", { name: "Save comparison" }).click();
  await expect(panel.getByRole("link", { name: "Open PrivateName" })).toBeVisible();
  await page.evaluate(() => {
    document.querySelector("#pinned-counties time")!.textContent = "stale";
    window.print = () => window.dispatchEvent(new Event("beforeprint"));
  });
  await panel.getByRole("button", { name: "Print brief" }).click();
  await page.setViewportSize({ width: 690, height: 950 });
  await page.emulateMedia({ media: "print" });
  await expect(panel.locator("time")).toHaveText(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC$/);
  await expect(panel.locator("header")).toContainText("Data revision: public:9");
  await expect(panel.locator("header a")).toHaveAttribute("href", /\/compare\?.*pins=55025%2C55079%2C55009%2C55133$/);
  const sources = panel.getByRole("region", { name: "Sources and caveats" });
  await expect(sources).toContainText("Dane County, WI · 2020 — Test 2020 · Sheet 4");
  await expect(sources.getByRole("link", { name: source })).toBeVisible();
  await expect(sources.getByRole("link", { name: "https://example.org/turnout" })).toBeVisible();
  const visible = await page.locator("body").innerText();
  for (const text of ["Fixture caveat", "No county match in 2020", "30.00 pp toward R", "Registered voters"]) {
    expect(visible).toContain(text);
  }
  expect(visible).not.toMatch(/PrivateName|Share view|How to verify|Download pinned CSV|National Swing/);
  await expect(table.locator('[data-party="R"]')).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveCount(5);
  await expect(panel.getByRole("region", { name: "County comparison details" })).toHaveCSS("overflow", "visible");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(690);
  expect(await panel.locator("th, td, p").evaluateAll(nodes =>
    nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent))).toEqual([]);
  const pdf = await page.pdf({ format: "Letter" });
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
});

test("compact API returns gaps for pins outside search without changing filtered totals", async ({ request }) => {
  const url = "/api/flips?view=compact&from=2020&to=2024&state=MN&q=no-match&pins=";
  const response = await request.get(url + "55025,99999");
  expect(response.ok()).toBe(true);
  const { data, meta } = await response.json();
  expect(data).toEqual([]);
  expect(meta.summary.selectedCount).toBe(0);
  expect(meta.pins.gaps).toMatchObject([
    { fips: "55025", state: "WI", reason: "missing_from" },
    { fips: "99999", reason: "unknown" },
  ]);
  for (const invalid of ["55025,55025", "abc", "01001,01003,01005,01007,01009"]) {
    expect((await request.get(url + invalid)).status()).toBe(400);
  }
});

test("map, search and table pins survive filters, sharing, history and a mobile export", async ({ page }) => {
  test.setTimeout(75_000);
  const second = { ...county, fips: "55079", county: "Milwaukee County", jurisdictionTag: "county:55079",
    direction: "no_flip" as const, marginSwingPct: 0, to: { ...county.from, year: 2024 as const } };
  const all = [county, second];
  await page.route("**/api/flips?*", route => {
    const url = new URL(route.request().url());
    const ids = url.searchParams.get("pins")?.split(",") ?? [];
    const start = Number(url.searchParams.get("from"));
    const rows = start === 2020 ? all : [];
    const payload = result(url, rows.filter(row => !url.searchParams.get("q") || row.fips === "55079"));
    payload.meta.coverage.canonicalRegistryRows = 2;
    payload.meta.coverage.matchedCanonicalRows = rows.length;
    payload.meta.coverage.missingFromRows = 2 - rows.length;
    const compact = compactComparisonPage(rows);
    payload.meta.sources = compact.sources;
    payload.data = compact.data.filter(row => payload.data.some(match => row.fips === match.fips));
    if (ids.length) Object.assign(payload.meta, { pins: {
      rows: compact.data.filter(row => ids.includes(row.fips)),
      gaps: ids.filter(id => !rows.some(row => row.fips === id)).map(fips => ({
        fips, county: all.find(row => row.fips === fips)?.county ?? "Unmatched County", state: "WI", reason: "missing_from",
      })),
    } });
    return route.fulfill({ json: payload });
  });
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.goto("/compare");
  const panel = page.getByRole("region", { name: "Pinned counties" });
  const search = panel.getByRole("searchbox");
  await page.getByRole("button", { name: /FIPS 55025:/ }).press("Enter");
  await page.locator('aside[aria-live="polite"]').getByRole("button", { name: /Pin Dane/ }).click();
  await page.getByRole("button", { name: "Pin Milwaukee County, WI for comparison", exact: true }).press("Enter");
  const table = panel.getByRole("table");
  await expect(table).toContainText("30.00 pp toward R");
  await expect(table).toContainText("No net swing");
  await expect(table).toContainText("60.00%");
  await expect(table.getByRole("link", { name: "Test 2020" }).first()).toHaveAttribute("href", "https://example.org/2020.pdf");
  const proof = table.getByText("How to verify", { exact: true }).first();
  await proof.press("Enter");
  const swing = table.locator("details[open]").getByRole("definition").filter({ hasText: "Later D − R margin" });
  await expect(swing).toBeVisible();
  await expect(swing).toContainText("−10.0000 − (+20.0000) = −30.0000 pp");
  await proof.press("Enter");
  await page.getByLabel("Search county name or FIPS").fill("Milwaukee");
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveAttribute("href", /q=Milwaukee/);
  await expect(table).toContainText("Dane County");
  await search.fill("55133");
  await panel.getByRole("button", { name: /Waukesha County/ }).press("Enter");
  await expect(table).toContainText("No county match in 2020");
  await search.fill("55009");
  await panel.getByRole("button", { name: /Brown County/ }).click();
  await expect(panel).toContainText("4 of 4 pinned");
  await expect(search).toHaveAttribute("readonly", "");
  await expect(page.getByRole("button", { name: "Pin Milwaukee County, WI for comparison", exact: true })).toHaveCount(0);
  await page.getByLabel("Comparison start year").selectOption("2012");
  await expect(table).toContainText("No county match in 2012");
  await expect(table).not.toContainText("30.00 pp toward R");
  await page.goBack();
  await expect(table).toContainText("30.00 pp toward R");
  await page.goForward();
  await expect(table).toContainText("No county match in 2012");
  await page.goBack();
  await expect(table).toContainText("30.00 pp toward R");
  await page.getByRole("button", { name: "Share view" }).click();
  const link = new URL(await page.getByLabel("Text to copy").inputValue());
  expect(link.searchParams.get("pins")).toBe("55025,55079,55133,55009");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(link.href);
  await expect(table.getByRole("link", { name: /Dane County/ })).toBeVisible();
  const scroller = panel.getByRole("region", { name: "County comparison details" });
  expect(await scroller.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  const audit = await new AxeBuilder({ page }).include('[aria-label="Pinned counties"]')
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(audit.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const download = page.waitForEvent("download");
  await panel.getByRole("link", { name: "Download pinned CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  const lines = csv.trim().split("\r\n");
  expect(lines.slice(1).map(row => row.split('"')[1])).toEqual(["55025", "55079", "55133", "55009"]);
  expect(lines[1]).toContain('"-30"');
  expect(lines[3]).toContain("No county match in 2020");
  await panel.getByRole("button", { name: /Remove Milwaukee/ }).click();
  await expect(panel).toContainText("3 of 4 pinned");
  await page.goBack();
  await expect(panel).toContainText("4 of 4 pinned");
  await table.getByRole("link", { name: /Dane County/ }).click();
  await page.getByRole("link", { name: "Back to comparison" }).first().click();
  await expect(table).toContainText("Dane County");
  await expect(panel).toContainText("4 of 4 pinned");
});

test("Compare accepts the application API and exports the same filtered row count", async ({ page }) => {
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === "/api/flips"),
    page.goto("/compare?state=WI&direction=no_flip"),
  ]);
  expect(response.ok()).toBe(true);
  const { data, meta } = await response.json();
  expect(meta.dataRevision).toBe("seed-data");
  expect(meta.sources).toEqual([]);
  expect(meta.filters).toMatchObject({ state: "WI", direction: "no_flip", view: "compact" });
  const summary = page.getByRole("region", { name: "Comparison summary" });
  await expect(summary.locator("strong").first()).toHaveText(meta.summary.matchedCount.toLocaleString("en-US"));
  const link = page.getByRole("link", { name: "Export CSV" });
  await expect(link).toHaveAttribute("href", /direction=no_flip.*state=WI.*format=csv/);
  const csv = await page.request.get((await link.getAttribute("href"))!);
  expect(csv.ok()).toBe(true);
  expect(csv.headers()["x-total-count"]).toBe(String(data.length));
  const downloadEvent = page.waitForEvent("download");
  await link.click();
  const exported = await readFile(await (await downloadEvent).path(), "utf8");
  expect(exported).toEqual(await csv.text());
  expect(exported.split("\r\n")[0]).toContain("from_ballots_cast");
});

test("Compare distinguishes loading, unavailable, retry and an evaluated zero", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let attempts = 0;
  await page.route("**/api/flips?*", async route => {
    if (++attempts === 1) {
      await pending;
      await route.fulfill({ status: 503, json: { error: { message: "Unavailable" } } });
    } else {
      await route.fulfill({ json: result(new URL(route.request().url()), []) });
    }
  });
  await page.goto("/compare");
  const summary = page.getByRole("region", { name: "Comparison summary" });
  await expect(summary.locator("strong")).toHaveText(Array(5).fill("Loading…"));
  await expect(page.getByText(/of 0 loaded rows/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  release();
  await expect(summary.locator("strong")).toHaveText(Array(5).fill("Unavailable"));
  await expect(page.getByText(/No comparable county rows/)).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(summary.locator("strong")).toHaveText(Array(5).fill("0"));
  await expect(page.getByText(/No comparable county rows/)).toBeVisible();
});

test("Compare keeps table, selected map county, summary and CSV on the same filters", async ({ page }) => {
  test.setTimeout(60_000);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/flips?*", async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("format") === "csv") {
      await route.fulfill({
        contentType: "text/csv",
        headers: { "Content-Disposition": "attachment; filename=fixture.csv" },
        body: nationalCountyComparisonsToCsv([county]),
      });
      return;
    }
    if (url.searchParams.get("q") === "Dane") await pending;
    if (url.searchParams.has("q") && url.searchParams.get("q") !== "Dane") {
      await route.fulfill({ json: result(url, []) });
    } else {
      await route.fulfill({ json: result(url) });
    }
  });
  await page.goto("/compare?state=WI&fips=55025");
  const table = page.locator("tbody");
  const detail = page.locator('aside[aria-live="polite"]');
  const summary = page.getByRole("region", { name: "Comparison summary" });
  const download = page.getByRole("link", { name: "Export CSV" });
  const map = page.getByRole("button", { name: /FIPS 55025:/ });
  await expect(map).toHaveAccessibleName(/Blue → red, R \+30.00 pp swing/);
  await expect(summary.locator("strong")).toHaveText(["1", "0", "1", "0", "0"]);
  await expect(detail).toContainText("Dane County");
  await expect(detail.getByText("100 votes")).toHaveCount(2);
  await expect(table).toContainText("R +30.00 pp swing");
  await expect(table).toContainText("Ballots cast: 112");
  await expect(table).toContainText("Ballots cast: Unavailable");
  await expect(table).toContainText("Ballot change unavailable");
  await expect(table).toContainText("0.0% vs. 2020");
  await expect(table).not.toContainText("−0.0%");
  await expect(download).toHaveAttribute("href", /state=WI.*format=csv/);

  // Chromium native downloads bypass page.route. Exercise the routed CSV
  // via the actual link here; the unmocked test above checks the download.
  const csv = await download.evaluate(async link => (await fetch(link.getAttribute("href")!)).text());
  expect(csv).toEqual(nationalCountyComparisonsToCsv([county]));
  const [headers, values] = csv.split("\r\n").map(line => line.split(","));
  const column = (name: string) => values[headers.indexOf(name)];
  expect(column("fips")).toBe(county.fips);
  expect(column("margin_swing_pct")).toBe("-30");
  expect(column("from_ballots_cast")).toBe("112");
  expect(column("to_ballots_cast")).toBe("");
  await expect(table).toContainText("Total presidential votes: " + column("from_total_votes"));
  await expect(table).toContainText("Total presidential votes: " + column("to_total_votes"));

  const search = page.getByLabel("Search county name or FIPS");
  const first = page.waitForRequest(request => request.url().includes("/api/flips?") && request.url().includes("q=Dane"));
  await search.fill("Dane");
  await expect(table.locator("tr")).toHaveCount(0);
  await expect(download).toHaveCount(0);
  await expect(detail).not.toContainText("Dane County");
  await expect(map).toHaveCount(0);
  await expect(summary.locator("strong")).toHaveText(Array(5).fill("Loading…"));
  await first;
  await search.fill("no match");
  await expect(download).toHaveAttribute("href", /q=no\+match/);
  release();
  await expect(summary.locator("strong")).toHaveText(Array(5).fill("0"));
  await expect(table).not.toContainText("Dane County");
  await expect(map).toHaveAccessibleName(/no comparison row/);
  await expect(page).not.toHaveURL(/fips=/);
});

test("geometry failure and retry leave the current comparison and download available", async ({ page }) => {
  const tied: NationalCountyComparisonRow = {
    ...county, direction: "no_flip", marginSwingPct: -10,
    from: makeNationalCountySnapshot({
      year: 2020, demVotes: 50, repVotes: 50, totalVotes: 100, otherVotes: 0,
      confidence: "exact", sourceId: "fixture-2020", sourceAuthority: "Test 2020", sourceUrl: "https://example.org/2020.pdf",
    }),
  };
  let dataRequests = 0;
  await page.route("**/api/flips?*", route => {
    dataRequests++;
    return route.fulfill({ json: result(new URL(route.request().url()), [tied]) });
  });
  await page.route("**/data/national-counties.geojson", route => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto("/compare?state=WI&fips=55025");
  await expect(page.getByRole("alert").filter({ hasText: "Map unavailable" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "State", exact: true })).toHaveValue("WI");
  await expect(page.locator("tbody")).toContainText("Dane County");
  await expect(page.getByRole("link", { name: "Export CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Retry map" }).click();
  await expect(page.getByRole("button", { name: /FIPS 55025:/ })).toHaveAccessibleName(/Tie in 2020/);
  await expect(page.locator("tbody")).toContainText("Tie in 2020");
  expect(dataRequests).toBe(1);
});

test("county profile restores the Compare selection and filter context even without a match", async ({ page }) => {
  await page.goto("/compare?from=2016&to=2020&state=WI&direction=no_flip&sort=county&order=asc&pageSize=25&q=Dane&fips=55025");
  await page.getByRole("link", { name: "Open county profile" }).click();
  await expect(page).toHaveURL(/\/county\/55025\?/);
  await page.getByRole("link", { name: "Back to comparison" }).first().click();
  await expect(page.getByLabel("Search county name or FIPS")).toHaveValue("Dane");
  await expect(page.locator('aside[aria-live="polite"]')).toContainText("FIPS 55025");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({
    fips: "55025", state: "WI", from: "2016", to: "2020", direction: "no_flip",
    sort: "county", order: "asc", pageSize: "25", q: "Dane",
  });
});

test("How to verify shows the actual swing, recorded turnout and separate sources on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const turnout = { ballotsCast: 112, registeredVoters: 140, turnoutPct: 80, denominatorNote: "Active voters",
    warningRequired: false, level: "county", sourceUrl: "https://example.org/turnout.pdf" };
  const row = { ...county, from: { ...county.from, sourceLocation: "Page 8 · Row 17", turnout },
    to: { ...county.to, turnout: { ...turnout, ballotsCast: 105, turnoutPct: 75 } } };
  await page.route("**/api/flips?*", route => route.fulfill({ json: result(new URL(route.request().url()), [row]) }));
  await page.goto("/compare?from=2020&to=2024&state=WI&fips=55025");
  const detail = page.locator('aside[aria-live="polite"]');
  await detail.getByText("How to verify", { exact: true }).press("Enter");
  await expect(detail.getByText("Swing · 30.00 pp toward R", { exact: true })).toBeVisible();
  for (const text of ["−10.0000 − (+20.0000) = −30.0000 pp", "75% − 80% ≈ −5.00 pp",
    "60 ÷ 100 × 100 ≈ 60.0000%", "112 ÷ 140 × 100 ≈ 80.00%", "Active voters", "Page 8 · Row 17"]) {
    await expect(detail.getByText(text).first()).toBeVisible();
  }
  for (const year of [2020, 2024]) {
    await expect(detail.getByRole("link", { name: year + " · Open original document" }))
      .toHaveAttribute("href", "https://example.org/" + year + ".pdf");
    await expect(detail.getByRole("link", { name: year + " · Open turnout document" }))
      .toHaveAttribute("href", turnout.sourceUrl);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const audit = await new AxeBuilder({ page }).include('aside[aria-live="polite"] details[open]')
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(audit.violations).toEqual([]);
});

test("Compare citation preserves both original documents and the selected filtered view", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.route("**/api/flips?*", route => route.fulfill({ json: result(new URL(route.request().url())) }));
  await page.goto("/compare?from=2020&to=2024&state=WI&fips=55025&sort=county&q=Dane&extra=ignored");
  await page.getByRole("button", { name: "Copy citation" }).click();
  const field = page.getByLabel("Text to copy");
  await expect(field).toBeVisible();
  const citation = await field.inputValue();
  for (const year of [2020, 2024]) {
    expect(citation).toContain(year + " President");
    expect(citation).toContain("Test " + year);
    expect(citation).toContain("https://example.org/" + year + ".pdf");
  }
  expect(citation).toContain("Data revision: public:9");
  const url = new URL(citation.split("View: ")[1]);
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    state: "WI", fips: "55025", from: "2020", to: "2024", sort: "county", q: "Dane",
  });
  expect(url.searchParams.has("extra")).toBe(false);
  await page.goto(url.href);
  await expect(page.locator('aside[aria-live="polite"]')).toContainText("Dane County");
});

test("Compare retains a 2012 selection and separates missing records from non-comparable results", async ({ page }) => {
  const early = { ...county, from: makeNationalCountySnapshot({
    year: 2012, demVotes: 60, repVotes: 40, totalVotes: 100, otherVotes: 0,
    confidence: "exact", sourceId: "fixture-2012", sourceAuthority: "Test 2012", sourceUrl: "https://example.org/2012.pdf",
  }) };
  await page.route("**/api/flips?*", route => {
    const payload = result(new URL(route.request().url()), [early]);
    Object.assign(payload.meta.coverage, {
      canonicalRegistryRows: 5, missingFromRows: 1, missingToRows: 1, missingBothRows: 1, notComparableRows: 1,
    });
    return route.fulfill({ json: payload });
  });
  await page.goto("/compare?state=WI&from=2012&to=2024&fips=55025");
  await expect(page.getByLabel("Comparison start year")).toHaveValue("2012");
  await expect(page.getByText(/No matched county record for 2012 only: 1/)).toContainText("Both years present but not comparable: 1");
  await expect(page.getByRole("table").getByText(/Barack Obama:/)).toBeVisible();
  await expect(page.getByRole("table").getByText(/Mitt Romney:/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveAttribute("href", /from=2012.*to=2024/);
});
