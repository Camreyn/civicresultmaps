// Run with node scripts/benchmark-workspace.mjs after npm run build.
// Cold browser contexts on a warm loopback server. Timings are diagnostic, not CI thresholds.
import { chromium, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import next from "next";
import { measureWorkspaceLoad, workspaceBudget } from "../tests/e2e/workspace-budget.ts";

Object.assign(process.env, {
  DATABASE_URL: "", POSTGRES_URL: "", CONNECTIONS_DATABASE_URL: "",
  CONNECTIONS_WRITES_ENABLED: "0", CONNECTIONS_PUBLIC_RELEASES_ENABLED: "0",
  EDGE_CONFIG: "", CLERK_SECRET_KEY: "", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
  RESULT_LINEAGE_ENABLED: "0", CRM_DATABASE_DRIVER: "neon-http",
});
const host = "127.0.0.1";
const app = next({ dev: false, hostname: host });
const server = createServer(app.getRequestHandler());
let browser;

async function sample(origin) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  try {
    await page.route("**/*", route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    const start = performance.now();
    await page.goto(origin + "/?state=WI&tab=map", { waitUntil: "domcontentloaded" });
    const table = page.getByRole("region", { name: "WI county results table" });
    const rows = table.locator("tbody tr");
    await expect(rows).toHaveCount(2);
    // A successful filter measures a working interaction, not just SSR markup.
    await expect(async () => {
      await table.locator("#result-search").fill("Waukesha");
      await expect(rows).toHaveCount(1, { timeout: 500 });
    }).toPass({ timeout: 10000 });
    const filterMs = Math.round(performance.now() - start);
    await page.waitForLoadState("networkidle");
    const sizes = await page.evaluate(measureWorkspaceLoad);
    const switchStart = performance.now();
    await page.locator(".state-switcher .state-button", { hasText: "Minnesota" }).click();
    await page.getByRole("region", { name: "MN county results table" }).waitFor();
    return { ...sizes, filterMs, switchMs: Math.round(performance.now() - switchStart) };
  } finally {
    await page.close();
  }
}

try {
  await app.prepare();
  server.listen(0, host);
  await once(server, "listening");
  const origin = "http://" + host + ":" + server.address().port;
  browser = await chromium.launch();
  await sample(origin);
  const runs = [];
  for (let i = 0; i < 5; i++) runs.push(await sample(origin));
  console.table(runs);
  const median = Object.fromEntries(Object.keys(runs[0]).map(key =>
    [key, runs.map(run => run[key]).sort((a, b) => a - b)[2]]));
  console.log("Median", median);
  for (const [key, budget] of Object.entries(workspaceBudget)) {
    expect(median[key], key).toBeGreaterThan(0);
    expect(median[key], key).toBeLessThanOrEqual(budget);
  }
} finally {
  await browser?.close();
  server.close();
  server.closeAllConnections();
  await app.close();
}
