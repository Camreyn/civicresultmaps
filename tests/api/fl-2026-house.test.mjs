import assert from "node:assert/strict";
import test from "node:test";
import { compareHouse, parseHouse, candidateRoster } from "../../scripts/lib/fl-2026-house.mjs";
import { countyPage } from "../../scripts/lib/fl-2026-miami-dade.mjs";
import { exportHeader } from "../../scripts/lib/fl-2026-statewide.mjs";

const official = "2026 General Election November 3, 2026 Official Election Results";
const table = rows => '<table class="results">' + rows.map(row => "<tr>" +
  row.map(cell => "<td>" + cell + "</td>").join("") + "</tr>").join("") + "</table>";
const listing = "Candidate Listing for 2026 General Election <b>United States Representative</b>" + table([
  ["District", "Candidate", "Status", "Primary", "General"],
  ...Array.from({ length: 28 }, (_, i) => i + 1).flatMap(i => i === 10 ?
    [["10", "Frost , Maxwell Alejandro (DEM) *Incumbent", "Elected", "Unopposed", "Unopposed"]] : [
      [String(i), "Other , A (REP)", "Defeated", "Eliminated", ""],
      ["", "One , A (REP)", "Elected", "Won", "Won"],
      ["", "Two , A (WRI)", "Defeated", "", "Eliminated"],
    ]),
]);
const counties = new Map([["Orange", { code: "ORA", geoid: "12095" }]]);
const header = exportHeader.replaceAll(" ", "\t");
const title = i => "Representative in Congress, District " + i;
const vote = (i, party, candidate, count) => ["11/03/2026", party, "", "USR", title(i),
  "ORA", "Orange", String(i).padStart(3, "0"), "", 2, 0, candidate, "A", "", count].join("\t");

// Synthetic districts sharing a county. A county total is not a district allocation.
function fixture() {
  const data = { "candidates.html": listing };
  const parts = [];
  const lines = [header];
  let summary = official;
  for (let i = 1; i <= 28; i++) {
    parts.push({ name: "Orange", district: i });
    if (i === 10) continue;
    const id = 140000 + i * 10;
    lines.push(vote(i, "REP", "One", 2), vote(i, "WRI", "Two", 0));
    data[id + ".html"] = official + " Contest Results by County " + title(i) + " General " + table([
      ["County", "A One (REP)", "A Two (WRI)"], ["Orange", 2, 0], ["Total:", 2, 0],
    ]);
    summary += '<a href="/ContestResultsByCounty/' + id + '"></a>' + table([
      ["Candidate", "Party", "Votes Received", ""], ["A One", "REP", 2, "100%"], ["A Two", "WRI", 0, "0%"],
      [i === 27 ? "Machine Recount Completed" : "", ""], ["Total 2", ""], [""],
    ]);
  }
  data["votes.txt"] = lines.join("\n");
  data["federal.html"] = summary;
  return { data, parts };
}

test("all districts, explicit zeros, unopposed status and recount evidence survive", () => {
  const { data, parts } = fixture();
  const run = (turnout = 54) => compareHouse(data, counties, parts, { rows: [{ name: "Orange", turnout }] });
  const { comparisons, unopposed } = run();
  assert.equal(comparisons.length, 27);
  assert.equal(unopposed.total, null);
  assert.deepEqual(comparisons[0].rows[0].counts, [2, 0]);
  assert(!("turnoutLessVotes" in comparisons[0].rows[0]));
  assert.equal(comparisons.find(c => c.district === 27).sourceNote, "Machine Recount Completed");
  assert.throws(() => run(53), /combined/);
  data["candidates.html"] = listing.replace("Two , A", "Changed , A");
  assert.throws(run, /general candidates/);
  data["candidates.html"] = listing.replace("Won</td></tr>", "Eliminated</td></tr>");
  assert.throws(run, /disposition/);
  data["candidates.html"] = listing;
  data["federal.html"] = data["federal.html"].replace("Machine Recount Completed", "");
  assert.throws(run, /status note/);
});

test("absence alone cannot establish an unopposed district", () => {
  assert.throws(() => candidateRoster(listing.replace("Unopposed", "Eliminated")));
  assert.throws(() => candidateRoster(listing.replace("11", "")));
  assert.throws(() => candidateRoster(listing.replace("2026", "2024")));
  assert.throws(() => candidateRoster(listing.replace("Maxwell", "Different")));
  const { data, parts } = fixture();
  data["votes.txt"] += "\n" + vote(10, "REP", "One", 0);
  assert.throws(() => parseHouse(data["votes.txt"], counties, parts), /unopposed/);
});

test("district code, title, part, candidate and county totals are independently checked", () => {
  const { data, parts } = fixture();
  const text = data["votes.txt"];
  const run = () => compareHouse(data, counties, parts, { rows: [{ name: "Orange", turnout: 100 }] });
  for (const bad of [
    text.replace("001", "002"), text.replace("ORA", "BAY"), text.replace("Two", "Other"),
    text.replace("WRI", "NPA"), text.replace("\t2\n", "\t3\n"),
    text.replace("\t0\n", "\t\n"), text + "\n" + vote(1, "REP", "One", 2),
    text.slice(0, text.lastIndexOf("\n")),
  ]) {
    data["votes.txt"] = bad;
    assert.throws(run);
  }
  assert.throws(() => parseHouse(text, counties, parts.slice(1)), /county part/);
  assert.throws(() => parseHouse(text, counties, [...parts, parts[0]]), /duplicate/);
});

test("county registration evidence must match the right page, date, office and all four party groups", () => {
  const text = "11/2/2026 Supervisor of Elections Miami-Dade County, FL District Demographic Analysis " +
    "34th Senatorial District Dems Reps NPA Other **TOTAL** 10 1 2 3 4 Page 226";
  const parse = value => countyPage(value, 226, "Senatorial", 34);
  assert.deepEqual(parse(text), [10, 1, 2, 3, 4]);
  for (const [from, to] of [["11/2", "11/1"], ["Senatorial", "House"], ["34th", "36th"],
    ["10", "11"], ["3 4", "7"], ["226", "227"]]) {
    assert.throws(() => parse(text.replace(from, to)));
  }
});

test("a second county in the same district needs its own complete choices", () => {
  const { data, parts } = fixture();
  const roster = new Map([...counties, ["Bay", { code: "BAY", geoid: "12005" }]]);
  const turnout = { rows: [{ name: "Orange", turnout: 54 }, { name: "Bay", turnout: 2 }] };
  const run = () => compareHouse(data, roster, parts, turnout);
  parts.push({ name: "Bay", district: 1 });
  data["votes.txt"] += "\n" + vote(1, "REP", "One", 1).replace("ORA\tOrange", "BAY\tBay");
  assert.throws(run, /incomplete/);
  data["votes.txt"] += "\n" + vote(1, "WRI", "Two", 0).replace("ORA\tOrange", "BAY\tBay");
  data["140010.html"] = official + " Contest Results by County " + title(1) + " General " + table([
    ["County", "A One (REP)", "A Two (WRI)"], ["Bay", 1, 0], ["Orange", 2, 0], ["Total:", 3, 0],
  ]);
  data["federal.html"] = data["federal.html"].replace(">2<", ">3<").replace("Total 2", "Total 3");
  assert.equal(run().comparisons[0].total, 3);
});
