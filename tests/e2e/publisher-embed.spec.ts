import { expect, test } from "@playwright/test";

test.describe("publisher county vote embed", () => {
  test("renders a framed standalone document without visitor or analytics requests", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    const response = await page.goto("/embed/map?state=WI&year=2024&mode=votes-3d");
    expect(response?.status()).toBe(200);
    expect(response?.headers()["content-type"]).toContain("text/html");
    expect(response?.headers()["content-security-policy"]).toBe("frame-ancestors 'self' https:");
    expect(response?.headers()["x-robots-tag"]).toContain("noindex");
    expect(await page.context().cookies()).toEqual([]);
    await expect(page.locator("h1")).toContainText("Wisconsin 2024 presidential county votes");
    await expect(page.locator("[data-county]").first()).toBeVisible();
    expect(await page.locator("script[src]").count()).toBe(0);
    expect((await page.locator("body").innerText()).toLowerCase()).not.toMatch(/analytics|visitor tracking/);
    expect(requests.some((url) => /analytics|plausible|googletagmanager|segment/i.test(url))).toBe(false);
  });

  test("a publisher can frame the map but ordinary pages stay same-origin", async ({ page, request }) => {
    const ordinary = await request.get("/county/55025");
    expect(ordinary.headers()["content-security-policy"]).toBe("frame-ancestors 'self'");
    // Serve the real Next response and headers at a second HTTPS test origin.
    // A public HTTPS page cannot load an HTTP loopback subframe in Chromium.
    await page.route("https://maps.example/**", async route => {
      const { pathname, search } = new URL(route.request().url());
      await route.fulfill({ response: await request.get(pathname + search) });
    });
    await page.route("https://publisher.example/**", route => route.fulfill({
      contentType: "text/html",
      body: '<iframe width="320" height="680" src="https://maps.example/embed/map?state=WI&amp;year=2024&amp;mode=votes-3d&amp;fips=55025"></iframe>',
    }));
    await page.goto("https://publisher.example/");
    const map = page.frameLocator("iframe");
    await expect(map.locator("[data-readout-name]")).toContainText("Dane");
    await expect(map.locator("[data-workspace-link]")).toHaveAttribute("target", "_blank");
    expect(await map.locator("html").evaluate(root => root.scrollWidth <= root.clientWidth)).toBe(true);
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
      "state=WI&year=2024&mode=votes-3d&year=2016",
      "state=WI&year=2024&mode=votes-3d&race=senate",
      "state=WI&year=2024&mode=winner",
      "state=WI&year=2024&mode=votes-3d&fips=not-a-fips",
      "state=WI&year=2024&mode=votes-3d&fips=06001",
      "state=ZZ&year=2024&mode=votes-3d",
    ]) {
      expect((await request.get(`/embed/map?${query}`)).status(), query).toBe(400);
    }
  });
});
