import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { midtermEvent } from "../src/lib/midterm-releases.ts";
import { comparisonBlocker, contestCounts, reconcileSnapshot } from "../src/lib/midterm-results.ts";
import { choices, columns, parseSubmission, readAbstract } from "./lib/nc-2026-senate-sources.mjs";

const authority = "North Carolina State Board of Elections";
const base = "https://er.ncsbe.gov/enr/20261103/data/";
const announcement = "https://www.ncsbe.gov/news/press-releases/2026/11/24/state-board-unanimously-certifies-midterm-elections";
const canvass = "https://s3.amazonaws.com/dl.ncsbe.gov/State_Board_Meeting_Docs/2026-11-24/Canvass/State_Composite_Abstract_Report-";
const pins = {
  "retrieval.json": "80ee4deb4ba5f81c9f23d6f13182e7d3e67d3641ccb8bb37d0864419367b2d2e",
  "normalized-v1.json": "147c6558adae9f56c604c77a7ea96801a1acb35b1f025dc29142dedbb0d6a159",
  "normalized-certified-v1.json": "8a16a838f312c124cb673aaf7936be8ef88a3d96402af0de5f7177442d64f45b",
  "County.pdf": "6810bef51ce01560e85941d2ea95ebfe3715d25260cb3fe5e5b47e08a7c8b080",
  "Contest.pdf": "f90c39a1f0f966403baaa7382373946cc95c8d088bac102ea65a6c386c77c939",
  "certification-press.html": "37108a4604f97905753beaafe50e5651cc6eeff73295624ad103837fe17b76b1",
};

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
export async function retained(dir, file, sha256 = pins[file]) {
  const bytes = await readFile(path.join(dir, file));
  assert.equal(digest(bytes), sha256, "Digest mismatch: " + file);
  return bytes;
}

async function submissions(dir) {
  const manifest = JSON.parse(await retained(dir, "retrieval.json"));
  const read = async file => {
    const entry = manifest[file];
    assert.equal(entry.url, base + file);
    return JSON.parse(await retained(dir, file, entry.sha256));
  };
  const [state, ...counties] = await read("county.txt");
  assert.equal(state.tle, "11/03/2026 UNOFFICIAL GENERAL ELECTION RESULTS - STATEWIDE");
  assert.equal(state.cid, "0");
  assert.equal(counties.length, 100);
  const files = ["county.txt"];
  const rows = new Map();
  for (const county of counties) {
    assert.match(county.cid, /^(?:[1-9]\d?|100)$/);
    assert.equal(county.tle, "11/03/2026 OFFICIAL GENERAL ELECTION RESULTS - " + county.cnm);
    const file = "results_" + county.cid + ".txt";
    files.push(file);
    rows.set(county.cnm.toUpperCase(), { url: manifest[file].url, rows: parseSubmission(await read(file), county) });
  }
  assert.equal(new Set(files).size, 101, "Duplicate county source");
  assert.equal(rows.size, 100, "Duplicate county");
  return { rows, sources: files.map(file => manifest[file]) };
}

// The staged vote arrays follow that file's candidate order. Resolve each
// position by identity, then verify it against the corresponding original.
export function checkEdition(artifact, roster, sources, statewide) {
  const certified = statewide !== undefined;
  assert(artifact.version === 1 && artifact.state === "NC" && artifact.authority === authority &&
    artifact.electionDate === midtermEvent.date, "Wrong election");
  assert.equal(artifact.edition, certified ? "Nov. 24, 2026 certified state canvass" : "2026-11-21");
  assert.equal(artifact.status, certified ? "official_county_summary" : "reviewed_county_submissions");
  const matches = artifact.contests.filter(c => c.officeId === "1383" || c.id === "us-senate");
  assert.equal(matches.length, 1, "Expected exactly one Senate contest");
  const [race] = matches;
  assert(race.id === "us-senate" && race.officeId === "1383" && race.label === "U.S. Senate", "Wrong contest");
  assert.equal(race.candidates.length, choices.length);
  const candidates = race.candidates.map(({ id, name, party, votes }) => {
    assert(choices.some(c => c.id === id && c.name === name && c.party === party), "Changed candidate");
    return { id, label: name, votes };
  });

  assert.equal(sources.size, roster.size);
  assert.equal(race.counties.length, roster.size, "Incomplete county roster");
  const totals = new Map(choices.map(c => [c.id, columns.map(() => 0)]));
  const units = race.counties.map(county => {
    const label = roster.get(county.geoid);
    assert(label && label.toUpperCase() === county.name.toUpperCase(), "County identity mismatch");
    const source = sources.get(label.toUpperCase());
    assert(source, "Missing source for " + label);
    // The canvass uses one county abstract for all rows, not ENR URLs.
    if (certified) assert(!("sourceUrl" in county), "Unexpected certified county URL");
    else assert.equal(county.sourceUrl, source.url, "County submission URL mismatch");
    assert.equal(county.votes.length, choices.length, "Incomplete vote vector");
    const counts = candidates.map(({ id }, i) => {
      const { values } = source.rows.get(id);
      assert.equal(county.votes[i], values[0], "Source count mismatch: " + label + " choice " + id);
      values.forEach((n, j) => { totals.get(id)[j] += n; });
      return { choiceId: id, votes: values[0] };
    });
    return { id: county.geoid, label, totalVotes: county.total, counts };
  });
  const snapshot = contestCounts.parse({ expectedUnits: roster.size, totalVotes: race.total, choices: candidates, units });
  reconcileSnapshot(snapshot);
  if (certified) {
    for (const [id, values] of totals) {
      assert.deepEqual(values, statewide.get(id).values, "County/canvass disagreement for choice " + id);
    }
  }
  return snapshot;
}

export function compareSenate(prior, current, earlier, later) {
  const blocker = comparisonBlocker(current, prior);
  assert(!blocker, blocker);
  const changes = [];
  const previous = new Map(prior.units.map(unit => [unit.id, unit]));
  for (const unit of current.units) {
    const key = unit.label.toUpperCase();
    const before = new Map(previous.get(unit.id).counts.map(c => [c.choiceId, c.votes]));
    for (const { choiceId, votes } of unit.counts) {
      const from = before.get(choiceId);
      if (from === votes) continue;
      changes.push({
        unitId: unit.id, label: unit.label, choiceId, from, to: votes, delta: votes - from,
        sourceUrl: earlier.get(key).url, submissionRowIndex: earlier.get(key).rows.get(choiceId).row,
        countyAbstractPage: later.get(key).rows.get(choiceId).page,
      });
    }
  }
  return {
    voteDelta: current.totalVotes - prior.totalVotes,
    changedCounties: new Set(changes.map(c => c.unitId)).size,
    changes,
  };
}

// Only for the hash-pinned, manually reviewed board announcement. Do not
// infer certification from a generic dashboard label or a successful sum.
export function checkAnnouncement(html) {
  assert(html.includes(announcement) && html.includes("certified the results of the 2026 midterm elections in North Carolina"),
    "Unexpected State Board announcement");
  const list = html.match(/except for contests still under recount\.[^<]*<\/p><ul>(.*?)<\/ul>/s);
  assert(list, "Missing recount exceptions");
  assert.deepEqual(Array.from(list[1].matchAll(/<li\b[^>]*>(.*?)<\/li>/gs), m => m[1].split(" (")[0]),
    ["N.C. District Attorney, District 21", "N.C. House District 62"], "Review changed recount exceptions");
}

export async function reviewSenate(workspace, dashboard) {
  const root = path.join(workspace, ".etl");
  const dir = path.join(root, "nc-2026-certified");
  const earlier = await submissions(dashboard);
  const rosterFile = new URL("../data/nc-counties.geojson", import.meta.url);
  const { features } = JSON.parse(await readFile(rosterFile));
  const roster = new Map(features.map(({ properties: p }) => [p.GEOID, p.BASENAME]));
  assert.equal(roster.size, 100);
  const priorFile = "normalized-v1.json";
  const currentFile = "normalized-certified-v1.json";
  const priorData = JSON.parse(await retained(path.join(root, "nc-2026-edition"), priorFile));
  const certifiedData = JSON.parse(await retained(dir, currentFile));
  const prior = checkEdition(priorData, roster, earlier.rows);
  checkAnnouncement((await retained(dir, "certification-press.html")).toString("utf8"));
  const county = await readAbstract(await retained(dir, "County.pdf"), "County");
  const contest = await readAbstract(await retained(dir, "Contest.pdf"), "Contest");
  assert.equal(contest.size, 1, "Missing statewide Senate control");
  const later = new Map(Array.from(county, ([name, rows]) => [name.toUpperCase(), { rows }]));
  assert.equal(later.size, county.size, "Duplicate county in abstract");
  const current = checkEdition(certifiedData, roster, later, contest.get("STATE"));
  const summarize = snapshot => ({
    counties: snapshot.units.length, totalVotes: snapshot.totalVotes, choices: snapshot.choices,
  });
  return {
    event: midtermEvent.id, state: "NC", authority, contestId: "1383", contestName: "US SENATE",
    reportingGrain: "county", publicationEligible: false, reviewStatus: "reconciled",
    parser: "nc-2026-senate-v1",
    parserSha256: digest(await readFile(new URL("./lib/nc-2026-senate-sources.mjs", import.meta.url))),
    prior: {
      ...summarize(prior), edition: "2026-11-21", status: "unofficial",
      artifactSha256: pins[priorFile], retrievalManifestSha256: pins["retrieval.json"], sources: earlier.sources,
    },
    current: {
      ...summarize(current), edition: "2026-11-24", status: "certified",
      artifactSha256: pins[currentFile], statusEvidence: { url: announcement, sha256: pins["certification-press.html"] },
      sources: ["County", "Contest"].map(kind => ({
        url: canvass + kind + "-redacted_NCH62_DA21_w.pdf", sha256: pins[kind + ".pdf"],
      })),
    },
    ...compareSenate(prior, current, earlier.rows, later),
    caveats: [
      "Retained county submissions vs state canvass, not necessarily consecutive releases or corrections.",
      "The earlier statewide total sums county choices; neither edition measures ballots cast.",
      "No audited retrieval timestamps for the canvass records; do not infer them from file dates.",
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { workspace: { type: "string" }, dashboard: { type: "string" } } });
  assert(values.workspace && values.dashboard, "Supply --workspace and --dashboard for offline review");
  console.log(JSON.stringify(await reviewSenate(values.workspace, values.dashboard), null, 2));
}
