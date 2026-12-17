import assert from "node:assert/strict";
import test from "node:test";
import {
  attorneyGeneral as office, canvassUrl, checkStaging, countyRoster, parseSigned,
  parseUnofficial, pins, verifyPrintedTotals,
} from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { compareAttorneyGeneral } from "../../scripts/review-al-2026-attorney-general.mjs";

// Fictional counts. The adjacent Senate table has a different unprinted write-in.
async function fixture() {
  const roster = await countyRoster();
  const names = [...roster.keys()].sort();
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const codes = [...first, ...names.filter(n => !first.includes(n))];
  const sheet = [
    ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
      "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"],
    [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00100900", "UNITED STATES SENATOR",
      "003", "Write-In", 9, "NON"],
  ];
  const lines = ["county\tjones\ttuberville\tgovernor-write-in\twess\tmoore\tsenate-write-in" +
    "\tensler\twahl\tltg-write-in\tmclaughlin\trobertson\tag-write-in"];
  const counties = [];
  for (const name of names) {
    const code = String(codes.indexOf(name) + 1).padStart(2, "0");
    const base = [1001305, "2026 GENERAL ELECTION", code, name, "00101200", "ATTORNEY GENERAL"];
    sheet.push([...base, "001", "Jeff McLaughlin", 3, "DEM"], [...base, "002", "Katherine Robertson", 4, "REP"],
      [...base, "003", "Write-In", 0, "NON"]);
    const sumter = name === "Sumter";
    const dem = sumter ? 5 : 3, rep = sumter ? 3 : 4;
    const writeIn = name === "Bullock" ? 1 : 0;
    lines.push([name, 8, 9, 1, 7, 6, name === "Bullock" ? "-" : 2, 8, 9, 1,
      dem, rep, sumter ? "-" : writeIn].join("\t"));
    counties.push({ name, geoid: roster.get(name), votes: [writeIn, rep, dem], total: dem + rep + writeIn });
  }
  const race = {
    id: "attorney-general", label: "Attorney General", sources: ["table"], counties, total: 471,
    candidates: [
      { id: "ag-write-in", name: "Write-in", party: "", votes: 1 },
      { id: "robertson", name: "Katherine Robertson", party: "R", votes: 267 },
      { id: "mclaughlin", name: "Jeff McLaughlin", party: "D", votes: 203 },
    ],
  };
  const staged = {
    version: 1, state: "AL", electionDate: "2026-11-03", status: "signed_state_canvass",
    authority: "Alabama State Canvassing Board", edition: "Nov. 23, 2026 certified state canvass",
    sources: [{ file: "table", sha256: pins["canvass.pdf"], url: canvassUrl + "#page=7" }],
    contests: [{ id: "us-senate", label: "U.S. Senate", sources: ["table"] }, race],
  };
  return { roster, sheet, lines, staged, race };
}

test("Attorney General: retain both Sumter candidates and Bullock's write-in, never fill Sumter", async () => {
  const { roster, sheet, lines, staged } = await fixture();
  const signed = parseSigned(office, lines.join("\r\n"), roster);
  const controls = checkStaging(office, staged, signed, roster);
  const report = compareAttorneyGeneral(parseUnofficial(office, sheet, roster), signed, roster, controls);
  assert.equal(report.comparableCells, 200);
  assert.equal(report.changedCounties, 2);
  assert.equal(report.voteDelta, 2);
  assert.deepEqual(report.unprinted, [{
    unitId: "01119", label: "Sumter", choiceId: "ag-write-in", from: 0, to: null, delta: null,
    workbookCell: "AllResults!I182", canvassPage: 8, transcriptionLine: 61,
  }]);
  assert.deepEqual(report.changes.map(c => [c.label, c.choiceId, c.delta, c.canvassPage]).sort(), [
    ["Bullock", "ag-write-in", 1, 7],
    ["Sumter", "mclaughlin", 2, 8],
    ["Sumter", "robertson", -1, 8],
  ]);
  assert.throws(() => verifyPrintedTotals(office, controls), /signed Total row/);
});

test("Attorney General: statewide change uses printed controls, not the sum of comparable changes", async () => {
  const { roster, sheet, lines, staged } = await fixture();
  const prior = sheet.find(r => r[3] === "Sumter" && r[6] === "003");
  prior[8] = 5;
  const signed = parseSigned(office, lines.join("\n"), roster);
  const controls = checkStaging(office, staged, signed, roster);
  const report = compareAttorneyGeneral(parseUnofficial(office, sheet, roster), signed, roster, controls);
  assert.equal(report.unprinted[0].from, 5);
  assert.equal(report.unprinted[0].delta, null);
  assert.equal(report.changes.reduce((n, c) => n + c.delta, 0), 2);
  assert.equal(report.voteDelta, -3);
});

test("Attorney General: reject a filled or misplaced blank and a changed staging placeholder", async () => {
  const { roster, lines, staged, race } = await fixture();
  for (const [name, column, value] of [
    ["Sumter", 12, "0"], ["Sumter", 12, ""], ["Sumter", 11, "-"], ["Bullock", 12, "-"],
  ]) {
    const copy = [...lines];
    const i = copy.findIndex(line => line.startsWith(name + "\t"));
    const cells = copy[i].split("\t");
    cells[column] = value;
    copy[i] = cells.join("\t");
    assert.throws(() => parseSigned(office, copy.join("\n"), roster));
  }
  const signed = parseSigned(office, lines.join("\n"), roster);
  race.counties.find(c => c.name === "Sumter").votes[0] = 1;
  assert.throws(() => checkStaging(office, staged, signed, roster), /Staging mismatch: Sumter/);
});

test("Attorney General: require exact workbook and signed contest identities on the shared pages", async () => {
  const { roster, sheet, lines, staged } = await fixture();
  for (const [column, wrong] of [[4, "00100900"], [5, "UNITED STATES SENATOR"], [7, "Everett Wess"], [9, "REP"]]) {
    const copy = structuredClone(sheet);
    copy[2][column] = wrong;
    assert.throws(() => parseUnofficial(office, copy, roster));
  }
  const sumter = sheet.find(r => r[3] === "Sumter" && r[6] === "003");
  sumter[8] = null;
  assert.throws(() => parseUnofficial(office, sheet, roster), /invalid workbook votes/);
  const signed = parseSigned(office, lines.join("\n"), roster);
  for (const change of [
    a => { a.sources[0].url = canvassUrl + "#page=5"; },
    a => { a.contests[1].label = "U.S. Senate"; },
    a => { a.contests[1].candidates[0].id = "senate-write-in"; },
  ]) {
    const copy = structuredClone(staged);
    change(copy);
    assert.throws(() => checkStaging(office, copy, signed, roster));
  }
});
