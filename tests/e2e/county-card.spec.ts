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
    const png = await response.body();
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });
});
