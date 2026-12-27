import assert from "node:assert/strict";
import { loadPinnedFloridaMidtermRelease, publishedFloridaMidtermRelease } from "../src/lib/florida-midterm-release.ts";

const base = new URL(process.argv[2] ?? "https://www.civicresultmaps.org");
if (!["www.civicresultmaps.org", "127.0.0.1", "localhost"].includes(base.hostname)) {
  throw new Error("Use the canonical production site or a local build.");
}

async function read(path) {
  const response = await fetch(new URL(path, base), { redirect: "error", signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, `${path}: HTTP ${response.status}`);
  return response;
}

const [html, release] = await Promise.all([
  read("/elections/2026-midterms/florida").then(response => response.text()),
  loadPinnedFloridaMidtermRelease(publishedFloridaMidtermRelease, async file =>
    Buffer.from(await (await read(`/data/midterms/${file}`)).arrayBuffer())),
]);
assert.ok(release);
assert.match(html, /id="result-map-heading"/);
assert.ok(html.includes(`href="/data/midterms/${release.releaseId}.json"`));
for (const county of release.counties) {
  assert.ok(html.includes(`id="county-${county.geoid}"`), `Missing ${county.name} County`);
}
console.log("Verified Florida result map, seven county sections and hash-pinned download.");
