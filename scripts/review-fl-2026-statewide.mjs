import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { midtermEvent } from "../src/lib/midterm-releases.ts";
import { digest, loadEdition } from "./lib/fl-2026-sources.mjs";
import { registration } from "./lib/fl-2026-registration.mjs";
import { compareContest, compareTurnout, contests, parseVotes } from "./lib/fl-2026-statewide.mjs";

export async function reviewFlorida({ sources, previous }) {
  assert(sources && previous, "Supply --sources=<directory> and --previous=<December 1 export>");
  assert.notEqual(resolve(previous), resolve(sources, "votes.txt"), "supply the earlier copy separately");
  const edition = await loadEdition(sources, previous);
  const { data } = edition;
  const rosterBytes = await readFile(new URL("../data/fl-counties.geojson", import.meta.url));
  assert.equal(digest(rosterBytes), "34865353a489a7bd608dda382073e71918079674f8b9ed1c06ff337e64bf0217",
    "Florida county roster changed");
  const roster = new Map(JSON.parse(rosterBytes).features.map(({ properties: p }) => [p.BASENAME, p.GEOID]));
  assert.equal(roster.size, 67);
  assert.equal(new Set(roster.values()).size, 67);
  assert([...roster.values()].every(id => /^12\d{3}$/.test(id)));

  const { counties, rollups, registered } = registration(data, roster);
  const turnout = compareTurnout(data["reporting.html"], counties);
  assert.equal(turnout.total.eligible, registered);
  const { results, rowCount } = parseVotes(data["votes.txt"].toString("utf8"), counties);
  assert.equal(rowCount, 3063);
  const comparisons = contests.map(race => compareContest(data, race, results.get(race.id), counties, turnout));
  const parsers = {};
  for (const file of ["review-fl-2026-statewide", "lib/fl-2026-sources", "lib/fl-2026-registration", "lib/fl-2026-statewide"]) {
    parsers[file] = digest(await readFile(new URL("./" + file + ".mjs", import.meta.url)));
  }
  const districtReviewRequired = rollups.some(row => row.differences.length);
  return {
    event: midtermEvent.id, state: "FL", election: midtermEvent.date, bookClosing: "2026-10-05",
    reportingGrain: "county", parser: "fl-2026-statewide-v1",
    publicationEligible: false, certificationVerified: false,
    reviewStatus: districtReviewRequired ? "needs_district_registration_review" : "reconciled",
    authority: "Florida Department of State, Division of Elections",
    sources: edition.sources, parsers, rosterSha256: digest(rosterBytes),
    export: { identicalToDecember1: true, rowCount },
    registration: { registered, rollups, districtReviewRequired },
    turnout, comparisons,
    countyChoicesCompared: comparisons.reduce((n, race) => n + race.labels.length * race.rows.length, 0),
    caveats: [
      "Retrieval dates identify the retained copies, not publication times or a sequence of revisions.",
      "Same-authority comparison, not an independent canvass or proof of certification.",
      "Only statewide contests were reconciled. Turnout less votes is not a classification of ballots.",
      "District registration differences are unresolved; do not allocate or substitute district totals.",
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    sources: { type: "string" }, previous: { type: "string" }, details: { type: "boolean" },
  } });
  const report = await reviewFlorida(values);
  if (!values.details) {
    delete report.turnout.rows;
    for (const race of report.comparisons) delete race.rows;
  }
  console.log(JSON.stringify(report, null, 2));
}
