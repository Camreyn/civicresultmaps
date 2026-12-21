import assert from "node:assert/strict";
import test from "node:test";
import {
  canvassUrl, countyRoster, parseUnofficial, pins, readSecretaryTable,
  readStatewideTable, stateTreasurer as office, verifyPrintedTotals,
} from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { compareStateTreasurer } from "../../scripts/review-al-2026-state-treasurer.mjs";

// Fictional counts. The Secretary of State grid on the same pages has a different gap.
const gaps = ["Bullock", "Conecuh", "Coosa", "Lowndes"];
async function fixture() {
  const roster = await countyRoster();
  const names = [...roster.keys()].sort();
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const codes = [...first, ...names.filter(n => !first.includes(n))];
  const rows = [
    ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
      "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"],
    [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00101500", "SECRETARY OF STATE",
      "003", "Write-In", 9, "NON"],
  ];
  const parts = names.map(name => {
    const code = String(codes.indexOf(name) + 1).padStart(2, "0");
    const base = [1001305, "2026 GENERAL ELECTION", code, name, "00101600", "STATE TREASURER"];
    rows.push([...base, "001", "Rosilyn Houston", 10, "DEM"], [...base, "002", "Young Boozer", 20, "REP"],
      [...base, "003", "Write-In", 0, "NON"]);
    const counts = gaps.includes(name) ? [12, 18, null] : [10, 20, name === "Perry" ? 1 : 0];
    return { name, counts, page: name > "Hale" ? 12 : 11 };
  });
  const scan = {
    version: 1, state: "AL", electionDate: "2026-11-03", authority: "Alabama State Canvassing Board",
    certifiedOn: "2026-11-23", signaturePage: 211, sourceUrl: canvassUrl, sourceSha256: pins["canvass.pdf"],
    contestId: "00101600", contestName: "State Treasurer", totalPage: 11,
    columns: ["Rosilyn Houston", "Young Boozer", "Write-In"], totals: [678, 1332, 1], parts,
  };
  return { roster, rows, scan };
}

test("Treasurer: compare both candidates in all four gap counties and keep Perry's printed write-in", async () => {
  const { rows, roster, scan } = await fixture();
  const { signed, controls } = readStatewideTable(office, scan, roster);
  const compare = () => compareStateTreasurer(parseUnofficial(office, rows, roster), signed, roster, controls);
  const report = compare();
  assert.deepEqual([report.counties, report.comparableCells, report.changedCounties], [67, 197, 5]);
  assert.deepEqual(report.unprinted.map(c => [
    c.label, c.from, c.to, c.delta, c.workbookCell, c.canvassPage, c.transcriptionPointer,
  ]).sort(), [
    ["Bullock", 0, null, null, "AllResults!I20", 11, "/parts/5/counts/2"],
    ["Conecuh", 0, null, null, "AllResults!I56", 11, "/parts/17/counts/2"],
    ["Coosa", 0, null, null, "AllResults!I59", 11, "/parts/18/counts/2"],
    ["Lowndes", 0, null, null, "AllResults!I131", 12, "/parts/42/counts/2"],
  ]);
  assert.deepEqual(report.changes.map(c => [c.label, c.choiceId, c.delta]).sort(), [
    ...gaps.flatMap(name => [[name, "boozer", -2], [name, "houston", 2]]),
    ["Perry", "treasurer-write-in", 1],
  ]);
  assert.equal(report.voteDelta, 1);
  rows.find(row => row[3] === "Lowndes" && row[6] === "003")[8] = 5;
  assert.equal(compare().voteDelta, -4, "Use printed totals, not a sum of comparable changes");
});

test("Treasurer: reject a filled or misplaced blank and changed controls", async () => {
  const { scan, roster } = await fixture();
  const read = table => readStatewideTable(office, table, roster);
  assert.throws(() => verifyPrintedTotals(office, read(scan).controls), /signed Total row/);
  for (const change of [
    ...gaps.map(name => t => { t.parts.find(p => p.name === name).counts[2] = 0; }),
    t => { t.parts.find(p => p.name === "Perry").counts[2] = null; },
    t => { t.parts.find(p => p.name === "Coosa").counts[0] = null; },
    t => { t.totals[0]++; t.totals[1]--; },
    t => { t.parts[33].page = 11; },
    t => { t.parts[2].name = "Baldwin"; },
    t => { t.columns.reverse(); },
  ]) {
    const copy = structuredClone(scan);
    change(copy);
    assert.throws(() => read(copy));
  }
});

test("Treasurer: reject the adjacent Secretary of State table or the wrong edition", async () => {
  const { rows, scan, roster } = await fixture();
  assert.throws(() => readSecretaryTable(scan, roster), /Wrong Secretary of State canvass/);
  for (const wrong of [
    { contestId: "00101500" }, { contestName: "Secretary Of State" }, { totalPage: 7 },
    { certifiedOn: "2026-11-05" }, { sourceSha256: pins["manifest.json"] }, { signaturePage: 12 },
  ]) assert.throws(() => readStatewideTable(office, { ...scan, ...wrong }, roster));

  for (const [column, value] of [
    [2, "01"], [4, "00101500"], [5, "SECRETARY OF STATE"], [7, "Wayne Rogers"], [8, null], [9, "REP"],
  ]) {
    const copy = structuredClone(rows);
    copy[2][column] = value;
    assert.throws(() => parseUnofficial(office, copy, roster));
  }
  assert.throws(() => parseUnofficial(office, rows.slice(0, -1), roster), /Missing workbook choice/);
  assert.throws(() => parseUnofficial(office, [...rows, rows[2]], roster), /Duplicate/);
});
