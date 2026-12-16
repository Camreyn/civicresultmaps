import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { midtermEvent } from "../src/lib/midterm-releases.ts";
import {
  countyRoster, digest, parseUnofficial, pins, retained,
} from "./lib/al-2026-statewide-sources.mjs";
import { compareCountyChoices, loadWorkbook } from "./lib/al-2026-statewide-review.mjs";
import {
  censusSha, checkEdition, offices, readTable, retainedJson, transcriptionSha,
} from "./lib/al-2026-house-sources.mjs";

export function compareHouse(rows, tables, roster, byDistrict) {
  assert.deepEqual(Object.keys(byDistrict).sort(), offices.map(o => o.district), "Wrong Census districts");
  assert.deepEqual(tables.map(t => t.district), offices.map(o => o.district), "Wrong signed districts");
  for (const row of rows) {
    if (String(row[5]).startsWith("UNITED STATES REPRESENTATIVE")) {
      assert(offices.some(o => o.name === row[5] && o.id === row[4]), "Unknown House contest");
    }
  }
  // Both pages list counties alphabetically, including the out-of-district
  // rows. The first page ends with Hale; Henry starts the second.
  const names = [...roster.keys()].sort();
  const pageByCounty = new Map(names.map((name, i) => [name, i < 33 ? 0 : 1]));
  const districts = offices.map((office, i) => {
    const ids = byDistrict[office.district];
    const wanted = new Set(ids);
    // Preserve printed county order, independent of GeoJSON feature order.
    const parts = new Map(names.filter(name => wanted.has(roster.get(name))).map(name => [name, roster.get(name)]));
    assert(parts.size > 0 && parts.size === ids.length, "Duplicate or unknown Census county");
    const before = parseUnofficial(office, rows, roster, parts);
    const { signed, controls } = readTable(office, tables[i], parts, pageByCounty);
    const { counties, changedCounties, ...comparison } =
      compareCountyChoices(office, before, signed, parts, controls);
    return {
      district: office.district, contestId: office.id, contestName: office.name,
      tablePages: [office.firstPage, office.firstPage + 1], totalPage: office.firstPage,
      countyParts: counties, countyGeoids: [...parts.values()].sort(),
      changedCountyParts: changedCounties, ...comparison,
    };
  });
  const ids = districts.flatMap(d => d.countyGeoids);
  assert.equal(ids.length, 73, "Expected 73 county parts");
  assert.equal(new Set(ids).size, 67, "Expected all 67 Alabama counties");
  const changes = districts.flatMap(d => d.changes);
  const sum = fn => districts.reduce((n, d) => n + fn(d), 0);
  return {
    districts, countyParts: ids.length, counties: new Set(ids).size,
    comparableCells: sum(d => d.comparableCells), unprintedCells: sum(d => d.unprinted.length),
    changedCells: changes.length, changedCountyParts: sum(d => d.changedCountyParts),
    changedCounties: new Set(changes.map(c => c.unitId)).size,
    priorVotes: sum(d => d.prior.totalVotes), currentVotes: sum(d => d.current.totalVotes),
    voteDelta: sum(d => d.voteDelta),
  };
}

export async function reviewHouse({ workspace, batch, roster, transcription }) {
  const census = await retainedJson(roster, censusSha);
  const { entry, rows } = await loadWorkbook(batch);
  await retained(path.join(workspace, ".etl", "al-2026-signed"), "canvass.pdf");
  const scan = await retainedJson(transcription, transcriptionSha);
  checkEdition(scan);
  const comparison = compareHouse(rows, scan.districts, await countyRoster(), census.countyGeoidsByDistrict["01"]);
  const codeHash = async name => digest(await readFile(new URL("./lib/" + name, import.meta.url)));
  return {
    event: midtermEvent.id, state: "AL", office: "us_house", reportingGrain: "county-within-district",
    publicationEligible: false, reviewStatus: "reconciled_with_unprinted_cells",
    parser: "al-2026-house-v1", parserSha256: await codeHash("al-2026-house-sources.mjs"),
    commonSha256: await codeHash("al-2026-statewide-sources.mjs"),
    comparisonSha256: await codeHash("al-2026-statewide-review.mjs"),
    geography: { url: census.url, archiveSha256: census.sha256, member: census.member, rosterSha256: censusSha },
    prior: {
      status: "unofficial", authority: entry.authority, sourceUrl: entry.sourceUrl, sourceSha256: entry.sha256,
      manifestSha256: pins["manifest.json"], statusEvidence: entry.officialNavigation, sheet: "AllResults",
      observation: entry.downloadedAtCentral, timeBasis: entry.downloadTimeBasis,
    },
    current: {
      status: "certified", authority: scan.authority, certifiedOn: scan.certifiedOn,
      sourceUrl: scan.sourceUrl, sourceSha256: scan.sourceSha256, signaturePage: scan.signaturePage,
      transcriptionSha256: transcriptionSha,
    },
    ...comparison,
    caveats: [
      "Two retained observations, not necessarily consecutive releases or corrections. File times are not publication times.",
      "Compare only within a district and county. The seven-race sums count choices, not ballots.",
      "Unprinted write-ins are not reported zeros. Exclude them from cell changes; use printed district totals for vote deltas.",
      "No public snapshot is produced. The Census roster is a membership check, not a vote allocation.",
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    workspace: { type: "string" }, batch: { type: "string" }, roster: { type: "string" }, transcription: { type: "string" },
  } });
  assert(values.workspace && values.batch && values.roster && values.transcription,
    "Supply --workspace, --batch, --roster and --transcription");
  console.log(JSON.stringify(await reviewHouse(values), null, 2));
}
