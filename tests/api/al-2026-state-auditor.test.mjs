import assert from "node:assert/strict";
import test from "node:test";
import {
  canvassUrl, countyRoster, parseUnofficial, pins,
  readStatewideTable, stateAuditor as office, verifyPrintedTotals,
} from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { compareStateAuditor } from "../../scripts/review-al-2026-state-auditor.mjs";

// Fictional counts. The adjacent Agriculture contest also has a Write-In column.
const gaps = ["Bullock", "Conecuh", "Lowndes", "Perry", "Sumter"];
async function fixture() {
  const roster = await countyRoster();
  const names = [...roster.keys()].sort();
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const codes = [...first, ...names.filter(n => !first.includes(n))];
  const rows = [
    ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
      "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"],
    [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00102300", "COMMISSIONER OF AGRICULTURE AND INDUSTRIES",
      "003", "Write-In", 9, "NON"],
  ];
  const parts = names.map(name => {
    const code = String(codes.indexOf(name) + 1).padStart(2, "0");
    const base = [1001305, "2026 GENERAL ELECTION", code, name, "00101700", "STATE AUDITOR"];
    rows.push([...base, "001", "Violet Edwards", 10, "DEM"], [...base, "002", "Andrew Sorrell", 20, "REP"],
      [...base, "003", "Write-In", 0, "NON"]);
    const counts = gaps.includes(name) ? [12, 18, null] : [10, 20, name === "Coosa" ? 1 : 0];
    return { name, counts, page: name > "Hale" ? 14 : 13 };
  });
  const scan = {
    version: 1, state: "AL", electionDate: "2026-11-03", authority: "Alabama State Canvassing Board",
    certifiedOn: "2026-11-23", signaturePage: 211, sourceUrl: canvassUrl, sourceSha256: pins["canvass.pdf"],
    contestId: "00101700", contestName: "State Auditor", totalPage: 13,
    columns: ["Violet Edwards", "Andrew Sorrell", "Write-In"], totals: [680, 1330, 1], parts,
  };
  return { roster, rows, scan };
}

test("Auditor: keep five blanks distinct from workbook zeroes and Coosa's printed write-in", async () => {
  const { rows, roster, scan } = await fixture();
  const { signed, controls } = readStatewideTable(office, scan, roster);
  const compare = () => compareStateAuditor(parseUnofficial(office, rows, roster), signed, roster, controls);
  const report = compare();
  assert.deepEqual([report.counties, report.comparableCells, report.changedCounties], [67, 196, 6]);
  assert.deepEqual(report.unprinted.map(c => [
    c.label, c.from, c.to, c.delta, c.workbookCell, c.canvassPage, c.transcriptionPointer,
  ]).sort(), [
    ["Bullock", 0, null, null, "AllResults!I20", 13, "/parts/5/counts/2"],
    ["Conecuh", 0, null, null, "AllResults!I56", 13, "/parts/17/counts/2"],
    ["Lowndes", 0, null, null, "AllResults!I131", 14, "/parts/42/counts/2"],
    ["Perry", 0, null, null, "AllResults!I161", 14, "/parts/52/counts/2"],
    ["Sumter", 0, null, null, "AllResults!I182", 14, "/parts/59/counts/2"],
  ]);
  assert.deepEqual(report.changes.map(c => [c.label, c.choiceId, c.delta]).sort(), [
    ...gaps.flatMap(name => [[name, "edwards", 2], [name, "sorrell", -2]]),
    ["Coosa", "auditor-write-in", 1],
  ].sort());
  assert.equal(report.voteDelta, 1);
  rows.find(row => row[3] === "Perry" && row[6] === "003")[8] = 5;
  assert.equal(compare().voteDelta, -4, "Use printed totals, not just comparable changes");
});

test("Auditor: reject a single misread digit, invalid counts and misplaced blanks", async () => {
  const { scan, roster } = await fixture();
  const read = table => readStatewideTable(office, table, roster);
  assert.throws(() => verifyPrintedTotals(office, read(scan).controls), /signed Total row/);
  for (const change of [
    ...gaps.map(name => t => { t.parts.find(p => p.name === name).counts[2] = 0; }),
    t => { t.parts.find(p => p.name === "Randolph").counts[1]++; },
    t => { t.parts.find(p => p.name === "Autauga").counts[2] = null; },
    t => { t.parts.find(p => p.name === "Sumter").counts[0] = null; },
    t => { t.totals[0]++; t.totals[1]--; },
    t => { t.parts[33].page = 13; },
    t => { t.parts[2].name = "Baldwin"; },
    t => { t.columns.reverse(); },
  ]) {
    const copy = structuredClone(scan);
    change(copy);
    assert.throws(() => read(copy));
  }
});

test("Auditor: reject the neighboring Agriculture race, source substitutions and incomplete returns", async () => {
  const { rows, scan, roster } = await fixture();
  for (const wrong of [
    { contestId: "00102300" }, { contestName: "Commissioner Of Agriculture And Industries" },
    { columns: ["Ron Sparks", "Corey Hill", "Write-In"] }, { totalPage: 11 },
    { certifiedOn: "2026-11-05" }, { sourceSha256: pins["manifest.json"] }, { signaturePage: 14 },
  ]) assert.throws(() => readStatewideTable(office, { ...scan, ...wrong }, roster));

  for (const [column, value] of [
    [2, "01"], [4, "00102300"], [5, "COMMISSIONER OF AGRICULTURE AND INDUSTRIES"],
    [7, "Ron Sparks"], [8, null], [9, "REP"],
  ]) {
    const copy = structuredClone(rows);
    copy[2][column] = value;
    assert.throws(() => parseUnofficial(office, copy, roster));
  }
  assert.throws(() => parseUnofficial(office, rows.slice(0, -1), roster), /Missing workbook choice/);
  assert.throws(() => parseUnofficial(office, [...rows, rows[2]], roster), /Duplicate/);
});
