import assert from "node:assert/strict";
import test from "node:test";
import {
  canvassUrl, checkStaging, countyRoster, governor, parseSigned, parseUnofficial, pins, verifyPrintedTotals,
} from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { compareGovernor } from "../../scripts/review-al-2026-governor.mjs";

// Independent synthetic counts, with a Senate blank beside an explicit Governor zero.
async function fixture() {
  const roster = await countyRoster();
  const names = [...roster.keys()].sort();
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const order = [...first, ...names.filter(n => !first.includes(n))];
  const sheet = [
    ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
      "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"],
    [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00100900", "UNITED STATES SENATOR",
      "003", "Write-In", 12, "NON"],
  ];
  const lines = ["county\tjones\ttuberville\tgovernor-write-in\twess\tmoore\tsenate-write-in" +
    "\tensler\twahl\tltg-write-in\tmclaughlin\trobertson\tag-write-in"];
  const counties = [];
  for (const name of names) {
    const code = String(order.indexOf(name) + 1).padStart(2, "0");
    const base = [1001305, "2026 GENERAL ELECTION", code, name, "00100880", "GOVERNOR"];
    sheet.push([...base, "002", "Tommy Tuberville", 4, "REP"], [...base, "001", "Doug Jones", 3, "DEM"],
      [...base, "003", "Write-In", 0, "NON"]);
    const jones = name === "Autauga" ? 5 : 3;
    const tuberville = name === "Autauga" ? 2 : 4;
    const writeIn = name === "Henry" ? 1 : 0;
    lines.push([name, jones, tuberville, writeIn, 8, 9, name === "Bullock" ? "-" : 0, 6, 7, 0, 1, 2, 0].join("\t"));
    counties.push({ name, geoid: roster.get(name), votes: [writeIn, jones, tuberville], total: 7 + writeIn });
  }
  const staged = {
    version: 1, state: "AL", electionDate: "2026-11-03", status: "signed_state_canvass",
    authority: "Alabama State Canvassing Board", edition: "Nov. 23, 2026 certified state canvass",
    sources: [{ file: "table", sha256: pins["canvass.pdf"], url: canvassUrl + "#page=5" }],
    contests: [{
      id: "governor", label: "Governor", sources: ["table"], counties, total: 470,
      candidates: [
        { id: "governor-write-in", name: "Write-in", party: "", votes: 1 },
        { id: "jones", name: "Doug Jones", party: "D", votes: 203 },
        { id: "tuberville", name: "Tommy Tuberville", party: "R", votes: 266 },
      ],
    }],
  };
  return { roster, sheet, lines, staged };
}

test("Governor: all 201 cells reconcile, including offsetting changes and a page-two write-in", async () => {
  const { roster, sheet, lines, staged } = await fixture();
  const earlier = parseUnofficial(governor, sheet, roster);
  const signed = parseSigned(governor, lines.join("\r\n"), roster);
  const controls = checkStaging(governor, staged, signed, roster);
  const report = compareGovernor(earlier, signed, roster, controls);
  assert.equal(report.comparableCells, 201);
  assert.deepEqual(report.unprinted, []);
  assert.equal(report.changedCounties, 2);
  assert.equal(report.voteDelta, 1);
  assert.deepEqual(report.changes.map(c => [c.label, c.choiceId, c.delta, c.canvassPage, c.workbookCell]).sort(), [
    ["Autauga", "jones", 2, 5, "AllResults!I4"],
    ["Autauga", "tuberville", -2, 5, "AllResults!I3"],
    ["Henry", "governor-write-in", 1, 6, "AllResults!I104"],
  ]);
  assert.equal(signed.get(roster.get("Hale")).get("jones").page, 5);
  assert.equal(signed.get(roster.get("Bullock")).get("governor-write-in").votes, 0);
  assert.throws(() => verifyPrintedTotals(governor, controls), /signed Total row/);
  controls.set("jones", 202).set("tuberville", 267);
  assert.throws(() => compareGovernor(earlier, signed, roster, controls), /totals do not reconcile/);
});

test("Governor: reject missing or switched offices, choices, and nonliteral workbook counts", async () => {
  const { roster, sheet } = await fixture();
  for (const [column, wrong] of [[4, "00100900"], [5, "LIEUTENANT GOVERNOR"], [7, "Barry Moore"],
    [9, "DEM"], [8, null], [8, "4"]]) {
    const copy = structuredClone(sheet);
    copy[2][column] = wrong;
    assert.throws(() => parseUnofficial(governor, copy, roster));
  }
  assert.throws(() => parseUnofficial(governor, sheet.slice(0, -1), roster), /Missing workbook choice/);
  assert.throws(() => parseUnofficial(governor, [...sheet, sheet[4]], roster), /Duplicate/);
});

test("Governor: no Senate exception for a blank in Bullock, even if staging contains zero", async () => {
  const { roster, lines } = await fixture();
  for (const blank of ["-", ""]) {
    const copy = [...lines];
    const index = copy.findIndex(line => line.startsWith("Bullock\t"));
    const cells = copy[index].split("\t");
    cells[3] = blank;
    copy[index] = cells.join("\t");
    assert.throws(() => parseSigned(governor, copy.join("\n"), roster), /misplaced blank/);
  }
});

test("Governor: reject a neighboring table, a mismatched choice and a county swap preserving totals", async () => {
  const { roster, lines, staged } = await fixture();
  const signed = parseSigned(governor, lines.join("\n"), roster);
  for (const change of [
    a => { a.sources[0].url = canvassUrl + "#page=7"; },
    a => { a.contests[0].label = "Lieutenant Governor"; },
    a => { a.contests[0].candidates[0].id = "senate-write-in"; },
    a => {
      const [first, second] = a.contests[0].counties;
      [first.votes, second.votes] = [second.votes, first.votes];
    },
  ]) {
    const copy = structuredClone(staged);
    change(copy);
    assert.throws(() => checkStaging(governor, copy, signed, roster));
  }
});
