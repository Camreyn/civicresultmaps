import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { midtermEvent } from "../src/lib/midterm-releases.ts";
import { digest, loadEdition } from "./lib/fl-2026-sources.mjs";
import { compareHouse } from "./lib/fl-2026-house.mjs";
import { districtSnapshot, registration } from "./lib/fl-2026-registration.mjs";
import { compareContest, compareTurnout, contests, parseVotes } from "./lib/fl-2026-statewide.mjs";

export async function reviewFlorida({ sources, previous, scope = "statewide" }) {
  assert(sources, "Supply --sources=<directory>");
  if (scope !== "registration") {
    assert(previous, "Supply --previous=<December 1 export>");
    assert.notEqual(resolve(previous), resolve(sources, "votes.txt"), "supply the earlier copy separately");
  }
  const edition = await loadEdition(sources, previous, scope);
  const { data } = edition;
  const rosterBytes = await readFile(new URL("../data/fl-counties.geojson", import.meta.url));
  assert.equal(digest(rosterBytes), "34865353a489a7bd608dda382073e71918079674f8b9ed1c06ff337e64bf0217",
    "Florida county roster changed");
  const roster = new Map(JSON.parse(rosterBytes).features.map(({ properties: p }) => [p.BASENAME, p.GEOID]));
  assert.equal(roster.size, 67);
  assert.equal(new Set(roster.values()).size, 67);
  assert([...roster.values()].every(id => /^12\d{3}$/.test(id)));

  const files = ["review-fl-2026-statewide", "lib/fl-2026-sources", "lib/fl-2026-registration"];
  if (scope !== "registration") files.push("lib/fl-2026-statewide");
  if (scope === "house") files.push("lib/fl-2026-house");
  if (scope === "registration") files.push("lib/fl-2026-miami-dade");
  const parsers = {};
  for (const file of files) {
    parsers[file] = digest(await readFile(new URL("./" + file + ".mjs", import.meta.url)));
  }
  const metadata = {
    state: "FL", parser: "fl-2026-" + scope + "-v1", publicationEligible: false, certificationVerified: false,
    sources: edition.sources, parsers, rosterSha256: digest(rosterBytes),
  };
  if (scope === "registration") {
    const { miamiSnapshot } = await import("./lib/fl-2026-miami-dade.mjs");
    return {
      ...metadata, reviewStatus: "needs_district_registration_review", reportingGrain: "county",
      primary: districtSnapshot(data, roster, true),
      general: districtSnapshot(data, roster, false),
      miamiDade: await miamiSnapshot(data["miami-october.pdf"]),
      caveats: [
        "Differences are each legislative rollup minus its own county control. Never add the two chambers.",
        "The later county report is not the October 5 snapshot. Aggregate data cannot identify voters or establish a cause.",
      ],
    };
  }

  const { counties, rollups, registered, parts } = registration(data, roster);
  const turnout = compareTurnout(data["reporting.html"], counties);
  assert.equal(turnout.total.eligible, registered);
  const house = scope === "house";
  const parsed = house ? compareHouse(data, counties, parts, turnout) :
    parseVotes(data["votes.txt"].toString("utf8"), counties);
  const comparisons = house ? parsed.comparisons : contests.map(race =>
    compareContest(data, race, parsed.results.get(race.id), counties, turnout));
  const { rowCount } = parsed;
  const countyChoicesCompared = comparisons.reduce((n, race) => n + race.labels.length * race.rows.length, 0);
  const votedParts = comparisons.reduce((n, race) => n + race.rows.length, 0);
  if (house) {
    assert.equal(votedParts, 98);
    assert.equal(comparisons.reduce((n, race) => n + race.labels.length, 0), 82);
    assert.equal(countyChoicesCompared, 282);
  }
  assert.equal(rowCount, 3063);
  const districtReviewRequired = rollups.some(row => row.differences.length);
  return {
    ...metadata, event: midtermEvent.id, election: midtermEvent.date, bookClosing: "2026-10-05",
    reportingGrain: house ? "county_part_by_congressional_district" : "county",
    reviewStatus: house ? "reconciled_with_unopposed_district" :
      districtReviewRequired ? "needs_district_registration_review" : "reconciled",
    authority: "Florida Department of State, Division of Elections",
    ...(house ? { unopposed: parsed.unopposed, countyParts: parts.length, votedParts } : {}),
    export: { identicalToDecember1: true, rowCount },
    registration: { registered, rollups, districtReviewRequired },
    turnout, comparisons,
    countyChoicesCompared,
    caveats: [
      "Retrieval dates identify the retained copies, not publication times or a sequence of revisions.",
      "Same-authority comparison, not an independent canvass or proof of certification.",
      house ? "FL-10 was unopposed. County turnout bounds combined House votes; it is not district turnout." :
        "Only statewide contests were reconciled. Turnout less votes is not a classification of ballots.",
      "District registration differences are unresolved; do not allocate or substitute district totals.",
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    scope: { type: "string" }, sources: { type: "string" }, previous: { type: "string" }, details: { type: "boolean" },
  } });
  const report = await reviewFlorida(values);
  if (!values.details && report.comparisons) {
    delete report.turnout.rows;
    for (const race of report.comparisons) delete race.rows;
  }
  console.log(JSON.stringify(report, null, 2));
}
