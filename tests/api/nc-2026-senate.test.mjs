import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { choices, parseAbstract, parseSubmission } from "../../scripts/lib/nc-2026-senate-sources.mjs";
import { checkAnnouncement, checkEdition, compareSenate, retained } from "../../scripts/review-nc-2026-senate.mjs";

// Synthetic counts. The extraction order is provisional, mail, early, day, total.
const page = (num, kind, ...lines) => ({
  num, text: ["Tuesday, November 24, 2026", "November 03, 2026 General Election Results by " + kind,
    ...lines, "NORTH CAROLINA STATE BOARD OF ELECTIONS"].join("\n"),
});
const county = [
  page(1, "County", "EXAMPLE US SENATE Michael Dublin 0\t0\t0\t0\t0\tGRE",
    "Roy Cooper 1\t2\t3\t1,000\t1,006\tDEM"),
  page(2, "County", "EXAMPLE US SENATE Shannon W. Bray 0\t0\t1\t2\t3\tLIB",
    "Michael Whatley 0\t1\t1\t3\t5\tREP", "US HOUSE OF REPRESENTATIVES DISTRICT 01 Other 1"),
];
const contest = [page(1, "Contest", "0\t0\t0\t0\t0\tGRE\tMichael Dublin\tUS SENATE",
  "1\t2\t3\t1,000\t1,006\tDEM\tRoy Cooper", "0\t0\t1\t2\t3\tLIB\tShannon W. Bray",
  "0\t1\t1\t3\t5\tREP\tMichael Whatley", "Other\tUS HOUSE OF REPRESENTATIVES DISTRICT 01")];

test("PDF continuations preserve zeros, page locations, columns and contest boundaries", () => {
  const local = parseAbstract(county, "County").get("EXAMPLE");
  const statewide = parseAbstract(contest, "Contest").get("STATE");
  assert.deepEqual(local.get("1"), { values: [0, 0, 0, 0, 0], page: 1 });
  assert.deepEqual(local.get("3").values, [1006, 1000, 3, 2, 1]);
  assert.equal(local.get("2").page, 2);
  for (const { id } of choices) assert.deepEqual(local.get(id).values, statewide.get(id).values);
});

test("a missing page, duplicate choice, stale date, corrupt count or unreviewed option fails closed", () => {
  assert.throws(() => parseAbstract(county.slice(1), "County"), /Missing Senate/);
  for (const [from, to] of [["November 24", "November 20"], ["1,006", "1,005"],
    ["1,006", "10,06"], ["Michael Dublin", "Other"], ["1,000", "-1000"],
    ["DEM\tRoy Cooper", "GRE\tMichael Dublin"], ["Other\tUS HOUSE", "Extra\tOther"]]) {
    const changed = contest.map(p => ({ ...p, text: p.text.replace(from, to) }));
    assert.throws(() => parseAbstract(changed, "Contest"));
  }
});

const meta = { cid: "5", cnm: "EXAMPLE", ptl: "2" };
function submissions(votes) {
  return choices.map(({ name, party }, i) => ({
    cid: meta.cid, cnm: "US SENATE (VOTE FOR 1)", vfr: "1", gid: "1383", lid: "1383", ogl: "FED",
    bnm: name, pty: party, prt: "2", ptl: "2", vct: String(votes[i]), evc: String(votes[i]),
    ovc: "0", avc: "0", pvc: "0",
  }));
}

test("county submissions require exact office, methods, choice identities and coverage", () => {
  const rows = submissions([0, 5, 1006, 3]);
  assert.equal(parseSubmission(rows, meta).size, 4);
  assert.throws(() => parseSubmission(rows.slice(1), meta), /Missing/);
  assert.throws(() => parseSubmission([...rows, rows[0]], meta), /duplicate/);
  for (const patch of [{ gid: "5" }, { cid: "7" }, { vfr: "2" }, { pty: "X" }, { prt: "1" },
    { evc: "1" }, { vct: "" }, { vct: "-1" }, { ovc: null }, { pvc: "0.5" }]) {
    assert.throws(() => parseSubmission([{ ...rows[0], ...patch }, ...rows.slice(1)], meta));
  }
});

const roster = new Map([["37001", "Example"]]);
function fixture(certified) {
  const votes = certified ? [0, 5, 1006, 3] : [0, 6, 1005, 3];
  const artifact = {
    version: 1, electionDate: "2026-11-03", state: "NC", authority: "North Carolina State Board of Elections",
    edition: certified ? "Nov. 24, 2026 certified state canvass" : "2026-11-21",
    status: certified ? "official_county_summary" : "reviewed_county_submissions",
    contests: [{
      id: "us-senate", officeId: "1383", label: "U.S. Senate", total: 1014,
      candidates: choices.map((c, i) => ({ ...c, votes: votes[i] })),
      counties: [{ geoid: "37001", name: "Example", votes, total: 1014,
        ...(!certified && { sourceUrl: "example" }) }],
    }],
  };
  const rows = certified ? parseAbstract(county, "County").get("EXAMPLE") : parseSubmission(submissions(votes), meta);
  const sources = new Map([["EXAMPLE", { rows, url: "example" }]]);
  const state = certified ? parseAbstract(contest, "Contest").get("STATE") : undefined;
  return { artifact, sources, state, check: () => checkEdition(artifact, roster, sources, state) };
}

test("changes use candidate identity; offsetting gains and losses retain both source locators", () => {
  const a = fixture(false), b = fixture(true);
  const race = a.artifact.contests[0];
  race.candidates.reverse();
  race.counties[0].votes.reverse();
  const prior = a.check(), current = b.check();
  const diff = compareSenate(prior, current, a.sources, b.sources);
  assert.equal(diff.voteDelta, 0);
  assert.equal(diff.changedCounties, 1);
  assert.deepEqual(diff.changes.map(c => [c.choiceId, c.delta, c.submissionRowIndex, c.countyAbstractPage]),
    [["2", -1, 1, 2], ["3", 1, 2, 1]]);
  prior.units[0].label = "Elsewhere";
  assert.throws(() => compareSenate(prior, current, a.sources, b.sources), /coverage changed/);
});

test("reject mismatched artifacts and state method drift even when totals are unchanged", () => {
  for (const mutate of [
    a => { a.state.get("3").values = [1006, 1001, 2, 2, 1]; },
    a => { a.artifact.status = "reviewed_county_submissions"; },
    a => { a.artifact.contests[0].counties[0].sourceUrl = "stale"; },
    a => { a.artifact.electionDate = "2026-03-03"; },
    a => { a.artifact.contests[0].counties[0].geoid = "37003"; },
    a => { a.artifact.contests[0].counties[0].votes.reverse(); },
    a => { a.artifact.contests[0].candidates[0].votes = 1; },
    a => { a.artifact.contests[0].counties.length = 0; },
  ]) {
    const a = fixture(true);
    mutate(a);
    assert.throws(a.check);
  }
  const earlier = fixture(false);
  earlier.artifact.contests[0].counties[0].sourceUrl = "wrong";
  assert.throws(earlier.check, /URL mismatch/);
});

test("the reviewed state action excludes only the two unrelated recounts", () => {
  const html = "https://www.ncsbe.gov/news/press-releases/2026/11/24/state-board-unanimously-certifies-midterm-elections" +
    "<p>certified the results of the 2026 midterm elections in North Carolina</p>" +
    "<p>except for contests still under recount.</p><ul><li>N.C. District Attorney, District 21</li>" +
    "<li>N.C. House District 62</li></ul>";
  checkAnnouncement(html);
  assert.throws(() => checkAnnouncement(html.replace("2026 midterm", "2024 midterm")), /announcement/);
  assert.throws(() => checkAnnouncement(html.replace("</ul>", "<li>US SENATE</li></ul>")), /exceptions/);
});

test("reject changed retained bytes before parsing", async () => {
  await assert.rejects(retained(fileURLToPath(new URL(".", import.meta.url)), "nc-2026-senate.test.mjs",
    "0".repeat(64)), /Digest mismatch/);
});
