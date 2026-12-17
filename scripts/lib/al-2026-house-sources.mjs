import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { midtermEvent } from "../../src/lib/midterm-releases.ts";
import { canvassUrl, digest, isUnprinted, pins } from "./al-2026-statewide-sources.mjs";

export const censusSha = "292b0f517f4cb8bc158579a07a03f2a662b0fc6b07ed17f81fa49f9e9ab10fd2";
export const transcriptionSha = "504b5060912d78a6d15a944cb91314d7880093ad0ba9bcb21ba695e252a9f84a";
// Independent visual reading of the seven bold Total rows (D, R, write-in).
const totalsSha = "d30d2a0eeddf3332c22eb89e6838fb4fc7694b76d007945c38a4d96d9eba3d24";

export async function retainedJson(file, sha) {
  const bytes = await readFile(file);
  assert.equal(digest(bytes), sha, "Unreviewed Alabama House input: " + file);
  return JSON.parse(bytes);
}

function district(id, ordinal, dem, rep, unprinted = []) {
  const number = Number(ordinal[0]);
  const code = String(number).padStart(2, "0");
  const writeIn = "al-" + code + "-write-in";
  return {
    id, district: code, label: "AL-" + code, firstPage: 19 + 2 * number,
    name: "UNITED STATES REPRESENTATIVE, " + ordinal + " CONGRESSIONAL DISTRICT",
    choices: [
      { id: "al-" + code + "-dem", number: "001", label: dem, sourceParty: "DEM" },
      { id: "al-" + code + "-rep", number: "002", label: rep, sourceParty: "REP" },
      { id: writeIn, number: "003", label: "Write-In", sourceParty: "NON" },
    ],
    unprinted: unprinted.map(([county, geoid]) => ({ county, geoid, choiceId: writeIn })),
  };
}

export const offices = [
  district("00100910", "1ST", "Clyde Jones", "Jerry Carl"),
  district("00100920", "2ND", "Shomari C. Figures", "Rhett Marques"),
  district("00100930", "3RD", "Lee McInnis", "Mike Rogers"),
  district("00100940", "4TH", "Amanda N. Pusczek", "Robert B. Aderholt"),
  district("00100950", "5TH", "Andrew Sneed", "Dale W. Strong"),
  district("00100960", "6TH", "Maurice Mercer", "Gary Palmer", [["Coosa", "01037"], ["Talladega", "01121"]]),
  district("00100970", "7TH", "Terri Sewell", "Ammie Akin", [["Conecuh", "01035"], ["Perry", "01105"]]),
];

export function checkEdition(scan) {
  assert(scan.version === 1 && scan.state === "AL" && scan.office === "us_house" &&
    scan.electionDate === midtermEvent.date && scan.authority === "Alabama State Canvassing Board" &&
    scan.certifiedOn === "2026-11-23" && scan.signaturePage === 211 &&
    scan.sourceUrl === canvassUrl && scan.sourceSha256 === pins["canvass.pdf"], "Wrong House canvass");
  assert.deepEqual(scan.districts.map(d => d.district), offices.map(o => o.district), "Wrong House tables");
  assert.equal(digest(scan.districts.map(d => d.totals.join("|")).join(";")), totalsSha,
    "House district totals disagree with the signed Total rows");
}

const validCount = n => Number.isSafeInteger(n) && n >= 0;

// Each pair of tables lists all 67 counties. Only the printed reporting
// rows belong in the transcription; verify their identities against CD120.
export function readTable(office, table, parts, pageByCounty) {
  assert(table.district === office.district && table.totalPage === office.firstPage, "Wrong district or page");
  assert.deepEqual(table.columns, office.choices.map(c => c.label), "Wrong signed choices");
  assert.equal(table.totals.length, 3);
  assert(table.totals.every(validCount), "Invalid printed total");
  assert.deepEqual(table.parts.map(p => p.name), [...parts.keys()].sort(), "Wrong signed county parts");
  const signed = new Map();
  const sums = [0, 0, 0];
  for (const [i, { name, counts, page }] of table.parts.entries()) {
    const id = parts.get(name);
    assert.equal(page, office.firstPage + pageByCounty.get(name), "Wrong county page: " + name);
    assert.equal(counts.length, 3);
    const row = new Map();
    for (const [j, choice] of office.choices.entries()) {
      const votes = counts[j];
      if (isUnprinted(office, name, id, choice.id)) {
        assert.equal(votes, null, "Expected unprinted write-in: " + name);
      } else {
        assert(validCount(votes), "Missing or invalid signed count: " + name);
        sums[j] += votes;
      }
      const pointer = "/districts/" + (Number(office.district) - 1) + "/parts/" + i + "/counts/" + j;
      row.set(choice.id, { votes, page, pointer });
    }
    signed.set(id, row);
  }
  assert.deepEqual(sums, table.totals, "Printed county choices disagree with district controls");
  const controls = new Map(office.choices.map((c, i) => [c.id, table.totals[i]]));
  return { signed, controls };
}
