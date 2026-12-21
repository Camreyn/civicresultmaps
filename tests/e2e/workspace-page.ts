import path from "node:path";
import type { Page } from "@playwright/test";

export async function prepareWorkspacePage({ page }: { page: Page }) {
  // Leave the SDK's real queue in place, including when the tracker mounts before
  // root Analytics. Never deliver local test pageviews or custom events to Vercel.
  await page.route(/(?:va\.vercel-scripts\.com\/|\/_vercel\/insights\/|\/[a-f0-9]{16}\/(?:script\.js|event|view|session)(?:\?|$))/, (route) =>
    route.fulfill({ contentType: "application/javascript", body: "/* local analytics test */" }));

  // Use the checkout under test, not the current contents of GitHub's main branch.
  await page.route("https://raw.githubusercontent.com/Camreyn/civicresultmaps/main/data/*", async (route) => {
    const name = path.posix.basename(new URL(route.request().url()).pathname);
    if (!/^[a-z0-9-]+\.geojson$/.test(name) && name !== "ak-2024-legacy-house-district-overlay.json") {
      return route.fallback();
    }
    const headers = { "Access-Control-Allow-Origin": "*" };
    // The analytics suite deliberately requests a nonexistent state.
    if (name === "zz-counties.geojson" || name === "verifiedvoting-zz-2024-equipment-areas.geojson") {
      return route.fulfill({ status: 404, headers });
    }
    await route.fulfill({
      contentType: "application/json",
      headers,
      path: path.join("data", name),
    });
  });

  // Chromium's console only reports "Failed to load resource" without the URL.
  page.on("response", (response) => {
    if (response.status() >= 400) {
      const { origin, pathname } = new URL(response.url());
      console.error(`[workspace] ${response.status()} ${response.request().method()} ${origin}${pathname}`);
    }
  });
}
