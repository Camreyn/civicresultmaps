// Reproduce the public index from a reviewed, pinned U.S. Census Bureau file.
// Raw input is retained separately so CI can verify the index without a network.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import registry from "../data/canonical-jurisdictions.json" with { type: "json" };

const source = {
  authority: "U.S. Census Bureau",
  title: "2026 County Adjacency File",
  url: "https://www2.census.gov/geo/docs/reference/county_adjacency/county_adjacency2026.txt",
  documentation: "https://www.census.gov/geographies/reference-files/2026/geo/county-adjacency.html",
  sha256: "a8ad0d26f5a17deebcc2907633a70dfaf73c4c953c42a74ead4748f076c22015",
  artifact: "data/geography/county_adjacency2026.txt",
  parser: "scripts/build-county-neighbors.mjs",
  vintage: 2026,
  grain: "County or county equivalent, 50 states and DC. Current geography, not an election-year crosswalk.",
  caveat: "Official adjacency can cross water. Zero meters indicates point contact. Not a measure of travel distance.",
};
const output = "data/county-neighbors.json";
const args = process.argv.slice(2);
assert.ok(args.length <= 1 && (!args.length || ["--download", "--check"].includes(args[0])));
const download = args[0] === "--download";
async function fetchFile() {
  const response = await fetch(source.url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Census returned HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}
const bytes = download ? await fetchFile() : await readFile(source.artifact);
assert.equal(createHash("sha256").update(bytes).digest("hex"), source.sha256, "Review the changed Census file before updating the index");
const [header, ...lines] = bytes.toString("utf8").trimEnd().split(/\r?\n/);
assert.equal(header, "County Name|County GEOID|Neighbor Name|Neighbor GEOID|Length");
const valid = new Set(registry.jurisdictions.map(row => row.fips));
const rows = new Map();
const isolated = new Set();
for (const line of lines) {
  const columns = line.split("|");
  assert.equal(columns.length, 5);
  const [, county, , neighbor, length] = columns;
  assert.match(county, /^\d{5}$/);
  if (/^(60|66|69|72|78)/.test(county)) continue; // Territories are outside the current county registry.
  assert.ok(valid.has(county), `Unknown county ${county}`);
  if (!rows.has(county)) rows.set(county, new Map());
  const adjacent = rows.get(county);
  if (!neighbor) {
    assert.ok(!isolated.has(county) && adjacent.size === 0 && !length);
    isolated.add(county);
    continue;
  }
  assert.ok(valid.has(neighbor) && county !== neighbor && !adjacent.has(neighbor) && !isolated.has(county));
  assert.match(length, /^\d+$/);
  adjacent.set(neighbor, Number(length));
}
assert.equal(rows.size, valid.size);
let links = 0;
let points = 0;
for (const [county, adjacent] of rows) {
  for (const [neighbor, meters] of adjacent) {
    assert.equal(rows.get(neighbor)?.get(county), meters, `Non-reciprocal edge: ${county}, ${neighbor}`);
    links++;
    if (!meters) points++;
  }
}
const counts = { counties: rows.size, directedLinks: links, pointContacts: points, isolated: isolated.size };
assert.deepEqual(counts, { counties: 3144, directedLinks: 18572, pointContacts: 696, isolated: 3 });
const neighbors = Object.fromEntries([...rows].map(([id, adjacent]) => [id, [...adjacent]]));
const json = JSON.stringify({ source, counts, neighbors }) + "\n";
if (args[0] === "--check") {
  assert.ok(await readFile(output, "utf8") === json, "Run node scripts/build-county-neighbors.mjs to regenerate index");
} else {
  if (download) {
    await mkdir("data/geography", { recursive: true });
    await writeFile(source.artifact, bytes);
  }
  await writeFile(output, json);
}
console.log("Verified Census adjacency:", counts);
