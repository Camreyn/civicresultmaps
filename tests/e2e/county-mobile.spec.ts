import { expect, test } from "@playwright/test";

const routes = [
  "/county/55025",
  "/counties/wisconsin/dane/elections/2024/president",
];

test("county result summaries stay readable at narrow mobile widths", async ({ page, request }) => {
  const { meta } = await (await request.get("/api/results?state=WI&year=2024&office=president&level=county")).json();
  for (const width of [320, 375, 430, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    for (const path of routes) {
      if (path.endsWith("/president") && meta.source !== "database") continue;
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.locator("[data-county-summary]")).toHaveCount(1);
      await expect(page.getByRole("region", { name: "2024 at a glance" })).toBeVisible();
      await expect(page.getByRole("list", { name: "Candidate votes and shares" }).first()).toBeVisible();
      if (path.startsWith("/county/")) {
        await expect(page.locator("[data-county-history-card]")).toHaveCount(4);
        await expect(page.locator("[data-county-history-card]").first()).toBeVisible({ visible: width <= 700 });
      }
      const scope = path.startsWith("/county/") ? page.locator('[aria-labelledby="presidential-history"]') : page;
      await expect(scope.getByRole("table").first()).toBeVisible();
      const overflow = await page.evaluate(() => Array.from(document.querySelectorAll("main *"))
        .filter(node => node.getBoundingClientRect().right > innerWidth)
        .filter(node => !node.closest("table"))
        .map(node => [node.tagName, node.parentElement?.className, node.getBoundingClientRect().right]));
      expect(await page.evaluate(() => document.documentElement.scrollWidth), JSON.stringify(overflow.slice(0, 12))).toBeLessThanOrEqual(width);
    }
  }
});
