import { expect, test } from "@playwright/test";
import { prepareWorkspacePage } from "./workspace-page";
import {
  compactComparisonPage,
  makeNationalCountySnapshot,
  type NationalCountyComparisonRow,
} from "../../src/lib/national-county-comparison";

test.beforeEach(prepareWorkspacePage);

const rows: NationalCountyComparisonRow[] = [
  {
    aliases: [], caveat: null, confidence: "exact", county: "Dane County", direction: "no_flip",
    fips: "55025", jurisdictionTag: "county:55025", state: "WI", marginSwingPct: 20,
    totalVoteChange: 0, totalVoteChangePct: 0, turnoutBallotsChange: null, turnoutBallotsChangePct: null,
    from: makeNationalCountySnapshot({
      confidence: "exact", demVotes: 60, otherVotes: 0, repVotes: 40, sourceId: "test-2020",
      sourceAuthority: "Test 2020", sourceUrl: "https://example.org/2020.pdf", totalVotes: 100, year: 2020,
    }),
    to: makeNationalCountySnapshot({
      confidence: "exact", demVotes: 70, otherVotes: 0, repVotes: 30, sourceId: "test-2024",
      sourceAuthority: "Test 2024", sourceUrl: "https://example.org/2024.pdf", totalVotes: 100, year: 2024,
    }),
  },
  {
    aliases: [], caveat: null, confidence: "exact", county: "Milwaukee County", direction: "no_flip",
    fips: "55079", jurisdictionTag: "county:55079", state: "WI", marginSwingPct: -20,
    totalVoteChange: 0, totalVoteChangePct: 0, turnoutBallotsChange: null, turnoutBallotsChangePct: null,
    from: makeNationalCountySnapshot({
      confidence: "exact", demVotes: 40, otherVotes: 0, repVotes: 60, sourceId: "test-2020",
      sourceAuthority: "Test 2020", sourceUrl: "https://example.org/2020.pdf", totalVotes: 100, year: 2020,
    }),
    to: makeNationalCountySnapshot({
      confidence: "exact", demVotes: 30, otherVotes: 0, repVotes: 70, sourceId: "test-2024",
      sourceAuthority: "Test 2024", sourceUrl: "https://example.org/2024.pdf", totalVotes: 100, year: 2024,
    }),
  },
  {
    aliases: [], caveat: null, confidence: "exact", county: "Brown County", direction: "no_flip",
    fips: "55009", jurisdictionTag: "county:55009", state: "WI", marginSwingPct: 0,
    totalVoteChange: 0, totalVoteChangePct: 0, turnoutBallotsChange: null, turnoutBallotsChangePct: null,
    from: makeNationalCountySnapshot({
      confidence: "exact", demVotes: 50, otherVotes: 0, repVotes: 50, sourceId: "test-2020",
      sourceAuthority: "Test 2020", sourceUrl: "https://example.org/2020.pdf", totalVotes: 100, year: 2020,
    }),
    to: makeNationalCountySnapshot({
      confidence: "exact", demVotes: 50, otherVotes: 0, repVotes: 50, sourceId: "test-2024",
      sourceAuthority: "Test 2024", sourceUrl: "https://example.org/2024.pdf", totalVotes: 100, year: 2024,
    }),
  },
];

function response(url: URL) {
  const { data, sources } = compactComparisonPage(rows);
  const requestedPins = (url.searchParams.get("pins") ?? "").split(",").filter(Boolean);
  return {
    data,
    meta: {
      dataRevision: "test-swing-map",
      filters: Object.fromEntries(url.searchParams),
      pagination: { hasMore: false, offset: 0, returned: data.length, total: data.length },
      ...(requestedPins.length ? { pins: { rows: data.filter(row => requestedPins.includes(row.fips)), gaps: [] } } : {}),
      sources,
      summary: { matchedCount: rows.length, selectedCount: rows.length, redToBlue: 0, blueToRed: 0, noFlip: rows.length },
      coverage: {
        scope: "WI", canonicalRegistryRows: rows.length, matchedCanonicalRows: rows.length,
        missingBothRows: 0, missingFromRows: 0, missingToRows: 0, notComparableRows: 0, caveats: [],
      },
    },
  };
}

test("swing map uses signed pp values and restores mode, pair, filters, and pins through history", async ({ page }) => {
  await page.route("**/api/flips?*", route => route.fulfill({ json: response(new URL(route.request().url())) }));
  await page.goto("/compare?from=2020&to=2024&state=WI&fips=55025&pins=55025,55079&mapMode=swing");

  await expect(page.getByRole("heading", { name: "2020 → 2024 county margin swing" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Swing map" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "Margin swing map legend" }).locator("span")).toHaveText(["R −20.00 pp", "0 pp", "D +20.00 pp"]);
  for (const label of ["D +20.00 pp swing", "R +20.00 pp swing", "No net swing"]) {
    await expect(page.locator("tbody").filter({ hasText: label }).first()).toBeVisible();
  }
  const zeroFill = page.locator('path[aria-label*="FIPS 55009"]');
  const missingFill = page.locator('path[aria-label*="FIPS 55001"]');
  await expect(zeroFill).toHaveCount(1);
  await expect(missingFill).toHaveCount(1);
  expect(await zeroFill.getAttribute("fill")).not.toBe(await missingFill.getAttribute("fill"));
  await expect(page.getByRole("link", { name: "Open county profile" })).toHaveAttribute("href", /mapMode=swing/);

  await page.getByRole("button", { name: "Flip map" }).click();
  await expect(page).toHaveURL(/\/compare\?(?!.*mapMode=swing).*from=2020/);
  await expect(page.getByRole("heading", { name: "2020 → 2024 county movement" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/mapMode=swing/);
  await expect(page.getByRole("button", { name: "Swing map" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Pinned counties" })).toContainText("2 of 4 pinned");
});

test("history workspace links to the selected state's swing map", async ({ page }) => {
  await page.goto("/?state=WI&year=2024&tab=history");
  await expect(page.getByRole("link", { name: "Open swing map in Compare" }))
    .toHaveAttribute("href", "/compare?state=WI&mapMode=swing");
});

test("swing deep links accept each chronological presidential pair", async ({ page }) => {
  test.setTimeout(90_000);
  const years = [2012, 2016, 2020, 2024];
  for (const from of years) {
    for (const to of years.filter(year => year > from)) {
      await page.goto(`/compare?from=${from}&to=${to}&mapMode=swing`);
      await expect(page.getByRole("heading", { name: `${from} → ${to} county margin swing` })).toBeVisible();
    }
  }
});
