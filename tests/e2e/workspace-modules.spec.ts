import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import AxeBuilder from "@axe-core/playwright";
import type { ResultRow } from "../../src/lib/types";
import { measureWorkspaceLoad, workspaceBudget } from "./workspace-budget";
import { prepareWorkspacePage } from "./workspace-page";

test.beforeEach(prepareWorkspacePage);

async function openMap(page: Page, query = "", useAlternateName = false) {
  await page.route("**/wi-counties.geojson", route => route.fulfill({ json: {
    type: "FeatureCollection",
    features: ["Dane", "Waukesha"].map((NAME, i) => ({
      type: "Feature", properties: useAlternateName && !i ? { NAME: "Alternate label", GEOID: "55025" } : { NAME },
      geometry: { type: "Polygon", coordinates: [[[i, 0], [i + 1, 0], [i + 1, 1], [i, 1], [i, 0]]] },
    })),
  } }));
  await page.goto("/?state=WI&year=2024&tab=map" + query);
  // The table is server-rendered. The county SVG appears only after hydration.
  await expect(page.locator('[data-tour="county-map"]')).toBeVisible({ timeout: 15000 });
}

async function mockClipboard(page: Page, unavailable = false) {
  await page.addInitScript(denied => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      async writeText(text: string) {
        if (denied) throw new Error("Denied");
        document.documentElement.dataset.copied = text;
      },
    } });
  }, unavailable);
}

test("a map citation and result link follow the pin, not stale or unrelated URL fields", async ({ page }) => {
  await mockClipboard(page);
  await openMap(page, "&mode=margin&fips=55025&extra=unrelated");
  const drawer = page.getByLabel("Selected jurisdiction details");
  await drawer.getByRole("button", { name: "Copy citation" }).click();
  await expect(drawer.getByText("Citation copied.")).toBeVisible();
  const citation = await page.locator("html").getAttribute("data-copied");
  for (const value of ["Dane, WI (FIPS 55025)", "2024 President", "Total votes: 401,667",
    "Harris: 268,412", "Wisconsin Elections Commission", "https://elections.wi.gov/", "seed-data (sample data)"]) {
    expect(citation).toContain(value);
  }
  expect(citation).not.toContain("unrelated");
  await drawer.getByText("How to verify", { exact: true }).click();
  await expect(drawer.getByText(/268,412 ÷ 401,667 × 100/)).toBeVisible();
  await expect(drawer.getByRole("link", { name: /Open original document/ })).toHaveAttribute("href", /^https:\/\/elections\.wi\.gov\//);
  await page.locator('[data-crm-map-jurisdiction="WI-WAUKESHA"]').press("Enter");
  await expect(drawer.getByText("Citation copied.")).toHaveCount(0);
  await drawer.getByRole("button", { name: "Copy result link" }).click();
  await expect(drawer.getByText("Link copied.")).toBeVisible();
  const url = new URL((await page.locator("html").getAttribute("data-copied"))!);
  expect(Object.fromEntries(url.searchParams)).toEqual({ tab: "map", mode: "margin", year: "2024", state: "WI", fips: "55133" });
  await page.goto(url.href);
  await expect(page.getByLabel("Workspace geography", { exact: true })).toHaveValue("55133");
  await expect(page.getByLabel("Workspace map layer", { exact: true })).toHaveValue("margin");
  await expect(drawer.getByRole("heading", { name: "Waukesha" })).toBeVisible();
});

test("tab and state transitions preserve the document and restore map context on Back", async ({ page }) => {
  const documents: string[] = [];
  page.on("request", request => {
    if (request.resourceType() === "document" && request.frame() === page.mainFrame()) documents.push(request.url());
  });
  await openMap(page, "&mode=margin&fips=55025");
  const geography = page.getByLabel("Workspace geography", { exact: true });
  const layer = page.getByLabel("Workspace map layer", { exact: true });
  await expect(geography).toHaveValue("55025");
  await page.getByRole("tab", { name: "History", exact: true }).click();
  await expect(page.getByText("No historical baseline rows loaded for Wisconsin")).toBeVisible();
  await expect(page).not.toHaveURL(/mode=|fips=/);
  await expect(layer.locator('option[value="method"]')).toBeEnabled();
  await page.goBack();
  await expect(geography).toHaveValue("55025");
  await expect(layer).toHaveValue("margin");
  await expect(page.getByRole("tab", { name: "Map", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Historical Baselines" })).toBeVisible();
  await layer.selectOption("method");
  await expect(page.locator('[data-tour="vote-method-layer"]')).toBeVisible();
  await page.getByLabel("Workspace state", { exact: true }).selectOption("MN");
  await expect(page.getByRole("region", { name: "MN county results table" })).toContainText("Hennepin");
  await expect(geography).toHaveValue("");
  await expect(layer).toHaveValue("method");
  expect(documents).toHaveLength(1);
});

test("an unavailable equipment deep link falls back without requesting a second geometry", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/*equipment-areas.geojson", route => {
    requests.push(route.request().url());
    return route.fulfill({ json: { features: [] } });
  });
  await openMap(page, "&mode=equipment");
  await expect(page.getByLabel("Workspace map layer", { exact: true })).toHaveValue("winner");
  await expect(page).toHaveURL(/mode=winner/);
  expect(requests).toEqual([]);
});

test("a guided tour resumes the chosen step after a tab transition", async ({ page }) => {
  await openMap(page);
  await page.locator('[data-tour="tour-launch"]').click();
  const step = page.getByLabel("Jump to tour step");
  await expect(step.locator('option[value="tabs"]')).toContainText("Orientation:");
  await step.selectOption("history-empty");
  await expect(page.getByRole("heading", { name: "Historical Baselines" })).toBeVisible();
  await expect(step).toHaveValue("history-empty");
  await expect(step.locator("option:checked")).toContainText("History:");
  await step.selectOption("map-controls");
  await expect(page.locator('[data-tour="map-controls"]')).toBeVisible();
  await expect(step).toHaveValue("map-controls");
  await expect(step.locator("option:checked")).toContainText("Map:");
});

test("empty review and history views keep their advisory and availability messages", async ({ page }) => {
  await page.goto("/?state=WI&tab=review");
  const views = page.getByRole("tablist", { name: "Review Center views" });
  await views.getByRole("tab", { name: /Screening/ }).click();
  await expect(page.getByRole("region", { name: "Screening charts" })).toContainText(
    "No statistical screening rows loaded for Wisconsin",
  );
  await views.getByRole("tab", { name: /Overview/ }).click();
  await expect(page.getByRole("region", { name: "Screening charts" })).toHaveCount(0);
  await page.goto("/?state=WI&tab=history");
  await expect(page.getByText("No historical baseline rows loaded for Wisconsin")).toBeVisible();
});

test("results table keeps its filter when a row is pinned or cleared on the map", async ({ page }) => {
  const manifests: URL[] = [];
  await page.route("**/api/geography-manifests?*", async route => {
    manifests.push(new URL(route.request().url()));
    await route.fulfill({ json: { data: [] } });
  });
  await openMap(page);
  const table = page.getByRole("region", { name: "WI county results table" });
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await table.locator("#result-search").fill("Waukesha");
  await expect(rows).toHaveCount(1);
  expect(manifests).toHaveLength(0);
  await rows.getByRole("button", { name: "Inspect", exact: true }).click();
  await expect(table.getByText("Selected From Map")).toBeVisible();
  const detail = page.getByRole("region", { name: "WI local reporting unit detail map" });
  await expect(detail).toContainText("Summary map remains active");
  expect(manifests).toHaveLength(1);
  expect(manifests[0].searchParams.get("state")).toBe("WI");
  expect(manifests[0].searchParams.get("electionDate")).toBe("2024-11-05");
  await table.getByRole("button", { name: "Clear selected county" }).click();
  await expect(detail).toHaveCount(0);
  await expect(table.locator("#result-search")).toHaveValue("Waukesha");
  await table.locator("#result-search").clear();
  await table.locator("#result-sort").selectOption("total");
  await expect(rows.first().locator('[data-crm-field="jurisdictionName"]')).toHaveText("Dane");
});

test("API, rendered table, individual CSV and review packet agree county by county", async ({ page, request }) => {
  const response = await request.get("/api/results?state=WI&level=county&year=2024&office=president");
  expect(response.ok()).toBe(true);
  const { data, meta } = await response.json() as { data: ResultRow[]; meta: { source: string } };
  expect(meta.source).toBe("seed-fallback");
  expect(data).toHaveLength(2);
  await openMap(page);
  const table = page.getByRole("region", { name: "WI county results table" });
  await expect(table.locator("tbody tr")).toHaveCount(data.length);
  for (const result of data) {
    const row = table.locator(`[data-crm-jurisdiction="${result.jurisdictionCode}"]`);
    const field = (name: string) => row.locator(`[data-crm-field="${name}"]`);
    await expect(field("jurisdictionName")).toHaveText(result.jurisdictionName);
    await expect(field("winner")).toHaveText(result.winner);
    await expect(field("demVotes")).toHaveText(result.votes.Harris.toLocaleString("en-US"));
    await expect(field("repVotes")).toHaveText(result.votes.Trump.toLocaleString("en-US"));
    await expect(field("totalVotes")).toHaveText(result.totalVotes.toLocaleString("en-US"));
    await expect(field("margin")).toHaveText(`${result.marginVotes.toLocaleString("en-US")} (${result.marginPct.toFixed(2)}%)`);
    await expect(row).toContainText(result.sourceId);
    const boundary = page.locator(`[data-crm-map-jurisdiction="${result.jurisdictionCode}"]`);
    await expect(boundary).toHaveAccessibleName(new RegExp(`${result.winner} by ${result.marginPct.toFixed(2)} percent`));
    await boundary.press("Enter");
    const drawer = page.locator(`[data-crm-drawer-jurisdiction="${result.jurisdictionCode}"]`);
    for (const name of ["demVotes", "repVotes", "totalVotes"]) {
      await expect(drawer.locator(`[data-crm-field="${name}"]`)).toHaveText(await field(name).innerText());
    }
  }
  await page.locator('summary[aria-label="More workspace sections"]').click();
  await page.locator("#workspace-tab-exports").click();
  const csvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Results CSV", exact: true }).click();
  const csv = await csvDownload;
  expect(csv.suggestedFilename()).toBe("wi-2024-president-results.csv");
  const zipDownload = page.waitForEvent("download");
  await page.locator('[data-tour="export-review-packet"]').click();
  const packet = await zipDownload;
  const zip = await JSZip.loadAsync(await readFile(await packet.path()));
  const bytes = await readFile(await csv.path());
  expect(await zip.file("results.csv")!.async("nodebuffer")).toEqual(bytes);
  const expected = data.map(r => [r.jurisdictionName, r.winner, r.votes.Harris, r.votes.Trump, r.votes.Other,
    r.totalVotes, r.marginVotes, r.marginPct, r.sourceId].map(value => `"${value}"`).join(","));
  const [header, ...lines] = bytes.toString().trimEnd().split("\r\n");
  expect(header).toBe('"jurisdiction","winner","harris","trump","other","total","margin_votes","margin_pct","source"');
  expect(lines.sort()).toEqual(expected.sort());
  const manifest = JSON.parse(await zip.file("review-packet-manifest.json")!.async("string"));
  expect(manifest.rowCounts.results).toBe(data.length);
  expect(manifest.dataRevision).toBe("seed-data");
  expect(await zip.file("README.txt")!.async("string")).toContain("Sample data only");
  expect(JSON.parse(await zip.file("source-manifest.json")!.async("string")).generatedAt).toBe(manifest.generatedAt);
});

test("a pinned county opens its own profile and returns to the selected map layer", async ({ page }) => {
  await mockClipboard(page);
  await openMap(page, "&mode=margin", true);
  const drawer = page.getByLabel("Selected jurisdiction details");
  await expect(drawer.getByRole("link", { name: "Open county profile" })).toHaveCount(0);
  await page.locator('[data-crm-map-jurisdiction][aria-label^="Alternate label,"]').press("Enter");
  await drawer.getByRole("link", { name: "Open county profile" }).click();
  await expect(page).toHaveURL(/\/county\/55025\?/);
  await expect(page.getByRole("heading", { name: "Dane County", exact: true })).toBeVisible();
  const api = await page.request.get("/api/counties/55025");
  expect(api.ok()).toBe(true);
  const { data } = await api.json();
  expect(data.turnoutHistory.map((row: { year: number }) => row.year)).toEqual([2016, 2020, 2024]);
  expect(data.turnout).toEqual(data.turnoutHistory[2]);
  const extended = await page.request.get("/api/counties/55025?history=all");
  expect(extended.ok()).toBe(true);
  const all = await extended.json();
  expect(all.meta.electionYears).toEqual([2012, 2016, 2020, 2024]);
  expect(all.data.history.slice(1)).toEqual(data.history);
  expect(all.data.history[0]).toMatchObject({ year: 2012, available: false, totalVotes: null });
  expect((await page.request.get("/api/counties/55025?history=unknown")).status()).toBe(400);
  expect(all.data.turnoutHistory.slice(1)).toEqual(data.turnoutHistory);
  const history = page.getByRole("region", { name: "2012–2024 county history" });
  await expect(history).toContainText(data.history[2].totalVotes.toLocaleString("en-US"));
  await expect(history).toContainText("Two comparable county results");
  await history.getByText("How to verify", { exact: true }).click();
  await expect(history.getByText(/268,412 ÷ 401,667 × 100/)).toBeVisible();
  await history.getByRole("button", { name: "Copy citation" }).click();
  await expect(history.getByText("Citation copied.")).toBeVisible();
  const citation = await page.locator("html").getAttribute("data-copied");
  expect(citation).toContain("Dane County, WI (FIPS 55025)");
  expect(citation).toContain("/county/55025#result-2024");
  expect(citation).toContain(data.history[2].source.sourceUrl);
  expect(citation).not.toContain("origin=map");
  await expect(page.getByRole("region", { name: "Turnout history" })).toContainText("0 of 4 years available");
  await expect(page.getByRole("navigation", { name: "Reviewed local maps" })).toHaveCount(0);
  await page.getByText("Local map coverage · 0 of 4 years linked").click();
  await expect(page.getByText("2012: No comparable county result for this election.")).toBeVisible();
  await expect(history.locator("#result-2012 th a")).toHaveCount(0);
  await page.getByRole("link", { name: "Back to 2024 map" }).first().click();
  await expect(page.getByLabel("Workspace map layer", { exact: true })).toHaveValue("margin");
  await expect(page.getByLabel("Workspace geography", { exact: true })).toHaveValue("55025");
  await expect(drawer.getByRole("heading", { name: "Dane" })).toBeVisible();
});

test("3D county inspection restores the selected county and race", async ({ page }) => {
  await mockClipboard(page, true);
  await page.goto("/?state=WI&year=2024&tab=map&mode=votes-3d&race=president&fips=55025");
  await page.getByRole("button", { name: "Copy result link" }).click();
  const field = page.getByLabel("Text to copy");
  await expect(field).toBeVisible();
  const url = new URL(await field.inputValue());
  expect(Object.fromEntries(url.searchParams)).toEqual({
    state: "WI", year: "2024", tab: "map", mode: "votes-3d", race: "president", fips: "55025",
  });
  await page.goto(url.href);
  await page.getByRole("link", { name: "Open county profile", exact: true }).click();
  await page.getByRole("link", { name: "Back to 2024 3D map" }).first().click();
  await expect(page.getByLabel("Inspect 3D county")).toHaveValue("55025");
  await expect(page).toHaveURL(/race=president/);
});

test("keyboard users can skip the map or navigate it as one Tab stop without replacing a pin", async ({ page }) => {
  await openMap(page);
  // A desktop state rail can make the actual map narrower than a tablet.
  for (const width of [1280, 981]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => {
      const panel = document.querySelector(".map-panel")!;
      return panel.scrollWidth <= panel.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth;
    })).toBe(true);
  }
  const map = page.locator(".county-map");
  const dane = map.getByRole("button", { name: /^Dane,/ });
  const waukesha = map.getByRole("button", { name: /^Waukesha,/ });
  await expect(map.locator('[tabindex="0"]')).toHaveCount(1);
  await dane.focus();
  await page.keyboard.press("ArrowRight");
  await expect(waukesha).toBeFocused();
  await page.keyboard.press("Space");
  await expect(waukesha).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Home");
  await expect(dane).toBeFocused();
  await expect(waukesha).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(waukesha).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(map.locator(":focus")).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(waukesha).toBeFocused();
  await page.getByRole("link", { name: "Go to results table" }).press("Enter");
  await expect(page.locator("#workspace-results")).toBeFocused();
});

test.describe("phone map", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("mobile details expand on tap, collapse without losing the pin and restore focus", async ({ page }) => {
    await openMap(page);
    const panel = page.locator(".map-panel");
    const followUp = page.getByRole("button", { name: "Continue with this state" });
    await expect(followUp).toHaveAttribute("aria-expanded", "false");
    await followUp.tap();
    await expect(page.getByRole("link", { name: /Verify the sources/ })).toBeVisible();
    await followUp.tap();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await panel.evaluate(node => node.getBoundingClientRect().top + window.scrollY)).toBeLessThan(800);
      expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.getByRole("link", { name: "Jump to map" }).tap();
    await expect(page.locator("#workspace-map")).toBeInViewport();
    await expect(page.getByRole("button", { name: "Pan map up" })).toHaveCount(0);
    await page.getByRole("button", { name: "Zoom in" }).tap();
    await expect(page.getByRole("button", { name: "Pan map up" })).toBeEnabled();
    await page.getByRole("button", { name: "Reset map view" }).tap();
    const drawer = page.getByLabel("Selected jurisdiction details");
    const toggle = drawer.getByRole("button", { name: /Dane.*details/i });
    const content = page.locator("#jurisdiction-content");
    await page.locator('[data-crm-map-jurisdiction="WI-DANE"]').tap();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(content).toContainText("401,667");
    await drawer.getByRole("button", { name: "Copy citation" }).press("Escape");
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toContainText("401,667");
    await expect(content).toBeHidden();
    await expect(page.getByLabel("Workspace geography", { exact: true })).toHaveValue("55025");
    await toggle.press("Enter");
    await expect(content).toBeVisible();
    await toggle.tap();
    await page.getByRole("link", { name: "Cite or share" }).tap();
    await expect(content).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Copy citation" })).toBeInViewport();
    await toggle.tap();
    await page.locator('[data-crm-map-jurisdiction="WI-WAUKESHA"]').tap();
    await expect(content).toContainText("338,931");
    await expect(content).toBeVisible();
    expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    const audit = await new AxeBuilder({ page }).include(".map-panel").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(audit.violations.map(v => [v.id, v.nodes.map(node => [node.target, node.failureSummary])])).toEqual([]);
  });
});

test("first load avoids unused state prefetches and fetches suggestions only on demand", async ({ page }) => {
  const requests: URL[] = [];
  page.on("request", req => requests.push(new URL(req.url())));
  await openMap(page);
  await page.waitForLoadState("networkidle");
  expect(requests.filter(url => url.pathname === "/" && url.searchParams.has("_rsc") && url.searchParams.has("state"))).toEqual([]);
  if (process.env.PLAYWRIGHT_USE_BUILD === "1") {
    const sizes = await page.evaluate(measureWorkspaceLoad);
    for (const key of ["jsBytes", "htmlBytes"] as const) {
      expect(sizes[key], key).toBeGreaterThan(0);
      expect(sizes[key], key).toBeLessThanOrEqual(workspaceBudget[key]);
    }
  }
  const searches = () => requests.filter(url => url.pathname === "/api/jurisdictions/search");
  expect(searches()).toHaveLength(0);
  const search = page.getByRole("combobox", { name: "County or FIPS" });
  await search.focus();
  await expect(page.getByRole("listbox", { name: "County search results" })).toBeVisible();
  expect(searches()).toHaveLength(1);
  expect(searches()[0].searchParams.get("state")).toBe("WI");
  await search.press("Escape");
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await expect(search).not.toHaveAttribute("aria-activedescendant");
  await search.fill("Dane");
  await expect(page.getByRole("option", { name: /Dane County/ })).toBeVisible();
});
