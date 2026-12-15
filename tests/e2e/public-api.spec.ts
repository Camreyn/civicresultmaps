import { expect, test } from "@playwright/test";
import { verifyPublicApiDeployment } from "../../scripts/lib/public-api-deployment-smoke.mjs";

test("public API routes honor filters, envelopes, gates, and error contracts", async ({ baseURL }) => {
  test.setTimeout(120_000);
  if (!baseURL) throw new Error("Playwright did not provide a base URL");

  await verifyPublicApiDeployment({
    baseUrl: baseURL,
    expectedGitSha: "1".repeat(40),
    expectedSource: "seed-fallback",
  });
});

test("public API verification rejects a production fallback or stale deployment", async ({ baseURL }) => {
  test.setTimeout(120_000);
  if (!baseURL) throw new Error("Playwright did not provide a base URL");

  await expect(
    verifyPublicApiDeployment({ baseUrl: baseURL, expectedSource: "database" }),
  ).rejects.toThrow(/data source/);
  await expect(
    verifyPublicApiDeployment({
      baseUrl: baseURL,
      expectedGitSha: "a".repeat(40),
      expectedSource: "seed-fallback",
    }),
  ).rejects.toThrow(/deployment that triggered this smoke test/);
});

test("local geography routes reject a cross-state county parent at the API boundary", async ({
  request,
}) => {
  const expectedError =
    "parentGeoid must be a five-digit county GEOID beginning with 12 for FL";
  const responses = await Promise.all([
    request.get(
      "/api/results?state=FL&year=2024&level=precinct"
      + "&office=president&parentGeoid=13001",
    ),
    request.get(
      "/api/precinct-geography"
      + "?manifestId=fl-2024-11-05-reviewed-precinct-geometry-v1"
      + "&parentGeoid=13001",
    ),
  ]);

  for (const response of responses) {
    expect(response.status()).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      data: null,
      error: expectedError,
    });
  }
});

test("2026 release status is accessible on mobile and never falls back to presidential data", async ({ page, request }) => {
  const path = "/api/v1/elections/2026/releases";
  const [current, history] = await Promise.all([request.get(path), request.get(path + "?view=history")]);
  expect(current.ok()).toBe(true);
  expect(history.ok()).toBe(true);
  const body = await current.json();
  const all = await history.json();
  expect(body.meta).toMatchObject({ source: "public-release-catalog", event: { id: "2026-11-03-general" }, view: "current" });
  expect(all.meta.view).toBe("history");
  expect(all.data.length).toBeGreaterThanOrEqual(body.data.length);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/elections");
  await page.getByRole("link", { name: "2026 general election releases" }).click();
  await expect(page.getByRole("heading", { name: "2026 election releases" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Release history (JSON)" })).toHaveAttribute("href", path + "?view=history");
  for (const name of ["Preliminary", "Unofficial", "Certified", "Corrected"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  if (all.data.length === 0) {
    expect(body.data).toEqual([]);
    await expect(page.getByLabel("Publication status")).toContainText("No 2026 results published here yet");
    await expect(page.getByText(/Missing results are not zero votes/)).toBeVisible();
  } else {
    const release = all.data[0];
    await page.locator("#release-" + release.id).getByText(/Source revisions/).click();
    await expect(page.getByText("SHA-256: " + release.sourceRevisions[0].sourceSha256).first()).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
