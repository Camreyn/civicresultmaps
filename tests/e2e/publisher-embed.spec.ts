import { expect, test } from "@playwright/test";

test.describe("publisher county vote embed", () => {
  test("renders a framed standalone document without visitor or analytics requests", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    const response = await page.goto("/embed/map?state=WI&year=2024&mode=votes-3d");
    expect(response?.status()).toBe(200);
    expect(response?.headers()["content-type"]).toContain("text/html");
    expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'self' https: http:");
    await expect(page.locator("h1")).toContainText("Wisconsin 2024 presidential county votes");
    await expect(page.locator("[data-county]").first()).toBeVisible();
    expect(await page.locator("script[src]").count()).toBe(0);
    expect((await page.locator("body").innerText()).toLowerCase()).not.toMatch(/analytics|visitor tracking/);
    expect(requests.some((url) => /analytics|plausible|googletagmanager|segment/i.test(url))).toBe(false);
  });

  test("supports pointer and keyboard county selection and links back to the selected workspace", async ({ page }) => {
    await page.goto("/embed/map?state=WI&year=2024&mode=votes-3d");
    const county = page.locator('[data-county][data-fips="55025"]');
    await expect(county).toHaveAttribute("aria-pressed", "false");
    await county.focus();
    await page.keyboard.press("Enter");
    await expect(county).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-readout-name]")).toContainText("Dane");
    await expect(page.locator("[data-workspace-link]")).toHaveAttribute("href", /fips=55025/);
    const pointerCounty = page.locator("[data-county]").nth(1);
    await pointerCounty.click();
    await expect(pointerCounty).toHaveAttribute("aria-pressed", "true");
  });

  test("rejects unsupported, malformed, and cross-state embed parameters", async ({ request }) => {
    for (const query of [
      "state=WI&year=2010&mode=votes-3d",
      "state=WI&year=2024&mode=winner",
      "state=WI&year=2024&mode=votes-3d&fips=not-a-fips",
      "state=WI&year=2024&mode=votes-3d&fips=06001",
      "state=ZZ&year=2024&mode=votes-3d",
    ]) {
      expect((await request.get(`/embed/map?${query}`)).status(), query).toBe(400);
    }
  });
});
