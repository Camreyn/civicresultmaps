import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { midtermEvent } from "../src/lib/midterm-releases.ts";
import { contestCounts, reconcileSnapshot } from "../src/lib/midterm-results.ts";
import { authority, columns, compareCountyChanges, digest, loadEditions, retained } from "./lib/nc-2026-common.mjs";
import * as house from "./lib/nc-2026-house-sources.mjs";

const rosterSha = "292b0f517f4cb8bc158579a07a03f2a662b0fc6b07ed17f81fa49f9e9ab10fd2";
const sortedKeys = map => [...map.keys()].sort();
const sum = rows => rows.reduce((n, r) => n + r.votes, 0);

function snapshot(parts, sources, controls, certified) {
  const totals = new Map(sortedKeys(controls).map(id => [id, columns.map(() => 0)]));
  assert.deepEqual(sortedKeys(sources), [...parts.values()].map(n => n.toUpperCase()).sort(),
    "Wrong county parts for district");
  const units = Array.from(parts, ([id, label]) => {
    const { rows } = sources.get(label.toUpperCase());
    assert.deepEqual(sortedKeys(rows), sortedKeys(controls), "Wrong choice roster in " + label);
    const counts = Array.from(totals, ([choiceId, values]) => {
      const row = rows.get(choiceId);
      const control = controls.get(choiceId);
      assert(row.name === control.name && row.party === control.party, "House choice identity mismatch");
      row.values.forEach((n, i) => { values[i] += n; });
      return { choiceId, votes: row.values[0] };
    });
    return { id, label, counts, totalVotes: sum(counts) };
  });
  const choices = Array.from(totals, ([id, values]) => {
    const control = controls.get(id);
    if (certified) assert.deepEqual(values, control.values, "Canvass method mismatch: " + control.name);
    return { id, label: control.name, votes: values[0] };
  });
  const counts = contestCounts.parse({ expectedUnits: parts.size, totalVotes: sum(choices), choices, units });
  reconcileSnapshot(counts);
  return counts;
}

export function reviewDistrict(district, parts, earlier, later, controls) {
  const prior = snapshot(parts, earlier, controls, false);
  const current = snapshot(parts, later, controls, true);
  const summarize = ({ totalVotes, choices }) => ({ totalVotes, choices });
  return {
    district, contestId: house.offices[district], countyParts: parts.size,
    countyGeoids: [...parts.keys()], prior: summarize(prior), current: summarize(current),
    controls: Array.from(controls, ([choiceId, row]) => ({
      choiceId, party: row.party, contestAbstractPage: row.page,
      ...Object.fromEntries(columns.map((column, i) => [column, row.values[i]])),
    })),
    ...compareCountyChanges(prior, current, earlier, later),
  };
}

export function reviewAll({ roster, earlier, county, contest }, byDistrict) {
  assert.deepEqual(Object.keys(byDistrict).sort(), house.districts, "Wrong Census district roster");
  assert.deepEqual(sortedKeys(county), house.districts, "Missing county abstract district");
  assert.deepEqual(sortedKeys(contest), house.districts, "Missing contest abstract district");
  const before = new Map(house.districts.map(d => [d, new Map()]));
  for (const [name, submission] of earlier.rows) {
    assert(submission.rows.size, "Missing House submission: " + name);
    for (const [district, rows] of submission.rows) {
      assert(before.has(district), "Unexpected district: " + district);
      before.get(district).set(name, { rows, url: submission.url });
    }
  }

  const districts = house.districts.map(district => {
    const ids = byDistrict[district];
    const parts = new Map(ids.map(id => [id, roster.get(id)]));
    assert(parts.size === ids.length && ids.every(id => roster.has(id)), "Invalid Census county ID");
    const later = new Map(Array.from(county.get(district), ([name, rows]) => [name, { rows }]));
    const controls = contest.get(district).get("DISTRICT");
    assert(controls?.size, "Missing district controls");
    return reviewDistrict(district, parts, before.get(district), later, controls);
  });
  const ids = districts.flatMap(d => d.countyGeoids);
  assert.equal(ids.length, 115, "Expected 115 county parts");
  assert.equal(new Set(ids).size, 100, "Expected all 100 counties");
  assert.equal(districts.reduce((n, d) => n + d.controls.length, 0), 40, "Unexpected district choices");
  assert.equal(districts.reduce((n, d) => n + d.controls.length * d.countyParts, 0), 327, "Unexpected county rows");
  return districts;
}

export async function reviewHouse(workspace, dashboard, rosterFile) {
  const census = JSON.parse(await retained(path.dirname(rosterFile), path.basename(rosterFile), rosterSha));
  const inputs = await loadEditions(workspace, dashboard, house);
  const districts = reviewAll(inputs, census.countyGeoidsByDistrict["37"]);
  const changes = districts.flatMap(d => d.changes);
  return {
    event: midtermEvent.id, state: "NC", authority, office: "us_house",
    reportingGrain: "county-within-district", publicationEligible: false, reviewStatus: "reconciled",
    parser: "nc-2026-house-v1",
    parserSha256: digest(await readFile(new URL("./lib/nc-2026-house-sources.mjs", import.meta.url))),
    commonSha256: digest(await readFile(new URL("./lib/nc-2026-common.mjs", import.meta.url))),
    geography: { url: census.url, archiveSha256: census.sha256, member: census.member, rosterSha256: rosterSha },
    prior: inputs.priorEvidence, current: inputs.currentEvidence, districts,
    changedDistricts: districts.filter(d => d.changes.length).length,
    changedCountyParts: districts.reduce((n, d) => n + d.changedCounties, 0),
    changedCounties: new Set(changes.map(c => c.unitId)).size,
    caveats: [
      "Two retained editions, not necessarily consecutive releases or corrections.",
      "Prior district totals sum submitted choices. Neither edition measures ballots cast.",
      "Split counties are separate parts within each district. Never treat a part as a whole county.",
      "The canvass files have no audited retrieval timestamps.",
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    workspace: { type: "string" }, dashboard: { type: "string" }, roster: { type: "string" },
  } });
  assert(values.workspace && values.dashboard && values.roster, "Supply --workspace, --dashboard and --roster");
  console.log(JSON.stringify(await reviewHouse(values.workspace, values.dashboard, values.roster), null, 2));
}
