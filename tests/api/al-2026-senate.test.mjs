import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { checkStaging, senate, countyRoster, parseSigned, parseUnofficial, pins, retained, verifyPrintedTotals }
  from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { compareSenate } from "../../scripts/review-al-2026-senate.mjs";

const { choices } = senate;
const columns = ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
  "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"];

test("changed originals fail the digest gate before parsing", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "al-senate-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const file of Object.keys(pins)) {
    await writeFile(path.join(dir, file), "different edition");
    await assert.rejects(retained(dir, file), /Digest mismatch/);
  }
});
const header = "county\tjones\ttuberville\tgovernor-write-in\twess\tmoore\tsenate-write-in" +
  "\tensler\twahl\tltg-write-in\tmclaughlin\trobertson\tag-write-in";

// Fictional counts for the actual county roster. Dashboard codes 01–03
// are not FIPS; rows and staged candidate columns deliberately differ in order.
async function fixture() {
  const roster = await countyRoster();
  const names = [...roster.keys()].sort();
  const priority = ["Jefferson", "Mobile", "Montgomery"];
  const codes = [...priority, ...names.filter(n => !priority.includes(n))];
  const sheet = [columns, [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00100880", "GOVERNOR"]];
  const lines = [header];
  const counties = [];
  for (const [i, name] of names.entries()) {
    const code = String(codes.indexOf(name) + 1).padStart(2, "0");
    for (const c of [...choices].reverse()) {
      sheet.push([1001305, "2026 GENERAL ELECTION", code, name, "00100900", "UNITED STATES SENATOR",
        c.number, c.label, c.id === "senate-write-in" ? 0 : 10, c.sourceParty]);
    }
    const wess = i === 0 ? 9 : 10;
    const moore = i === 0 ? 11 : 10;
    lines.push([name, 1, 2, 3, wess, moore, name === "Bullock" ? "-" : 0, 1, 2, 3, 1, 2, 3].join("\t"));
    counties.push({ geoid: roster.get(name), name, votes: [0, moore, wess], total: 20 });
  }
  const race = {
    id: "us-senate", label: "U.S. Senate", counties, total: 1340, sources: ["table"],
    candidates: [
      { id: "senate-write-in", name: "Write-in", party: "", votes: 0 },
      { id: "moore", name: "Barry Moore", party: "R", votes: 671 },
      { id: "wess", name: "Everett Wess", party: "D", votes: 669 },
    ],
  };
  const staged = {
    version: 1, state: "AL", electionDate: "2026-11-03", status: "signed_state_canvass",
    authority: "Alabama State Canvassing Board", edition: "Nov. 23, 2026 certified state canvass",
    sources: [{ file: "table", sha256: pins["canvass.pdf"],
      url: "https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=7" }],
    contests: [race],
  };
  return { roster, sheet, lines, race, staged };
}

test("all 67 county identities reconcile; preserve a blank and changes even with a zero statewide delta", async () => {
  const { roster, sheet, lines, staged } = await fixture();
  const earlier = parseUnofficial(senate, sheet, roster);
  const signed = parseSigned(senate, lines.join("\r\n"), roster);
  const report = compareSenate(earlier, signed, roster, checkStaging(senate, staged, signed, roster));
  assert.equal(report.comparableCells, 200);
  assert.equal(report.voteDelta, 0);
  assert.equal(report.changedCounties, 1);
  assert.deepEqual(report.changes.map(c => [c.unitId, c.choiceId, c.delta, c.workbookCell]).sort(),
    [["01001", "moore", 1, "AllResults!I4"], ["01001", "wess", -1, "AllResults!I5"]]);
  assert.equal(report.unprinted.length, 1);
  const [gap] = report.unprinted;
  assert.deepEqual([gap.unitId, gap.label, gap.from, gap.to, gap.delta], ["01011", "Bullock", 0, null, null]);
  assert.equal(signed.get(roster.get("Hale")).get("wess").page, 7);
  assert.equal(signed.get(roster.get("Henry")).get("wess").page, 8);
});

test("internal agreement alone cannot replace the signed statewide controls", async () => {
  const { roster, lines, staged } = await fixture();
  const signed = parseSigned(senate, lines.join("\n"), roster);
  const synthetic = checkStaging(senate, staged, signed, roster);
  assert.throws(() => verifyPrintedTotals(senate, synthetic), /signed Total row/);
});

test("reject swapped county codes, wrong contest, omitted zero, nonliteral counts and duplicate choices", async () => {
  const { roster, sheet } = await fixture();
  for (const [column, invalid] of [[0, 1], [2, "01"], [3, "Jefferson"], [4, "100900"], [5, "STATE SENATOR"],
    [6, "002"], [7, "Barry Moore"], [8, null], [8, "0"], [8, -1], [8, 0.5], [9, "REP"]]) {
    const bad = structuredClone(sheet);
    bad[2][column] = invalid;
    assert.throws(() => parseUnofficial(senate, bad, roster));
  }
  assert.throws(() => parseUnofficial(senate, [...sheet, sheet[2]], roster), /Duplicate/);
  assert.throws(() => parseUnofficial(senate, sheet.filter((_, i) => i !== 2), roster), /Missing workbook choice/);
});

test("a blank is allowed only in Bullock's signed Senate write-in, never silently filled", async () => {
  const { roster, lines } = await fixture();
  for (const [line, column, bad] of [[6, 6, "0"], [6, 5, "-"], [1, 6, "-"], [1, 5, ""], [1, 4, "-1"],
    [1, 0, "Bullock"], [0, 5, "governor"]]) {
    const copy = [...lines];
    const cells = copy[line].split("\t");
    cells[column] = bad;
    copy[line] = cells.join("\t");
    assert.throws(() => parseSigned(senate, copy.join("\n"), roster));
  }
  assert.throws(() => parseSigned(senate, lines.slice(0, -1).join("\n"), roster), /Incomplete/);
});

test("stage replay verifies source binding, all choices and county figures, not only statewide sums", async () => {
  const { roster, lines, staged } = await fixture();
  const signed = parseSigned(senate, lines.join("\n"), roster);
  for (const change of [
    a => { a.status = "unofficial"; },
    a => { a.sources[0].url = "other"; },
    a => { a.sources[0].sha256 = "0".repeat(64); },
    a => { a.contests[0].candidates[0].votes++; },
    a => { a.contests[0].counties[0].votes = [0, 9, 11]; },
    a => { a.contests[0].counties[5].votes[0] = 1; },
    a => { a.contests[0].counties.pop(); },
  ]) {
    const copy = structuredClone(staged);
    change(copy);
    assert.throws(() => checkStaging(senate, copy, signed, roster));
  }
});
