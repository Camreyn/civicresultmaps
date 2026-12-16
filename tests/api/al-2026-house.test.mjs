import assert from "node:assert/strict";
import test from "node:test";
import { countyRoster } from "../../scripts/lib/al-2026-statewide-sources.mjs";
import { offices, retainedJson, transcriptionSha } from "../../scripts/lib/al-2026-house-sources.mjs";
import { compareHouse } from "../../scripts/review-al-2026-house.mjs";

// Real county membership, fictional counts. Never infer the expected
// district roster from the workbook or from the table under test.
const membership = [
  "Baldwin,Covington,Escambia,Mobile",
  "Barbour,Bullock,Butler,Coffee,Covington,Crenshaw,Dale,Elmore,Geneva,Henry,Houston,Lowndes,Macon,Montgomery,Pike,Russell",
  "Calhoun,Chambers,Cherokee,Clay,Cleburne,Etowah,Lee,Randolph,St. Clair,Talladega,Tallapoosa",
  "Blount,Colbert,Cullman,DeKalb,Fayette,Franklin,Lamar,Lauderdale,Marion,Marshall,Tuscaloosa,Walker,Winston",
  "Jackson,Lauderdale,Lawrence,Limestone,Madison,Morgan",
  "Autauga,Bibb,Chilton,Coosa,Elmore,Jefferson,Shelby,Talladega",
  "Choctaw,Clarke,Conecuh,Dallas,Greene,Hale,Jefferson,Marengo,Monroe,Perry,Pickens,Sumter,Tuscaloosa,Washington,Wilcox",
];

async function fixture() {
  const roster = await countyRoster();
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const codes = [...first, ...[...roster.keys()].sort().filter(n => !first.includes(n))];
  const byDistrict = {};
  const rows = [
    ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
      "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"],
    [1001305, "2026 GENERAL ELECTION", "01", "Jefferson", "00100900", "UNITED STATES SENATOR",
      "003", "Write-In", 9, "NON"],
  ];
  const tables = offices.map(({ choices, district, id, name: title }, i) => {
    const names = membership[i].split(",");
    byDistrict[district] = names.map(name => roster.get(name));
    const totalPage = 21 + i * 2;
    const totals = [0, 0, 0];
    const parts = names.map(name => {
      const code = String(codes.indexOf(name) + 1).padStart(2, "0");
      const before = [10, 20, 0];
      const counts = [...before];
      if (name === "Jefferson") counts[0] += district === "06" ? 1 : -1;
      if (district === "03" && name === "Talladega") counts[2] = 1;
      if ((district === "06" && ["Coosa", "Talladega"].includes(name)) ||
          (district === "07" && ["Conecuh", "Perry"].includes(name))) counts[2] = null;
      for (const j of [2, 1, 0]) {
        const c = choices[j];
        rows.push([1001305, "2026 GENERAL ELECTION", code, name, id, title, c.number, c.label, before[j], c.sourceParty]);
        if (counts[j] !== null) totals[j] += counts[j];
      }
      return { name, counts, page: totalPage + (name > "Hale" ? 1 : 0) };
    });
    return { district, totalPage, columns: choices.map(c => c.label), totals, parts };
  });
  return { rows, tables, roster, byDistrict };
}

const run = ({ rows, tables, roster, byDistrict }) => compareHouse(rows, tables, roster, byDistrict);

test("AL House: split counties retain district identity, including offsetting Jefferson changes", async () => {
  const report = run(await fixture());
  assert.deepEqual([report.counties, report.countyParts, report.comparableCells, report.unprintedCells], [67, 73, 215, 4]);
  assert.deepEqual([report.changedCounties, report.changedCountyParts, report.changedCells, report.voteDelta], [2, 3, 3, 1]);
  assert.deepEqual(report.districts.flatMap(d => d.changes.map(c =>
    [d.district, c.label, c.choiceId, c.delta, c.canvassPage])), [
    ["03", "Talladega", "al-03-write-in", 1, 26],
    ["06", "Jefferson", "al-06-dem", 1, 32],
    ["07", "Jefferson", "al-07-dem", -1, 34],
  ]);
});

test("AL House: the four gaps remain null; printed district totals govern the net change", async () => {
  const fixtureData = await fixture();
  const index = fixtureData.rows.findIndex(r => r[3] === "Coosa" && r[6] === "003");
  fixtureData.rows[index][8] = 5;
  const report = run(fixtureData);
  const gaps = report.districts.flatMap(d => d.unprinted);
  assert.deepEqual(gaps.map(c => [c.label, c.from, c.to, c.delta, c.canvassPage]), [
    ["Coosa", 5, null, null, 31], ["Talladega", 0, null, null, 32],
    ["Conecuh", 0, null, null, 33], ["Perry", 0, null, null, 34],
  ]);
  assert.equal(gaps[0].workbookCell, "AllResults!I" + (index + 1));
  assert.equal(gaps[0].transcriptionPointer, "/districts/5/parts/3/counts/2");
  assert.equal(report.districts[5].voteDelta, -4);
});

test("AL House: reject missing, duplicate, swapped and out-of-scope county parts", async () => {
  const good = await fixture();
  for (const change of [
    f => { f.byDistrict["01"][0] = f.byDistrict["02"][0]; },
    f => { f.byDistrict["01"][0] = f.byDistrict["01"][1]; },
    f => { f.tables[0].parts[0].name = "Autauga"; },
    f => { f.tables.pop(); },
    f => { f.rows.splice(2, 1); },
    f => { f.rows.push(f.rows[2]); },
    f => { f.rows[2][4] = "00100920"; },
    f => { f.rows[2][5] = "STATE REPRESENTATIVE, DISTRICT 1"; },
    f => { f.rows[2][8] = null; },
    f => { f.rows[3][7] = "Gary Palmer"; },
  ]) {
    const copy = structuredClone(good);
    change(copy);
    assert.throws(() => run(copy));
  }
});

test("AL House: reject misplaced blanks, shifted pages, crossed columns and changed controls", async () => {
  const good = await fixture();
  for (const change of [
    t => { t[5].parts.find(p => p.name === "Talladega").counts[2] = 0; },
    t => { t[2].parts.find(p => p.name === "Talladega").counts[2] = null; },
    t => { t[5].parts.find(p => p.name === "Coosa").counts[0] = null; },
    t => { t[4].parts[0].page = 29; },
    t => { t[4].totalPage = 30; },
    t => { t[0].columns[0] = "Terri Sewell"; },
    t => { t[0].totals[0]++; t[0].totals[1]--; },
    t => { t[6].totals[2]++; },
  ]) {
    const copy = structuredClone(good);
    change(copy.tables);
    assert.throws(() => run(copy));
  }
  await assert.rejects(retainedJson(new URL(import.meta.url), transcriptionSha), /Unreviewed/);
});
