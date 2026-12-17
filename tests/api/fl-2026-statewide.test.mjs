import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRollup } from "../../scripts/lib/fl-2026-registration.mjs";
import {
  compareContest, compareTurnout, contests, exportHeader, parseVotes,
} from "../../scripts/lib/fl-2026-statewide.mjs";
import { reviewFlorida } from "../../scripts/review-fl-2026-statewide.mjs";

const counties = new Map([["DeSoto", { name: "DeSoto", code: "DES", registered: 12 }]]);
const event = "2026 General Election<br>November 3, 2026<br>Official Election Results";
const table = rows => "<table>" + rows.map(row =>
  "<tr>" + row.map(cell => "<td>" + cell + "</td>").join("") + "</tr>").join("") + "</table>";
const reporting = event + table([
  ["County SOE Website", "Voter Turnout", "Eligible Active Registered Voters", "Turnout Percentage"],
  ["Desoto", "8", "12", "66.67%"],
  ["TOTAL", "8", "12", "66.67%"],
]);

test("turnout matches book closing, the county sum and printed percentage", () => {
  const { rows, total } = compareTurnout(reporting, counties);
  assert.equal(rows[0].registered, total.eligible);
  assert.equal(total.turnout, 8);
  for (const broken of [
    reporting.replace("General", "Primary"), reporting.replace("Official ", "Unofficial "),
    reporting.replace("66.67", "66.66"), reporting.replace("Desoto", "Bay"),
    reporting.replace("TOTAL", "Desoto"), reporting.replaceAll(">8<", "><"),
    reporting.replaceAll(">12<", ">9<").replaceAll("66.67", "88.89"),
    reporting.replace(">8<", ">6<").replace("66.67", "50"),
  ]) assert.throws(() => compareTurnout(broken, counties));
});

function voteFile(races) {
  const lines = [exportHeader.replaceAll(" ", "\t")];
  for (const race of races) {
    for (const [i, c] of race.choices.entries()) {
      lines.push(["11/03/2026", c.party, "", race.code, race.title, "DES", "Desoto",
        "", race.code === "SCJ" ? "1" : "", 7, 0, c.last, c.first, c.middle, i].join("\t"));
    }
  }
  return lines.join("\r\n");
}

test("three amendments retain distinct identities, tickets and write-ins remain separate", () => {
  const text = voteFile(contests);
  const { results, rowCount } = parseVotes(text, counties);
  assert.equal(rowCount, 28);
  assert.equal(results.size, 9);
  assert.equal(results.get("160000").get("DeSoto").get(9).votes, 9);
  assert.equal(results.get("900003").get("DeSoto").get(0).votes, 0);
  assert.equal(new Set(["900001", "900002", "900003"].map(id =>
    results.get(id).get("DeSoto").get(0).line)).size, 3);
  for (const bad of [
    text.replace("CanVotes", "Other"), text.replace("11/03", "08/18"), text.replace("DES", "ALA"),
    text.replace("Morris", "Anderson"), text.replace("WRI", "NPA"), text.replace("Budget", "Other"),
    text.replace("\t0\r", "\t\r"), text.replace("\t0\r", "\t-1\r"),
    text + "\r\n" + text.split("\r\n").at(-1), text.slice(0, text.lastIndexOf("\r\n")),
  ]) assert.throws(() => parseVotes(bad, counties));
});

test("county choices, column totals, summary and turnout bound must all agree", () => {
  const race = contests.find(item => item.id === "900001");
  const votes = parseVotes(voteFile([race]), counties, [race]).results.get(race.id);
  const detail = event + " Contest Results by County Amendment No. 1 Budget Stabilization Fund Nonpartisan " + table([
    ["County", "Yes for Approval", "No for Rejection"], ["Desoto", "0", "1"], ["Total:", "0", "1"],
  ]);
  const summary = event + '<a href="/ContestResultsByCounty/900001"></a>' + table([
    ["Ballot Choice", "", "Votes Received", ""], ["Yes for Approval", "", "0", "0%"],
    ["No for Rejection", "", "1", "100%"], ["", ""], ["Total &nbsp; 1", ""], [""],
  ]);
  const check = (page, state, turnout = 8) => compareContest(
    { "900001.html": page, "amendments.html": state }, race, votes, counties,
    { rows: [{ name: "DeSoto", turnout }] });
  assert.equal(check(detail, summary).total, 1);
  assert.throws(() => check(detail.replace("No. 1", "No. 2"), summary));
  assert.throws(() => check(detail.replace(">0<", ">1<"), summary));
  assert.throws(() => check(detail.replace("Total:</td><td>0", "Total:</td><td>1"), summary));
  assert.throws(() => check(detail, summary.replace("900001", "900002")));
  assert.throws(() => check(detail, summary.replace(">1<", ">2<")));
  assert.throws(() => check(detail, summary.replace("nbsp; 1", "nbsp; 2")));
  assert.throws(() => check(detail, summary, 0));
});

test("legislative differences are reported, not substituted; other controls fail closed", () => {
  const source = {
    header: ["County Name", "Jurisdiction Number", "Party", "TOTAL"],
    entries: [["A", 1, 2, 2], ["B", 1, 4, 4]],
    total: ["Total", null, 6, 6],
  };
  const baseline = new Map([["A", [3, 3]], ["B", [4, 4]]]);
  const check = (suffix, table = source) => compareRollup(table, [suffix, "sample", 2, 1], ["Party"], baseline);
  for (const kind of ["PartyDistSTS", "PartyDistSTR"]) {
    assert.deepEqual(check(kind).differences, [{ county: "A", difference: -1, byParty: { Party: -1 } }]);
    assert.throws(() => check(kind, { ...source, total: ["Total", null, 5, 5] }));
  }
  assert.throws(() => check("PartyDistUSR"));
  assert.deepEqual(baseline.get("A"), [3, 3]);
});

test("precinct identifiers stay county-qualified and zero is not a blank", () => {
  const party = new Map([["A", [0, 0]], ["B", [4, 4]]]);
  const expected = new Map([["A", 1], ["B", 1]]);
  const check = entries => compareRollup({
    header: ["County Name", "Precinct Number", "Party", "TOTAL"],
    entries, total: ["Total", null, 4, 4],
  }, ["PrecinctsByParty", "sample"], ["Party"], party, expected);
  const a = ["A", "01", 0, 0];
  const b = ["B", "01", 4, 4];
  assert.equal(check([a, b]).total, 4);
  assert.throws(() => check([a, a, b]), /county\/unit/);
  assert.throws(() => check([b]), /precincts/);
  assert.throws(() => check([["A", "01", null, 0], b]), /printed registration/);
  assert.throws(() => check([a, ["B", "01", 4, 3]]), /row total/);
});

test("the export must match by county even if statewide counts cancel out", () => {
  const race = contests.find(item => item.id === "900001");
  const roster = new Map([...counties, ["Bay", { name: "Bay", code: "BAY" }]]);
  const file = voteFile([race]);
  const bay = file.split("\r\n").slice(1).join("\r\n").replaceAll("DES", "BAY").replaceAll("Desoto", "Bay");
  const votes = parseVotes(file + "\r\n" + bay, roster, [race]).results.get(race.id);
  const detail = event + " Contest Results by County Amendment No. 1 Budget Stabilization Fund Nonpartisan " + table([
    ["County", "Yes for Approval", "No for Rejection"], ["Desoto", "0", "2"],
    ["Bay", "0", "0"], ["Total:", "0", "2"],
  ]);
  const rows = [...roster.keys()].map(name => ({ name, turnout: 4 }));
  assert.throws(() => compareContest({ "900001.html": detail }, race, votes, roster, { rows }), /DeSoto/);
});

test("review requires the previous observation separately", async () => {
  await assert.rejects(reviewFlorida({ sources: "." }), /previous/);
  await assert.rejects(reviewFlorida({ sources: ".", previous: "votes.txt" }), /separately/);
});
