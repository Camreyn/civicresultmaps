import { strict as assert } from "node:assert";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { checkArlington, checkCoverage, countyPage, headingId, office, winnersUrl } from "./va-2026-arlington.mjs";
import { digest, readVirginiaExport, sourceId, authority, sourceUrl } from "./va-2026-export.mjs";

const api = "https://enr.elections.virginia.gov/results/public/api/elections/";
const stateUrl = api + "virginia/2026-November-General";
const localityUrl = api + "arlington-county/2026-November-General";
const folder = ".etl/midterms/2026/va/" + sourceId + "/reviews/arlington";

async function download(url) {
  const response = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(45000) });
  assert(response.ok, "Virginia report unavailable: " + response.status);
  const limit = url === sourceUrl ? 50 * 1024 * 1024 : 2 * 1024 * 1024;
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    assert(length <= limit, "Virginia report exceeds size limit");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  return url === sourceUrl ? digest(bytes) : bytes.toString("utf8");
}

// Capture the displayed county table only. Never click through to individual
// voting locations or use rounded UI percentages to reconstruct counts.
export async function readDisplay(page) {
  const heading = page.getByRole("heading", { name: office, exact: true });
  await heading.waitFor({ timeout: 30000 });
  const region = page.locator('[id="' + headingId.replace(/^contest-/, "") + '_content"]');
  const table = region.getByRole("table");
  await table.getByRole("rowheader", { name: "Write-In", exact: true }).waitFor({ timeout: 15000 });
  return {
    url: page.url(),
    headingId: await heading.getAttribute("id"),
    office: await heading.innerText(),
    election: await page.getByRole("heading", { name: "2026 November General", exact: true }).innerText(),
    status: await page.getByRole("heading", { name: /^official results$/i }).innerText(),
    roundType: await region.getByText("Ranked Choice Contest", { exact: true }).innerText(),
    mediaExport: await page.getByRole("link", { name: "Media Export" }).evaluate(a => a.href),
    table: await table.evaluate(t => Array.from(t.rows, row => Array.from(row.cells, cell => cell.innerText))),
  };
}

async function capture() {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    page.setDefaultTimeout(10000);
    const [state, locality] = await Promise.all([stateUrl, localityUrl].map(download));
    const report = winnersUrl(JSON.parse(state));
    await page.goto(countyPage, { waitUntil: "domcontentloaded" });
    const display = await readDisplay(page);
    // Verify the linked export bytes during the same observation, without
    // keeping another copy. Reject a publication change during capture.
    const [winners, sourceSha256] = await Promise.all([download(report), download(sourceUrl)]);
    const after = await Promise.all([stateUrl, localityUrl].map(download));
    return {
      sourceSha256, capturedAt: new Date().toISOString(), state, locality, display,
      winnersUrl: report, winners, closingMetadataDigests: after.map(digest),
    };
  } finally {
    await browser.close();
  }
}

export function review(revision, bytes, expected) {
  assert.equal(digest(bytes), expected, "Evidence digest mismatch");
  const saved = JSON.parse(bytes);
  assert.deepEqual(saved.closingMetadataDigests, [digest(saved.state), digest(saved.locality)],
    "ENR publication changed during review");
  const evidence = { ...saved, state: JSON.parse(saved.state), locality: JSON.parse(saved.locality) };
  const result = checkArlington(revision, evidence);
  return {
    event: revision.artifact.event.id, state: "VA", authority,
    reviewScope: "Arlington County Board Round 1", scopeStatus: "reconciled",
    combinedCoverage: checkCoverage(revision, result),
    originalExportStatus: revision.exportStatus, originalExclusions: revision.unsupportedContests,
    publicationEligible: false, certificationVerified: false,
    sourceUrl, sourceSha256: revision.sourceSha256, sourceUpdatedAt: revision.sourceUpdatedAt,
    retrievalId: revision.retrievalId, normalizationId: revision.normalizationId,
    artifactSha256: revision.artifactSha256, parserSha256: revision.parserSha256,
    capturedAt: saved.capturedAt, evidenceSha256: expected, publicationDate: evidence.state.publishDate,
    displayUrl: countyPage, stateUrl, localityUrl, winnersUrl: saved.winnersUrl,
    result,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({
    options: { workspace: { type: "string" }, capture: { type: "boolean" }, replay: { type: "string" } },
    allowPositionals: true,
  });
  assert.equal(positionals.length, 2, "Supply one retrieval and normalization run ID pair");
  assert(Boolean(values.capture) !== (values.replay !== undefined), "Select --capture or --replay=<sha256>");
  if (values.replay !== undefined) assert.match(values.replay, /^[a-f0-9]{64}$/);
  const root = values.workspace ?? process.cwd();
  const revision = await readVirginiaExport(root, ...positionals);
  const file = hash => path.join(root, folder, hash + ".json");
  const bytes = values.capture
    ? Buffer.from(JSON.stringify(await capture()) + "\n")
    : await readFile(file(values.replay));
  const expected = values.replay ?? digest(bytes);
  const report = review(revision, bytes, expected);
  if (values.capture) {
    await mkdir(path.join(root, folder), { recursive: true });
    await writeFile(file(expected), bytes, { flag: "wx" });
  }
  console.log(JSON.stringify(report, null, 2));
}
