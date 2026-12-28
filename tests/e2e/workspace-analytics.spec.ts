import { expect, test, type Page } from "@playwright/test";
import { prepareWorkspacePage } from "./workspace-page";

async function stateLoadEvents(page: Page) {
  return page.evaluate(() => (window.vaq ?? [])
    .filter(([kind, event]) => kind === "event" && (event as { name?: string })?.name === "state_loaded")
    .map(([, event]) => event));
}

test.beforeEach(prepareWorkspacePage);

async function actions(page: Page) {
  return page.evaluate(() => (window.vaq ?? [])
    .filter(([kind, event]) => kind === "event" && (event as { name?: string })?.name === "explorer_action")
    .map(([, event]) => (event as { data: unknown }).data));
}

test("a county link records intent before navigation and selection survives a full reload", async ({ page }) => {
  await page.goto("/county/55025");
  const link = page.locator('a[data-action-link="county-map"]');
  await expect(link).toHaveAttribute("href", /state=WI.*tab=map.*fips=55025/);
  await expect(page.locator('script[data-sdkn="@vercel/analytics/next"]')).toHaveCount(1);
  await link.evaluate(a => a.addEventListener("click", event => event.preventDefault(), { once: true }));
  await link.click();
  expect(await actions(page)).toEqual([{ action: "county_map_open" }]);
  await link.click();
  await expect(page.getByLabel("Workspace geography", { exact: true })).toHaveValue("55025");
  await expect.poll(() => stateLoadEvents(page)).toHaveLength(1);
  const shape = page.locator(".map-shape").filter({ hasText: "Waukesha" }).first();
  await shape.focus();
  expect(await actions(page)).toEqual([]);
  await shape.press("Enter");
  await page.getByRole("button", { name: "Winner", exact: true }).click();
  expect(await actions(page)).toEqual([{ action: "county_select" }]);
  await page.getByRole("button", { name: "Margin", exact: true }).click();
  expect(await actions(page)).toEqual([{ action: "county_select" }, { action: "layer_change" }]);
});

test("sharing a county sends only an action, never the link or county", async ({ page }) => {
  await page.goto("/county/55025?origin=compare&q=private");
  await expect(page.locator('script[data-sdkn="@vercel/analytics/next"]')).toHaveCount(1);
  expect(await actions(page)).toEqual([]);
  await page.locator('button[data-action-link="county-share"]').first().press("Enter");
  expect(await actions(page)).toEqual([{ action: "county_share" }]);
});

test("changing comparison years records an action, restoring a URL does not", async ({ page }) => {
  await page.goto("/compare?from=2020&to=2024&state=WI&fips=55025");
  await expect(page.locator('script[data-sdkn="@vercel/analytics/next"]')).toHaveCount(1);
  expect(await actions(page)).toEqual([]);
  await page.getByLabel("Comparison start year").selectOption("2016");
  expect(await actions(page)).toEqual([{ action: "comparison_year_change" }]);
});

test("Florida maps remain usable on mobile; source and download events send only verbs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/elections/2026-midterms/florida");
  await expect(page.locator('script[data-sdkn="@vercel/analytics/next"]')).toHaveCount(1);
  await expect(page.locator("[data-geoid]")).toHaveCount(67);
  await expect(page.locator('section[id^="county-"]')).toHaveCount(7);
  await page.locator('[data-geoid="12083"]').press("Enter");
  await page.locator("#fl-map-race").selectOption({ index: 1 });
  await page.evaluate(() => document.addEventListener("click", event => event.preventDefault(), true));
  await page.locator('#result-map a[data-action-link="source"]').click();
  await page.locator("a[download]").first().click();
  expect(await actions(page)).toEqual(["county_select", "layer_change", "source_open", "download"].map(action => ({ action })));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.afterEach(async ({ page }) => {
  await expect(page.locator("[data-nextjs-dialog], .nextjs-error-overlay, #webpack-dev-server-client-overlay"))
    .toHaveCount(0);
});

test("default state is queued once despite late analytics and local rerenders", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("region", { name: /Washington workspace/i })).toBeVisible();
  const expected = [{ name: "state_loaded", data: { state: "WA", year: 2024, selection: "default" } }];
  await expect.poll(() => stateLoadEvents(page)).toEqual(expected);
  await expect(page.locator('script[data-sdkn="@vercel/analytics/next"]')).toHaveCount(1);

  await page.locator(".state-rail-collapse-button").click();
  await expect(page.getByRole("complementary", { name: "State coverage" })).toHaveClass(/is-collapsed/);
  await page.locator(".state-rail-collapse-button").click();
  await page.getByRole("button", { name: "Winner", exact: true }).click();
  await expect(page.getByLabel("Workspace map layer", { exact: true })).toHaveValue("winner");
  expect(await stateLoadEvents(page)).toEqual(expected);
  expect(errors).toEqual([]);
});

test("URL state/year loads and state navigation use only resolved properties", async ({ page }) => {
  await page.goto("/?state=WA&year=2020&tab=map&fips=53033&search=not-an-event-property");
  await expect(page.getByLabel("Workspace election year", { exact: true })).toHaveValue("2020");
  await expect.poll(() => stateLoadEvents(page)).toEqual([
    { name: "state_loaded", data: { state: "WA", year: 2020, selection: "explicit" } },
  ]);

  await page.getByLabel("Workspace state", { exact: true }).selectOption("WI");
  await expect(page.getByLabel("Workspace state", { exact: true })).toHaveValue("WI");
  expect(await actions(page)).toEqual([{ action: "state_change" }]);
  // Client navigation keeps the same analytics queue. Each state contributes
  // exactly one event, and the raw URL and county selection stay out of both.
  await expect.poll(() => stateLoadEvents(page)).toEqual([
    { name: "state_loaded", data: { state: "WA", year: 2020, selection: "explicit" } },
    { name: "state_loaded", data: { state: "WI", year: 2020, selection: "explicit" } },
  ]);

  // The History workspace resolves to 2024 even if an earlier year was requested.
  await page.goto("/?state=WI&year=2016&tab=history");
  await expect(page.getByLabel("Workspace election year", { exact: true })).toHaveValue("2024");
  await expect.poll(() => stateLoadEvents(page)).toEqual([
    { name: "state_loaded", data: { state: "WI", year: 2024, selection: "explicit" } },
  ]);
});

test("unrecognized states and other site pages do not emit state loads", async ({ page }) => {
  await page.goto("/?state=ZZ");
  await expect(page.getByRole("region", { name: "ZZ workspace", exact: true })).toBeVisible();
  await expect(page.locator('script[data-sdkn="@vercel/analytics/next"]')).toHaveCount(1);
  expect(await stateLoadEvents(page)).toEqual([]);

  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "Analytics and public records" })).toBeVisible();
  await expect(page.getByText(/we record aggregate state-load events/)).toBeVisible();
  await expect(page.locator('script[data-sdkn="@vercel/analytics/next"]')).toHaveCount(1);
  expect(await stateLoadEvents(page)).toEqual([]);
});

test("a failing analytics sink does not prevent workspace access", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.va = (kind) => {
      if (kind === "event") throw new Error("Intentional test analytics failure");
    };
  });
  await page.goto("/?state=WA");
  await expect(page.getByRole("region", { name: /Washington workspace/i })).toBeVisible();
  await page.locator(".state-rail-collapse-button").click();
  await expect(page.getByRole("complementary", { name: "State coverage" })).toHaveClass(/is-collapsed/);
  expect(errors).toEqual([]);
});
