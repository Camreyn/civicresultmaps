import { expect, test } from "@playwright/test";

test("county profile lists Census neighbors and builds a national compare link", async ({ page }) => {
  await page.goto("/county/55025");
  const panel = page.getByRole("region", { name: "County neighbors" });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Official current Census county adjacency");
  await expect(panel.getByRole("link", { name: "Columbia County" })).toHaveAttribute("href", "/county/55021");
  await expect(panel.getByRole("link", { name: "WI", exact: true }).first()).toHaveAttribute("href", "/states/wisconsin");
  await expect(panel.getByText("59,166 m shared boundary")).toBeVisible();
  await expect(panel.getByRole("link", { name: /Census 2026 source/ })).toHaveAttribute(
    "href",
    "https://www2.census.gov/geo/docs/reference/county_adjacency/county_adjacency2026.txt",
  );

  const compare = panel.getByRole("link", { name: /Compare this county/ });
  await expect(compare).toHaveAttribute("data-action-link", "neighbor-compare");
  await expect(compare).toHaveAttribute("href", "/compare?from=2020&to=2024&fips=55025&pins=55025");

  await panel.getByRole("checkbox").nth(0).check();
  await panel.getByRole("checkbox").nth(1).check();
  await panel.getByRole("checkbox").nth(2).check();
  await expect(compare).toHaveAttribute(
    "href",
    "/compare?from=2020&to=2024&fips=55025&pins=55025,55021,55045,55055",
  );
  await expect(panel.getByRole("checkbox").nth(3)).toBeDisabled();
});

test("Hawaii county profile keeps an explicit Census neighbor empty state", async ({ page }) => {
  await page.goto("/county/15001");
  const panel = page.getByRole("region", { name: "County neighbors" });
  await expect(panel).toContainText("No Census adjacency is listed for this Hawaii county");
  await expect(panel.getByRole("checkbox")).toHaveCount(0);
  await expect(panel).toContainText("Adjacency may cross water");
});

