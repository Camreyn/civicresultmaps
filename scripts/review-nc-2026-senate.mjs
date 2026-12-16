import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { midtermEvent } from "../src/lib/midterm-releases.ts";
import { contestCounts, reconcileSnapshot } from "../src/lib/midterm-results.ts";
import { choices, parseAbstract, parseSubmission } from "./lib/nc-2026-senate-sources.mjs";
import {
  authority, columns, compareCountyChanges, digest, loadEditions, pins, retained,
} from "./lib/nc-2026-common.mjs";
export { checkAnnouncement, compareCountyChanges as compareSenate, retained } from "./lib/nc-2026-common.mjs";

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

export async function reviewSenate(workspace, dashboard) {
  const root = path.join(workspace, ".etl");
  const dir = path.join(root, "nc-2026-certified");
  const { roster, earlier, county, contest, priorEvidence, currentEvidence } =
    await loadEditions(workspace, dashboard, { parseSubmission, parseAbstract });
  const priorFile = "normalized-v1.json";
  const currentFile = "normalized-certified-v1.json";
  const priorData = JSON.parse(await retained(path.join(root, "nc-2026-edition"), priorFile));
  const certifiedData = JSON.parse(await retained(dir, currentFile));
  const prior = checkEdition(priorData, roster, earlier.rows);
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
    commonSha256: digest(await readFile(new URL("./lib/nc-2026-common.mjs", import.meta.url))),
    prior: { ...summarize(prior), ...priorEvidence, artifactSha256: pins[priorFile] },
    current: { ...summarize(current), ...currentEvidence, artifactSha256: pins[currentFile] },
    ...compareCountyChanges(prior, current, earlier.rows, later),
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
