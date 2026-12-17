import assert from "node:assert/strict";
import test from "node:test";
import {
  canvassUrl, countyRoster, parseUnofficial, pins, readSecretaryTable,
  secretaryOfState as office, verifyPrintedTotals,
} from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { compareSecretaryOfState } from "../../scripts/review-al-2026-secretary-of-state.mjs";

// Fictional counts. The adjacent State Treasurer table has different gaps.
async function fixture() {
  const roster = await countyRoster();
  const names = [...roster.keys()].sort();
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const codes = [...first, ...names.filter(n => !first.includes(n))];
  const rows = [
    ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
      "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"],
    [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00101600", "STATE TREASURER",
      "003", "Write-In", 9, "NON"],
  ];
  const parts = names.map(name => {
    const code = String(codes.indexOf(name) + 1).padStart(2, "0");
    const base = [1001305, "2026 GENERAL ELECTION", code, name, "00101500", "SECRETARY OF STATE"];
    rows.push([...base, "001", "Wayne Rogers", 10, "DEM"], [...base, "002", "Caroleene Dobson", 20, "REP"],
      [...base, "003", "Write-In", 0, "NON"]);
    const counts = name === "Perry" ? [12, 18, null] : [10, 20, name === "Bullock" ? 1 : 0];
    return { name, counts, page: name > "Hale" ? 12 : 11 };
  });
  const scan = {
    version: 1, state: "AL", electionDate: "2026-11-03", authority: "Alabama State Canvassing Board",
    certifiedOn: "2026-11-23", signaturePage: 211, sourceUrl: canvassUrl, sourceSha256: pins["canvass.pdf"],
    contestId: "00101500", contestName: "Secretary Of State", totalPage: 11,
    columns: ["Wayne Rogers", "Caroleene Dobson", "Write-In"], totals: [672, 1338, 1], parts,
  };
  return { roster, rows, scan };
}

function compare({ roster, rows, scan }) {
  const { signed, controls } = readSecretaryTable(scan, roster);
  return compareSecretaryOfState(parseUnofficial(office, rows, roster), signed, roster, controls);
}

test("Secretary of State: preserve Perry's two offsetting changes and unprinted write-in", async () => {
  const data = await fixture();
  const report = compare(data);
  assert.deepEqual([report.counties, report.comparableCells, report.changedCounties], [67, 200, 2]);
  assert.deepEqual(report.changes.map(c => [c.label, c.choiceId, c.delta, c.canvassPage]).sort(), [
    ["Bullock", "sos-write-in", 1, 11], ["Perry", "dobson", -2, 12], ["Perry", "rogers", 2, 12],
  ]);
  assert.deepEqual(report.unprinted, [{
    unitId: "01105", label: "Perry", choiceId: "sos-write-in", from: 0, to: null, delta: null,
    workbookCell: "AllResults!I161", canvassPage: 12, transcriptionPointer: "/parts/52/counts/2",
  }]);
  assert.equal(report.voteDelta, 1);
  data.rows[160][8] = 5;
  assert.equal(compare(data).voteDelta, -4, "Statewide change must use the printed totals");
});

test("Secretary of State: reject blanks anywhere else, crossed columns and wrong printed totals", async () => {
  const { roster, scan } = await fixture();
  const { controls } = readSecretaryTable(scan, roster);
  assert.throws(() => verifyPrintedTotals(office, controls), /signed Total row/);
  for (const alter of [
    t => { t.parts.find(p => p.name === "Perry").counts[2] = 0; },
    t => { t.parts.find(p => p.name === "Sumter").counts[2] = null; },
    t => { t.parts.find(p => p.name === "Perry").counts[1] = null; },
    t => { t.columns.reverse(); },
    t => { t.totals[0]++; t.totals[1]--; },
    t => { t.parts[1].name = "Autauga"; },
    t => { t.parts.pop(); },
    t => { t.parts[33].page = 11; },
  ]) {
    const copy = structuredClone(scan);
    alter(copy);
    assert.throws(() => readSecretaryTable(copy, roster));
  }
});

test("Secretary of State: reject a different contest, source or certification record", async () => {
  const { roster, scan, rows } = await fixture();
  for (const wrong of [
    { contestId: "00101600" }, { contestName: "State Treasurer" }, { totalPage: 7 },
    { signaturePage: 11 }, { certifiedOn: "2026-11-05" }, { sourceSha256: pins["manifest.json"] },
  ]) assert.throws(() => readSecretaryTable({ ...scan, ...wrong }, roster));

  for (const [column, value] of [
    [2, "01"], [4, "00101600"], [5, "STATE TREASURER"], [7, "Rosilyn Houston"], [8, null], [9, "REP"],
  ]) {
    const copy = structuredClone(rows);
    copy[2][column] = value;
    assert.throws(() => parseUnofficial(office, copy, roster));
  }
  assert.throws(() => parseUnofficial(office, rows.slice(0, -1), roster), /Missing workbook choice/);
  assert.throws(() => parseUnofficial(office, [...rows, rows[2]], roster), /Duplicate/);
});
