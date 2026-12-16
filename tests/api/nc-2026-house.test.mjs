import assert from "node:assert/strict";
import test from "node:test";
import { districts, parseSubmission, parseAbstract } from "../../scripts/lib/nc-2026-house-sources.mjs";
import { reviewAll } from "../../scripts/review-nc-2026-house.mjs";

const title = d => "US HOUSE OF REPRESENTATIVES DISTRICT " + d;
const page = (num, kind, ...lines) => ({
  num, text: ["Tuesday, November 24, 2026", "November 03, 2026 General Election Results by " + kind,
    ...lines, "NORTH CAROLINA STATE BOARD OF ELECTIONS"].join("\n"),
});
const county = [
  page(1, "County", "SAMPLE US SENATE Other 1", title("02") + " Brian McGinnis (Write-In) 0\t0\t0\t0\t0",
    "Write-In (Miscellaneous) 1\t2\t3\t1,000\t1,006", title("04") + " Candidate A 0\t0\t1\t2\t3\tLIB"),
  page(2, "County", "SAMPLE " + title("04") + " Candidate B 0\t0\t3\t4\t7\tREP",
    "NC SUPREME COURT ASSOCIATE JUSTICE SEAT 01 Other 4"),
];

test("a blank county column, page continuation and two different write-ins preserve their scopes", () => {
  const parts = parseAbstract(county, "County");
  const local = parts.get("02").get("SAMPLE");
  const control = parseAbstract([page(1, "Contest",
    "1\t2\t3\t1,000\t1,006\tWrite-In (Miscellaneous)\t" + title("02"),
    "0\t0\t0\t0\t0\tBrian McGinnis (Write-In)")], "Contest").get("02").get("DISTRICT");
  assert.deepEqual(local, control);
  assert.deepEqual(local.get("brian-mcginnis-write-in").values, [0, 0, 0, 0, 0]);
  assert.deepEqual(local.get("write-in-miscellaneous").values, [1006, 1000, 3, 2, 1]);
  const district4 = parts.get("04").get("SAMPLE");
  assert.equal(district4.size, 2);
  assert.equal(district4.get("rep-candidate-b").page, 2);
});

test("reject mislabeled offices, incomplete coverage, invalid counts and duplicate choices", () => {
  const meta = { cid: "7", ptl: "12" };
  const row = { cid: "7", cnm: title("07") + " (VOTE FOR 1)", gid: "1375", lid: "1375", vfr: "1",
    ogl: "FED", prt: "5", ptl: "5", bnm: "Example", pty: "REP",
    vct: "10", evc: "4", ovc: "3", avc: "2", pvc: "1" };
  const section = parseSubmission([{ cnm: "NC HOUSE DISTRICT 007" }, row], meta).get("07");
  assert.equal(section.get("rep-example").row, 1);
  assert.deepEqual(section.get("rep-example").values, [10, 4, 3, 2, 1]);
  for (const change of [{ gid: "1376" }, { cnm: title("08") + " (VOTE FOR 1)" }, { vfr: "2" },
    { cid: "8" }, { prt: "3" }, { prt: "13", ptl: "13" }, { pvc: "" }, { avc: "1" }, { ovc: "-1" },
    { bnm: "Write-In (Miscellaneous)", pty: "" }]) {
    assert.throws(() => parseSubmission([{ ...row, ...change }], meta));
  }
  assert.throws(() => parseSubmission([row, row], meta), /Duplicate/);
  assert.throws(() => parseAbstract([...county, county[1]], "County"), /Duplicate/);
  assert.throws(() => parseAbstract([page(1, "County", title("04") + " No county 0\t0\t0\t0\t0\tREP")],
    "County"), /Missing county/);
});

// Synthetic parts, names and counts; only the reviewed district cardinalities are real.
function fixture() {
  const roster = new Map(), county = new Map(), contest = new Map(), earlier = { rows: new Map() };
  const byDistrict = {};
  let position = 0;
  districts.forEach((d, i) => {
    const size = [25, 1, 9, 4, 10, 6, 8, 9, 7, 5, 16, 1, 8, 6][i];
    const count = [3, 5, 3, 3, 3, 2, 3, 3, 2, 3, 3, 2, 3, 2][i];
    const rows = n => new Map(Array.from({ length: count }, (_, j) =>
      ["choice-" + j, { name: "Choice " + j, party: "X", values: [n, 0, n, 0, 0], page: i + 1, row: j }]));
    county.set(d, new Map());
    contest.set(d, new Map([["DISTRICT", rows(size)]]));
    byDistrict[d] = Array.from({ length: size }, () => {
      const id = String(37001 + 2 * (position++ % 100));
      const name = "UNIT " + id;
      roster.set(id, name);
      county.get(d).set(name, rows(1));
      if (!earlier.rows.has(name)) earlier.rows.set(name, { url: "example", rows: new Map() });
      earlier.rows.get(name).rows.set(d, rows(1));
      return id;
    });
  });
  return { roster, earlier, county, contest, byDistrict };
}

test("compare 14 districts independently, retaining offsetting changes within one split county", () => {
  const f = fixture();
  const sample = f.earlier.rows.get("UNIT 37001").rows;
  assert.equal(sample.size, 2);
  const original = sample.get("01");
  original.get("choice-0").values = [2, 0, 2, 0, 0];
  original.get("choice-1").values = [0, 0, 0, 0, 0];
  sample.set("01", new Map([...original].reverse()));
  const results = reviewAll(f, f.byDistrict);
  assert.equal(results.length, 14);
  assert.equal(results[0].voteDelta, 0);
  assert.equal(results[0].changedCounties, 1);
  assert.deepEqual(results[0].changes.map(c => [c.choiceId, c.delta]), [["choice-0", -1], ["choice-1", 1]]);
  assert(results.slice(1).every(r => r.changes.length === 0));
});

test("reject same-sized county swaps, missing districts, missing choices and method-only disagreements", () => {
  for (const change of [
    f => { delete f.byDistrict["14"]; },
    f => { f.county.delete("13"); },
    f => { f.contest.delete("02"); },
    f => { f.earlier.rows.get("UNIT 37001").rows.delete("01"); },
    f => { f.county.get("01").get("UNIT 37001").delete("choice-1"); },
    f => { f.county.get("01").get("UNIT 37001").get("choice-0").party = "Y"; },
    f => { f.contest.get("01").get("DISTRICT").get("choice-0").values = [25, 1, 24, 0, 0]; },
    f => { [f.byDistrict["01"][0], f.byDistrict["02"][0]] = [f.byDistrict["02"][0], f.byDistrict["01"][0]]; },
  ]) {
    const f = fixture();
    change(f);
    assert.throws(() => reviewAll(f, f.byDistrict));
  }
});
