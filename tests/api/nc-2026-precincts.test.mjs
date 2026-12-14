import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import test from "node:test";
import { loadPrecinctView, precinctAccess } from "../../src/lib/nc-2026-precincts.ts";

const local = new Headers({ host: "127.0.0.1:3206" });
const query = { county: "37035", contest: "1378" };

test.beforeEach(() => {
  process.env.NODE_ENV = "test";
  process.env.CRM_NC_2026_PRECINCT_REVIEW = "1";
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
});

test("the private review requires explicit local mode and never opens in production", async () => {
  assert.equal(precinctAccess(local), true);
  assert.equal(precinctAccess(new Headers({ host: "civicresultmaps.org" })), false);
  assert.equal(precinctAccess(new Headers({ host: "localhost", origin: "https://example.org" })), false);
  delete process.env.CRM_NC_2026_PRECINCT_REVIEW;
  assert.equal(precinctAccess(local), false);
  assert.equal(await loadPrecinctView(query), null);
  process.env.CRM_NC_2026_PRECINCT_REVIEW = "1";
  process.env.NODE_ENV = "production";
  assert.equal(precinctAccess(local), false);
  assert.equal(await loadPrecinctView(query), null);
});

test("invalid scope and missing files give no view; changed files fail integrity checks", async t => {
  const read = t.mock.method(fs, "readFile", async () => {
    throw Object.assign(new Error("Missing private edition"), { code: "ENOENT" });
  });
  syncBuiltinESMExports();
  try {
    for (const selection of [{ county: "01001" }, { contest: "1378" }, { county: "37035", unit: "01" }]) {
      assert.equal(await loadPrecinctView(selection), null);
    }
    assert.equal(read.mock.callCount(), 0);
    assert.equal(await loadPrecinctView(query), null);
    assert.equal(read.mock.callCount(), 1);
    read.mock.mockImplementation(async () => Buffer.from("{}"));
    await assert.rejects(loadPrecinctView(query), /integrity check failed/);
  } finally {
    read.mock.restore();
    syncBuiltinESMExports();
  }
});

test("the retained edition separates county controls, mapped precincts and table-only units", {
  skip: !existsSync(".etl/county-review/nc-site-county-edition/index.json") && "Private county edition not installed",
}, async () => {
  const county = await loadPrecinctView(query);
  assert.equal(county.counties.length, 100);
  assert.equal(county.stateCertified, false);
  assert.equal(county.unit, null);
  const precinct = await loadPrecinctView({ ...query, unit: "01" });
  assert.equal(precinct.unit.map, true);
  assert.ok(precinct.map.paths.some(path => path.id === "01"));
  assert.ok(precinct.rows.every(row => row.values[0] === row.values.slice(1).reduce((a, b) => a + b, 0)));
  assert.equal(await loadPrecinctView({ ...query, unit: "CV" }), null);
  for (const [county, unit, kind] of [["37089", "CV", "Y"], ["37013", "ABSENTEE", "N"]]) {
    const view = await loadPrecinctView({ county, contest: "1383", unit });
    assert.deepEqual(view.unit, { id: unit, kind, map: false });
    assert.ok(view.rows.length);
    assert.ok(!view.map.paths.some(path => path.id === unit));
  }
});
