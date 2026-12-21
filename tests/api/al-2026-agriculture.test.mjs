import assert from "node:assert/strict";
import test from "node:test";
import {
  canvassUrl, countyRoster, parseUnofficial, pins,
  readStatewideTable, agriculture as office, stateAuditor, verifyPrintedTotals,
} from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { compareAgriculture } from "../../scripts/review-al-2026-agriculture.mjs";

// Fictional counts. These counties have unprinted Auditor write-ins but printed Agriculture write-ins.
const printed = ["Bullock", "Lowndes", "Perry", "Sumter"];
async function fixture() {
  const roster = await countyRoster();
  const names = [...roster.keys()].sort();
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const codes = [...first, ...names.filter(n => !first.includes(n))];
  const rows = [
    ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
      "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"],
    [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00101700", "STATE AUDITOR",
      "003", "Write-In", 9, "NON"],
  ];
  const parts = names.map(name => {
    const code = String(codes.indexOf(name) + 1).padStart(2, "0");
    const base = [1001305, "2026 GENERAL ELECTION", code, name, "00102300",
      "COMMISSIONER OF AGRICULTURE AND INDUSTRIES"];
    rows.push([...base, "001", "Ron Sparks", 10, "DEM"], [...base, "002", "Corey Hill", 20, "REP"],
      [...base, "003", "Write-In", 0, "NON"]);
    const counts = name === "Conecuh" ? [12, 18, null] : [10, 20, printed.includes(name) ? 1 : 0];
    return { name, counts, page: name > "Hale" ? 14 : 13 };
  });
  const scan = {
    version: 1, state: "AL", electionDate: "2026-11-03", authority: "Alabama State Canvassing Board",
    certifiedOn: "2026-11-23", signaturePage: 211, sourceUrl: canvassUrl, sourceSha256: pins["canvass.pdf"],
    contestId: "00102300", contestName: "Commissioner Of Agriculture And Industries", totalPage: 13,
    columns: ["Ron Sparks", "Corey Hill", "Write-In"], totals: [672, 1338, 4], parts,
  };
  return { roster, rows, scan };
}

test("Agriculture: compare 200 cells, preserving just Conecuh's unprinted write-in", async () => {
  const { rows, scan, roster } = await fixture();
  const { signed, controls } = readStatewideTable(office, scan, roster);
  const compare = () => compareAgriculture(parseUnofficial(office, rows, roster), signed, roster, controls);
  const report = compare();
  assert.deepEqual([report.counties, report.comparableCells, report.changedCounties], [67, 200, 5]);
  assert.deepEqual(report.unprinted, [{
    unitId: "01035", label: "Conecuh", choiceId: "agriculture-write-in", from: 0, to: null, delta: null,
    workbookCell: "AllResults!I56", canvassPage: 13, transcriptionPointer: "/parts/17/counts/2",
  }]);
  assert.deepEqual(report.changes.map(c => [c.label, c.choiceId, c.delta]).sort(), [
    ["Conecuh", "sparks", 2], ["Conecuh", "hill", -2],
    ...printed.map(name => [name, "agriculture-write-in", 1]),
  ].sort());
  assert.equal(report.voteDelta, 4);
  rows.find(r => r[3] === "Conecuh" && r[6] === "003")[8] = 5;
  assert.equal(compare().voteDelta, -1, "Statewide change must use printed totals");
});

test("Agriculture: reject extra blanks, filled gaps, shifted pages and mismatched totals", async () => {
  const { scan, roster } = await fixture();
  const read = table => readStatewideTable(office, table, roster);
  assert.throws(() => verifyPrintedTotals(office, read(scan).controls), /signed Total row/);
  for (const change of [
    t => { t.parts.find(p => p.name === "Conecuh").counts[2] = 0; },
    t => { t.parts.find(p => p.name === "Conecuh").counts[0] = null; },
    ...printed.map(name => t => { t.parts.find(p => p.name === name).counts[2] = null; t.totals[2]--; }),
    t => { t.parts[33].page = 13; },
    t => { t.parts[0].counts[1]++; },
    t => { t.totals[0]++; t.totals[1]--; },
    t => { t.parts.pop(); },
    t => { t.columns.reverse(); },
  ]) {
    const copy = structuredClone(scan);
    change(copy);
    assert.throws(() => read(copy));
  }
});

test("Agriculture: reject Auditor substitutions on the same pages and invalid workbook choices", async () => {
  const { rows, scan, roster } = await fixture();
  assert.throws(() => readStatewideTable(stateAuditor, scan, roster), /Wrong State Auditor canvass/);
  for (const wrong of [
    { contestId: "00101700" }, { contestName: "State Auditor" },
    { columns: ["Violet Edwards", "Andrew Sorrell", "Write-In"] }, { totalPage: 11 },
    { certifiedOn: "2026-11-05" }, { sourceSha256: pins["manifest.json"] }, { signaturePage: 14 },
  ]) assert.throws(() => readStatewideTable(office, { ...scan, ...wrong }, roster));

  for (const [column, value] of [
    [2, "01"], [4, "00101700"], [5, "STATE AUDITOR"], [7, "Violet Edwards"], [8, null], [9, "REP"],
  ]) {
    const copy = structuredClone(rows);
    copy[2][column] = value;
    assert.throws(() => parseUnofficial(office, copy, roster));
  }
  assert.throws(() => parseUnofficial(office, rows.slice(0, -1), roster), /Missing workbook choice/);
  assert.throws(() => parseUnofficial(office, [...rows, rows[2]], roster), /Duplicate/);
});
