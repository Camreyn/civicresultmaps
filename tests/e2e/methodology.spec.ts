import { test, expect } from "@playwright/test";

const origin = "https://www.civicresultmaps.org";
const slugs = ["signed-margins-and-swings", "comparing-turnout-denominators", "source-status-and-missing-results"];

test("methodology library exposes three crawlable articles", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.setViewportSize({ width: 375, height: 812 });
  expect((await page.goto("/methodology"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Methodology, in plain language." })).toBeVisible();
  await expect(page.getByRole("link", { name: /Read article/ })).toHaveCount(3);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", origin + "/methodology");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /signed margins/i);
  for (const slug of slugs) {
    const response = await page.request.get(`/methodology/${slug}`);
    expect(response.status(), slug).toBe(200);
    await page.goto(`/methodology/${slug}`);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", origin + `/methodology/${slug}`);
    await expect(page.getByRole("heading", { name: "Worked example:", exact: false })).toBeVisible();
    await expect(page.getByText("Reviewed 2026-12-27")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await context.close();
});

test("unknown methodology slugs return a real 404", async ({ request }) => {
  expect((await request.get("/methodology/not-a-real-article")).status()).toBe(404);
});
