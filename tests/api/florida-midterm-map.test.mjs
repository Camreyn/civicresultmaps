import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as mapHelpers from "../../src/lib/florida-midterm-map.ts";
import * as snapshotHelpers from "../../src/lib/florida-midterm-snapshot.ts";
import { buildFloridaMidtermMapCounties, floridaMidtermMapRaces, snapshotMapLead } from "../../src/lib/florida-midterm-map.ts";
import { loadFloridaCountyMapGeometry, projectFloridaCountyMapGeometry } from "../../src/lib/florida-midterm-map-geometry.ts";
import { loadFloridaMidtermRelease } from "../../src/lib/florida-midterm-release.ts";

// Nonpolitical synthetic records only for edge cases; not source evidence.
const choice = (votes, extras = {}) => ({ name: "Synthetic option A", party: null, votes, valueStatus: "reported", coverageRole: "operative", coverageNote: null, ...extras });
const contest = (...choices) => ({ publisherId: null, title: "Synthetic test", kind: "office", reportingArea: "Synthetic only", choices, publishedTotal: null, publishedTotalBasis: "not-reported" });

test("leader semantics preserve reported labels and do not infer parties", () => {
  const lead = snapshotMapLead(contest(choice(9), choice(2, { name: "Synthetic option B", party: "REP" })));
  assert.equal(lead.tone, "other"); assert.equal(lead.choice.name, "Synthetic option A");
  assert.equal(snapshotMapLead(contest(choice(9, { party: "REP" }))).tone, "rep");
  assert.equal(snapshotMapLead(contest(choice(9, { party: "DEM" }))).tone, "dem");
});
test("zero, ties, missing, suppressed and invalid values cannot produce a leader", () => {
  assert.equal(snapshotMapLead(contest(choice(0))).tone, "incomplete");
  assert.equal(snapshotMapLead(contest(choice(4), choice(4))).tone, "tie");
  for (const valueStatus of ["not-reported", "unknown", "suppressed"]) {
    assert.equal(snapshotMapLead(contest(choice(9), choice(null, { valueStatus }))).choice, null);
  }
  for (const votes of [null, -1, Infinity, NaN, 1.2, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(snapshotMapLead(contest(choice(votes))).tone, "incomplete");
  }
  assert.equal(snapshotMapLead(contest()).choice, null);
});
test("noncounting entries never acquire leader status or block reported operative values", () => {
  const result = snapshotMapLead(contest(choice(3), choice(99, { coverageRole: "printed-noncounting" })));
  assert.equal(result.choice.votes, 3);
  assert.equal(snapshotMapLead(contest(choice(99, { coverageRole: "printed-noncounting" }))).choice, null);
});
test("real pinned public derivative maps 35 exact statewide-office slots without changing its bytes or labels", async () => {
  const release = await loadFloridaMidtermRelease(); assert.ok(release);
  const before = JSON.stringify(release);
  const counties = buildFloridaMidtermMapCounties(release);
  assert.equal(counties.length, 7);
  assert.deepEqual(floridaMidtermMapRaces.map((r) => r.id), ["us-senate", "governor", "attorney-general", "chief-financial-officer", "agriculture"]);
  let rows = 0;
  for (const county of counties) {
    const original = release.counties.find((c) => c.geoid === county.geoid);
    assert.equal(county.contests.length, 5);
    assert.deepEqual(county.caveats, original.caveats);
    for (const row of county.contests) {
      assert.equal(row.contest.kind, "office");
      assert.deepEqual(row.contest, original.contests.find((c) => c.title === row.contest.title));
      rows += row.contest.choices.length;
    }
  }
  assert.equal(rows, 133);
  assert.ok(counties.find((c) => c.geoid === "12087").contests.find((c) => c.raceId === "governor").contest.choices[0].name.includes(" & "));
  for (const c of counties.find((c) => c.geoid === "12035").contests) assert.equal(snapshotMapLead(c.contest).tone, "other");
  assert.equal(JSON.stringify(release), before);
  const bytes = await readFile("public/data/midterms/fl-midterms-2026-retained-seven-dec3.json");
  assert.equal(bytes.length, 192243);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), "c056a51fc554a87eb29ccfb37e840dd156f5d0244feb8b51b3d3722efaf3c0e9");
});
test("exact race mapping fails closed on missing, duplicate, fuzzy and wrong-kind titles", async () => {
  const release = await loadFloridaMidtermRelease();
  for (const mutate of [
    (c) => { c.title += " District 1"; },
    (c) => { c.kind = "measure"; },
  ]) {
    const bad = structuredClone(release); mutate(bad.counties[0].contests.find((c) => c.title === "United States Senator"));
    assert.throws(() => buildFloridaMidtermMapCounties(bad), /exact us-senate/);
  }
  const duplicate = structuredClone(release); duplicate.counties[0].contests.push(duplicate.counties[0].contests.find((c) => c.title === "United States Senator"));
  assert.throws(() => buildFloridaMidtermMapCounties(duplicate), /exact us-senate/);
});
test("existing presentation geometry joins all 67 canonical counties and only seven have snapshot data", async () => {
  const shapes = await loadFloridaCountyMapGeometry(); const release = await loadFloridaMidtermRelease();
  assert.equal(shapes.length, 67); assert.equal(new Set(shapes.map((s) => s.geoid)).size, 67);
  for (const county of release.counties) assert.equal(shapes.find((s) => s.geoid === county.geoid)?.name, `${county.name} County`);
  assert.equal(shapes.filter((s) => !release.counties.some((c) => c.geoid === s.geoid)).length, 60);
  for (const shape of shapes) {
    assert.ok(!/NaN|Infinity/.test(shape.path));
    for (const point of shape.path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
      assert.ok(+point[1] >= 170 && +point[1] <= 830 && +point[2] >= 0 && +point[2] <= 510, "No path clipped by SVG viewBox");
    }
  }
});
test("geometry rejects incomplete/duplicate/name-mismatched/out-of-bounds/non-finite input", async () => {
  const source = JSON.parse(await readFile("public/data/national-counties.geojson", "utf8"));
  const fl = { type: "FeatureCollection", features: source.features.filter((f) => f.properties.STATE === "FL") };
  const missing = structuredClone(fl); missing.features.pop(); assert.throws(() => projectFloridaCountyMapGeometry(missing));
  const duplicate = structuredClone(fl); duplicate.features[1] = duplicate.features[0]; assert.throws(() => projectFloridaCountyMapGeometry(duplicate));
  const wrongName = structuredClone(fl); wrongName.features[0].properties.NAME = "Wrong county"; assert.throws(() => projectFloridaCountyMapGeometry(wrongName));
  for (const point of [[0, 0], [NaN, 27], [-82, Infinity], [-82, 27, 0]]) {
    const bad = structuredClone(fl); bad.features[0].geometry = { type: "Polygon", coordinates: [[point, point, point, point]] };
    assert.throws(() => projectFloridaCountyMapGeometry(bad));
  }
});

test("real map JSX server render emits no title-child or HTML diagnostics", async () => {
  // In-memory TSX transform only; no fixture/source data files are generated.
  const source = await readFile("src/app/elections/2026-midterms/florida/florida-result-map.tsx", "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const nativeRequire = createRequire(import.meta.url);
  const module = { exports: {} };
  runInNewContext(compiled, { module, exports: module.exports, require: (id) => {
    if (id === "@/lib/florida-midterm-map") return mapHelpers;
    if (id === "@/app/explorer-actions") return { recordAction: () => assert.fail("No actions on render") };
    if (id === "@/lib/florida-midterm-snapshot") return snapshotHelpers;
    if (id === "./result-map.module.css") return { __esModule: true, default: {} };
    return nativeRequire(id);
  } });
  const props = { counties: buildFloridaMidtermMapCounties(await loadFloridaMidtermRelease()), shapes: await loadFloridaCountyMapGeometry() };
  const errors = []; const oldError = console.error;
  let html;
  try { console.error = (...args) => errors.push(args.map(String).join(" ")); html = renderToStaticMarkup(React.createElement(module.exports.FloridaResultMap, props)); }
  finally { console.error = oldError; }
  assert.equal(errors.length, 0, errors[0]);
  assert.equal((html.match(/data-geoid=/g) ?? []).length, 67);
  assert.equal((html.match(/<title>/g) ?? []).length, 67);
  assert.ok(html.includes("No snapshot data"));
});
