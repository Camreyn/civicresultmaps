import assert from "node:assert/strict";
import test from "node:test";
import {
  canvassUrl, checkStaging, countyRoster, lieutenantGovernor as office, parseSigned,
  parseUnofficial, pins, verifyPrintedTotals,
} from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { compareLieutenantGovernor } from "../../scripts/review-al-2026-lieutenant-governor.mjs";

// Fictional counts. The two offices share both PDF pages and workbook choice numbers.
async function fixture() {
  const roster = await countyRoster();
  const names = [...roster.keys()].sort();
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const order = [...first, ...names.filter(n => !first.includes(n))];
  const sheet = [
    ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
      "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"],
    [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00100880", "GOVERNOR", "003", "Write-In", 9, "NON"],
  ];
  const lines = ["county\tjones\ttuberville\tgovernor-write-in\twess\tmoore\tsenate-write-in" +
    "\tensler\twahl\tltg-write-in\tmclaughlin\trobertson\tag-write-in"];
  const counties = [];
  for (const name of names) {
    const code = String(order.indexOf(name) + 1).padStart(2, "0");
    const base = [1001305, "2026 GENERAL ELECTION", code, name, "00100890", "LIEUTENANT GOVERNOR"];
    sheet.push([...base, "001", "Phillip Ensler", 3, "DEM"], [...base, "002", "John Wahl", 4, "REP"],
      [...base, "003", "Write-In", name === "Autauga" ? 1 : 0, "NON"]);
    const wahl = name === "Baldwin" ? 6 : 4;
    const writeIn = name === "Henry" ? 1 : 0;
    lines.push([name, 7, 8, 9, 1, 2, name === "Bullock" ? "-" : 0, 3, wahl, writeIn, 5, 6, 0].join("\t"));
    counties.push({ name, geoid: roster.get(name), votes: [wahl, writeIn, 3], total: 3 + wahl + writeIn });
  }
  const staged = {
    version: 1, state: "AL", electionDate: "2026-11-03", status: "signed_state_canvass",
    authority: "Alabama State Canvassing Board", edition: "Nov. 23, 2026 certified state canvass",
    sources: [{ file: "table", sha256: pins["canvass.pdf"], url: canvassUrl + "#page=5" }],
    contests: [
      { id: "governor", label: "Governor", sources: ["table"] },
      { id: "lieutenant-governor", label: "Lieutenant Governor", sources: ["table"], counties, total: 472,
        candidates: [
          { id: "wahl", name: "John Wahl", party: "R", votes: 270 },
          { id: "ltg-write-in", name: "Write-in", party: "", votes: 1 },
          { id: "ensler", name: "Phillip Ensler", party: "D", votes: 201 },
        ] },
    ],
  };
  return { roster, sheet, lines, staged };
}

test("Lieutenant Governor: isolate the right-hand table and keep offsetting county write-ins", async () => {
  const { roster, sheet, lines, staged } = await fixture();
  const earlier = parseUnofficial(office, sheet, roster);
  const signed = parseSigned(office, lines.join("\r\n"), roster);
  const controls = checkStaging(office, staged, signed, roster);
  const report = compareLieutenantGovernor(earlier, signed, roster, controls);
  assert.equal(office.parser, "al-2026-lieutenant-governor-v1");
  assert.equal(report.comparableCells, 201);
  assert.equal(report.changedCounties, 3);
  assert.equal(report.voteDelta, 2);
  assert.deepEqual(report.unprinted, []);
  assert.deepEqual(report.changes.map(c => [c.label, c.choiceId, c.delta, c.canvassPage, c.workbookCell]).sort(), [
    ["Autauga", "ltg-write-in", -1, 5, "AllResults!I5"],
    ["Baldwin", "wahl", 2, 5, "AllResults!I7"],
    ["Henry", "ltg-write-in", 1, 6, "AllResults!I104"],
  ]);
  assert.equal(signed.get(roster.get("Hale")).get("ensler").page, 5);
  assert.throws(() => verifyPrintedTotals(office, controls), /signed Total row/);
});

test("Lieutenant Governor: reject cross-office workbook rows and missing or duplicate write-ins", async () => {
  const { roster, sheet } = await fixture();
  for (const [column, wrong] of [[4, "00100880"], [5, "GOVERNOR"], [7, "Doug Jones"], [9, "REP"], [8, null]]) {
    const copy = structuredClone(sheet);
    copy[2][column] = wrong;
    assert.throws(() => parseUnofficial(office, copy, roster));
  }
  assert.throws(() => parseUnofficial(office, sheet.slice(0, -1), roster), /Missing workbook choice/);
  assert.throws(() => parseUnofficial(office, [...sheet, sheet[4]], roster), /Duplicate/);
});

test("Lieutenant Governor: Bullock's Senate blank never applies to this office", async () => {
  const { roster, lines } = await fixture();
  const index = lines.findIndex(line => line.startsWith("Bullock\t"));
  const cells = lines[index].split("\t");
  for (const blank of ["-", ""]) {
    cells[9] = blank;
    lines[index] = cells.join("\t");
    assert.throws(() => parseSigned(office, lines.join("\n"), roster), /misplaced blank/);
  }
});

test("Lieutenant Governor: a shared source page alone cannot identify the contest or its choices", async () => {
  const { roster, lines, staged } = await fixture();
  const signed = parseSigned(office, lines.join("\n"), roster);
  const wrongPage = structuredClone(staged);
  wrongPage.sources[0].url = canvassUrl + "#page=7";
  assert.throws(() => checkStaging(office, wrongPage, signed, roster));
  for (const mutate of [
    race => { race.id = "governor"; },
    race => { race.label = "Governor"; },
    race => { race.candidates[1].id = "governor-write-in"; },
    race => { race.counties[0].votes = [3, 0, 4]; },
  ]) {
    const copy = structuredClone(staged);
    mutate(copy.contests[1]);
    assert.throws(() => checkStaging(office, copy, signed, roster));
  }
});
