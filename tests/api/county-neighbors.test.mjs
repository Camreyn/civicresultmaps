import assert from "node:assert/strict";
import test from "node:test";
import { getCountyNeighbors } from "../../src/lib/county-neighbors.ts";

test("county neighbor lookup resolves canonical records and sorts by shared length", () => {
  const result = getCountyNeighbors("55025");
  assert.ok(result);
  assert.equal(result.county.displayName, "Dane County");
  assert.deepEqual(result.neighbors.map((neighbor) => neighbor.fips), [
    "55021", "55045", "55055", "55049", "55105", "55111", "55027",
  ]);
  assert.deepEqual(result.neighbors.map((neighbor) => neighbor.sharedMeters), [
    59166, 39638, 38909, 38743, 29068, 16847, 9689,
  ]);
  assert.equal(result.neighbors[0].href, "/county/55021");
  assert.equal(result.neighbors[0].stateHref, "/states/wisconsin");
  assert.equal(result.source.authority, "U.S. Census Bureau");
  assert.match(result.source.url, /county_adjacency2026\.txt$/);
});

test("neighbor lookup keeps canonical cross-state links and point contacts", () => {
  const result = getCountyNeighbors("54003");
  assert.ok(result);
  const crossState = result.neighbors.find((neighbor) => neighbor.state !== "WV");
  assert.ok(crossState);
  assert.equal(crossState.state, "MD");
  assert.equal(crossState.stateHref, "/states/maryland");

  const pointContact = getCountyNeighbors("54003")?.neighbors.find((neighbor) => neighbor.sharedMeters === 0);
  assert.ok(pointContact);
  assert.equal(pointContact.sharedMeters, 0);
});

test("isolated Hawaii counties return an explicit empty neighbor list", () => {
  const result = getCountyNeighbors("15001");
  assert.ok(result);
  assert.equal(result.county.state, "HI");
  assert.deepEqual(result.neighbors, []);
});

test("invalid or non-canonical FIPS values do not resolve", () => {
  assert.equal(getCountyNeighbors("5502"), null);
  assert.equal(getCountyNeighbors("55025x"), null);
  assert.equal(getCountyNeighbors("99999"), null);
});

test("client selector receives no national adjacency index", async () => {
  const source = await import("node:fs/promises").then(({ readFile }) =>
    readFile("src/app/county/county-neighbors-selector.tsx", "utf8"));
  assert.doesNotMatch(source, /county-neighbors\.json/);
  assert.doesNotMatch(source, /neighborsArtifact/);
});

