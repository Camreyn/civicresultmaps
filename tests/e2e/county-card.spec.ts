import { expect, test } from "@playwright/test";

test.describe("county result social cards", () => {
  test("fails closed for malformed, unknown, and substituted election inputs", async ({ request }) => {
    expect((await request.get("/api/county-social-card?fips=5502&year=2024")).status()).toBe(400);
    expect((await request.get("/api/county-social-card?fips=99999&year=2024")).status()).toBe(404);
    expect((await request.get("/api/county-social-card?fips=55025&year=2020")).status()).toBe(400);
    expect((await request.get("/api/county-social-card?fips=55025")).status()).toBe(400);
  });

  test("returns a branded 1200x630 PNG for a canonical county", async ({ request }) => {
    const response = await request.get("/api/county-social-card?fips=55025&year=2024");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("image/png");
    expect(response.headers()["set-cookie"]).toBeUndefined();
    const png = await response.body();
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    await test.info().attach("Dane County 2024", { body: png, contentType: "image/png" });
  });

  test("county pages share the exact-year card and download the image", async ({ page, request }) => {
    const { meta } = await (await request.get("/api/results?state=WI&year=2024&office=president&level=county")).json();
    const path = "/api/county-social-card?fips=55087&year=2024";
    for (const url of ["/county/55087", "/counties/wisconsin/outagamie", "/counties/wisconsin/outagamie/elections/2024/president"]) {
      const response = await page.goto(url);
      if (url.endsWith("/president") && meta.source !== "database") {
        expect(response?.status()).toBe(404); // No search landing from seed data.
        continue;
      }
      expect(response?.status()).toBe(200);
      for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
        await expect(page.locator(selector)).toHaveAttribute("content", "https://www.civicresultmaps.org" + path);
      }
      await expect(page.getByRole("link", { name: "Download PNG" })).toHaveAttribute("href", path);
    }
  });
});
