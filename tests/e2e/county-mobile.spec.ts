import { expect, test } from "@playwright/test";

const routes = [
  "/county/55025",
  "/counties/wisconsin/dane/elections/2024/president",
];

test("county result summaries stay readable at narrow mobile widths", async ({ page }) => {
  const availableRoutes: string[] = [];
  for (const path of routes) {
    const response = await page.goto(path);
    if (response?.status() === 200) availableRoutes.push(path);
  }
  test.skip(availableRoutes.length === 0, "Requires published county result data");

  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 812 });
    for (const path of availableRoutes) {
      await page.goto(path);
      await expect(page.locator("[data-county-summary]")).toHaveCount(1);
      await expect(page.getByRole("region", { name: "2024 at a glance" })).toBeVisible();
      await expect(page.getByRole("list", { name: "Candidate votes and shares" }).first()).toBeVisible();
      if (path.startsWith("/county/")) {
        await expect(page.locator("[data-county-history-card]")).toHaveCount(4);
        await page.getByText("View the full history table", { exact: true }).click();
      }
      await expect(page.getByRole("table")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
