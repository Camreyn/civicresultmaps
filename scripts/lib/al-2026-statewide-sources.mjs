import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import XLSX from "xlsx";

export const governor = {
  id: "00100880", name: "GOVERNOR", slug: "governor", label: "Governor", firstPage: 5,
  parser: "al-2026-governor-v1",
  choices: [
    { id: "jones", number: "001", label: "Doug Jones", party: "D", sourceParty: "DEM" },
    { id: "tuberville", number: "002", label: "Tommy Tuberville", party: "R", sourceParty: "REP" },
    { id: "governor-write-in", number: "003", label: "Write-In", party: "", sourceParty: "NON" },
  ],
  gridSha256: "40114d5d4b52031941233b8c63e800928ceed186d5da81e3c96bbfcc0495652e",
  totalsSha256: "ab3dd531f6f4e1f2c6f8b195d462997f2c24145e4a3b2a5b4fbc8bc2724a2083",
};

export const lieutenantGovernor = {
  id: "00100890", name: "LIEUTENANT GOVERNOR", slug: "lieutenant-governor",
  label: "Lieutenant Governor", firstPage: 5, parser: "al-2026-lieutenant-governor-v1",
  choices: [
    { id: "ensler", number: "001", label: "Phillip Ensler", party: "D", sourceParty: "DEM" },
    { id: "wahl", number: "002", label: "John Wahl", party: "R", sourceParty: "REP" },
    { id: "ltg-write-in", number: "003", label: "Write-In", party: "", sourceParty: "NON" },
  ],
  gridSha256: "7205f46cecf379dff52f1742ad5bb717d3b6f935735bdf67f21276c71f1eed5c",
  totalsSha256: "66bcd1a091d2d3d77b5033c15d6e5257899acf41b1cb0ffdb66a14e7bced54fd",
};

export const senate = {
  id: "00100900", name: "UNITED STATES SENATOR", slug: "us-senate", label: "U.S. Senate", firstPage: 7,
  parser: "al-2026-senate-v1",
  unprinted: [{ county: "Bullock", geoid: "01011", choiceId: "senate-write-in" }],
  choices: [
    { id: "wess", number: "001", label: "Everett Wess", party: "D", sourceParty: "DEM" },
    { id: "moore", number: "002", label: "Barry Moore", party: "R", sourceParty: "REP" },
    { id: "senate-write-in", number: "003", label: "Write-In", party: "", sourceParty: "NON" },
  ],
  gridSha256: "ad9cd83792f00a91e0f3060ae29225be1b36de81e66eb717e79874891b2941c2",
  totalsSha256: "596a2eeac9134445692bbeddf544ef842e1ee3d4b1b7ddf94006d7426f27a5cf",
};

export const attorneyGeneral = {
  id: "00101200", name: "ATTORNEY GENERAL", slug: "attorney-general",
  label: "Attorney General", firstPage: 7, parser: "al-2026-attorney-general-v1",
  unprinted: [{ county: "Sumter", geoid: "01119", choiceId: "ag-write-in" }],
  choices: [
    { id: "mclaughlin", number: "001", label: "Jeff McLaughlin", party: "D", sourceParty: "DEM" },
    { id: "robertson", number: "002", label: "Katherine Robertson", party: "R", sourceParty: "REP" },
    { id: "ag-write-in", number: "003", label: "Write-In", party: "", sourceParty: "NON" },
  ],
  gridSha256: "8d4635c7b0b8ac9f0985a3869206b25af7f359e7a9acdff1d4028a899fd7f3bd",
  totalsSha256: "d76778b6d89803fa6ddad3bc7a2aaca3ca22575537a9871f614e4482528b4570",
};

export const secretaryOfState = {
  id: "00101500", name: "SECRETARY OF STATE", label: "Secretary of State", firstPage: 11,
  canvassTitle: "Secretary Of State", parser: "al-2026-secretary-of-state-v1",
  unprinted: [{ county: "Perry", geoid: "01105", choiceId: "sos-write-in" }],
  choices: [
    { id: "rogers", number: "001", label: "Wayne Rogers", sourceParty: "DEM" },
    { id: "dobson", number: "002", label: "Caroleene Dobson", sourceParty: "REP" },
    { id: "sos-write-in", number: "003", label: "Write-In", sourceParty: "NON" },
  ],
  transcriptionSha256: "af27c78a4e1bc06f779ea9127ea611c406689b3a7293fe5995cb52d620cf89ce",
  totalsSha256: "6a39d80387b42ca0b23d257497dce06e9ecd45a80023d755f0ea1f269297b930",
};

export const stateTreasurer = {
  id: "00101600", name: "STATE TREASURER", label: "State Treasurer", firstPage: 11,
  canvassTitle: "State Treasurer", parser: "al-2026-state-treasurer-v1",
  unprinted: [
    { county: "Bullock", geoid: "01011", choiceId: "treasurer-write-in" },
    { county: "Conecuh", geoid: "01035", choiceId: "treasurer-write-in" },
    { county: "Coosa", geoid: "01037", choiceId: "treasurer-write-in" },
    { county: "Lowndes", geoid: "01085", choiceId: "treasurer-write-in" },
  ],
  choices: [
    { id: "houston", number: "001", label: "Rosilyn Houston", sourceParty: "DEM" },
    { id: "boozer", number: "002", label: "Young Boozer", sourceParty: "REP" },
    { id: "treasurer-write-in", number: "003", label: "Write-In", sourceParty: "NON" },
  ],
  transcriptionSha256: "3c2bd7a92d1f0533c2fc8376bfcf19a47584e48db533f0973c32365b59167a06",
  totalsSha256: "5fc56cea50a593a8c171533e58289e01d4a84524c23c0a813b0a57432202e70d",
};

export const stateAuditor = {
  id: "00101700", name: "STATE AUDITOR", label: "State Auditor", firstPage: 13,
  canvassTitle: "State Auditor", parser: "al-2026-state-auditor-v1",
  unprinted: [
    { county: "Bullock", geoid: "01011", choiceId: "auditor-write-in" },
    { county: "Conecuh", geoid: "01035", choiceId: "auditor-write-in" },
    { county: "Lowndes", geoid: "01085", choiceId: "auditor-write-in" },
    { county: "Perry", geoid: "01105", choiceId: "auditor-write-in" },
    { county: "Sumter", geoid: "01119", choiceId: "auditor-write-in" },
  ],
  choices: [
    { id: "edwards", number: "001", label: "Violet Edwards", sourceParty: "DEM" },
    { id: "sorrell", number: "002", label: "Andrew Sorrell", sourceParty: "REP" },
    { id: "auditor-write-in", number: "003", label: "Write-In", sourceParty: "NON" },
  ],
  transcriptionSha256: "4560351e2303a62f43e3a2ca6b16223c79615121bbc817d6afb4cf0f776f7448",
  totalsSha256: "352f9ea1acd3113b2affac339d24f6b1f61731788306089943a3de764c1ccbc2",
};

export const agriculture = {
  id: "00102300", name: "COMMISSIONER OF AGRICULTURE AND INDUSTRIES", firstPage: 13,
  label: "Commissioner of Agriculture and Industries", parser: "al-2026-agriculture-v1",
  canvassTitle: "Commissioner Of Agriculture And Industries",
  unprinted: [{ county: "Conecuh", geoid: "01035", choiceId: "agriculture-write-in" }],
  choices: [
    { id: "sparks", number: "001", label: "Ron Sparks", sourceParty: "DEM" },
    { id: "hill", number: "002", label: "Corey Hill", sourceParty: "REP" },
    { id: "agriculture-write-in", number: "003", label: "Write-In", sourceParty: "NON" },
  ],
  transcriptionSha256: "0d29484b7aee49e4c15d664dc28e5801e19de7838fac8f113b2716217728e4ef",
  totalsSha256: "634f580f890b9bf9642ad13a77a1d1765a3f72a7cfd95f4c37188b3717f55a61",
};

export function isUnprinted(contest, county, geoid, choiceId) {
  return (contest.unprinted ?? []).some(gap =>
    gap.county === county && gap.geoid === geoid && gap.choiceId === choiceId);
}

export const canvassUrl = "https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf";
export const workbookUrl = "https://www2.alabamavotes.gov/electionNight/statewideResultsByContest.aspx?ecode=1001305";
export const pins = {
  "manifest.json": "79aa2623f85c700afe91e9437a1a896831cc597950bf59940e2a4bdac6601833",
  "al-sos-election-export.xlsx": "da3aad1a6c447abeb9d114b96c111c277da7a57342c6d1ec93dc2da90b4ae69a",
  "canvass.pdf": "d256dc456d30698722642dbfcaf6acf819528eb4bbd7d54982453bf850579c79",
  "visual-expanded.tsv": "7e8814f06021d7ea7293502acdcb89584871ec9fb709f6050ebbc2b1a28f1cbe",
  "normalized-four-v1.json": "355831582a83533e3890a50a1fd0de77eefb8e68416049a2ffc7219a1529a932",
};

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
export async function retained(dir, file) {
  assert(Object.hasOwn(pins, file), "Unreviewed Alabama input");
  const bytes = await readFile(path.join(dir, file));
  assert.equal(digest(bytes), pins[file], "Digest mismatch: " + file);
  return bytes;
}

const headers = ["Election Code", "Election Title", "County Code", "County Name", "Contest Code",
  "Contest Title", "Candidate Number", "Candidate Name", "Votes", "Party Code"];

export async function countyRoster() {
  const { features } = JSON.parse(await readFile(new URL("../../data/al-counties.geojson", import.meta.url)));
  const roster = new Map(features.map(({ properties: p }) => [p.BASENAME, p.GEOID]));
  assert.equal(features.length, 67);
  assert.equal(roster.size, 67);
  assert.equal(new Set(roster.values()).size, 67);
  for (const id of roster.values()) assert.match(id, /^01\d{3}$/);
  return roster;
}

export function workbookRows(bytes) {
  const sheet = XLSX.read(bytes, { type: "buffer", sheets: "AllResults" }).Sheets.AllResults;
  assert.equal(sheet?.["!ref"], "A1:J5614", "Unexpected results worksheet");
  assert(!Object.values(sheet).some(cell => cell?.f), "Expected literal results only");
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null, blankrows: true });
}

// The reviewed export numbers the three large counties first, then the
// remaining counties alphabetically. These two-digit codes are NOT FIPS.
export function parseUnofficial(contest, rows, roster, parts = roster) {
  const { choices } = contest;
  assert.deepEqual(rows[0], headers, "Wrong results columns");
  const first = ["Jefferson", "Mobile", "Montgomery"];
  const codes = [...first, ...[...roster.keys()].filter(n => !first.includes(n)).sort()];
  const units = new Map();
  for (const [index, row] of rows.entries()) {
    if (row[4] !== contest.id && row[5] !== contest.name) continue;
    const [election, title, code, name, office, label, number, candidate, votes, party] = row;
    assert(election === 1001305 && title === "2026 GENERAL ELECTION" &&
      office === contest.id && label === contest.name, "Wrong election or office");
    const id = parts.get(name);
    assert(id && roster.get(name) === id && code === String(codes.indexOf(name) + 1).padStart(2, "0"), "County code/name mismatch");
    const choice = choices.find(c => c.number === number && c.label === candidate && c.sourceParty === party);
    assert(choice, "Unexpected " + contest.label + " choice");
    assert(Number.isSafeInteger(votes) && votes >= 0, "Missing or invalid workbook votes");
    if (!units.has(id)) units.set(id, new Map());
    const group = units.get(id);
    assert(!group.has(choice.id), "Duplicate workbook choice");
    group.set(choice.id, { votes, cell: "AllResults!I" + (index + 1) });
  }
  assert.equal(units.size, parts.size, "Incomplete workbook roster");
  for (const group of units.values()) assert.equal(group.size, choices.length, "Missing workbook choice");
  return units;
}

// This is a scan. Read the retained, independently checked transcription,
// never coerce a blank in the original into a reported zero.
export function parseSigned(contest, text, roster) {
  const [header, ...lines] = text.trimEnd().split(/\r?\n/);
  assert.equal(header, "county\tjones\ttuberville\tgovernor-write-in\twess\tmoore\tsenate-write-in" +
    "\tensler\twahl\tltg-write-in\tmclaughlin\trobertson\tag-write-in");
  const columns = header.split("\t");
  const names = [...roster.keys()].sort();
  assert.equal(lines.length, names.length, "Incomplete canvass roster");
  const units = new Map();
  for (const [index, line] of lines.entries()) {
    const fields = line.split("\t");
    assert.equal(fields.length, 13, "Unexpected canvass column count");
    const name = fields[0];
    assert.equal(name, names[index], "Unexpected canvass county or page order");
    const row = new Map();
    for (const choice of contest.choices) {
      const raw = fields[columns.indexOf(choice.id)];
      const blank = isUnprinted(contest, name, roster.get(name), choice.id);
      if (blank) assert.equal(raw, "-", "Expected unprinted " + name + " write-in");
      else assert.match(raw, /^(0|[1-9]\d*)$/, "Invalid canvass count or misplaced blank");
      const votes = blank ? null : Number(raw);
      assert(blank || Number.isSafeInteger(votes));
      row.set(choice.id, { votes, page: contest.firstPage + (index < 33 ? 0 : 1), transcriptionLine: index + 2 });
    }
    units.set(roster.get(name), row);
  }
  return units;
}

// The old four-office staging file encodes the two unprinted write-ins as zeros.
// Check that representation but never use a placeholder as a source count.
export function checkStaging(contest, artifact, signed, roster) {
  const { choices } = contest;
  assert(artifact.version === 1 && artifact.state === "AL" && artifact.electionDate === "2026-11-03" &&
    artifact.authority === "Alabama State Canvassing Board" && artifact.status === "signed_state_canvass" &&
    artifact.edition === "Nov. 23, 2026 certified state canvass", "Wrong Alabama canvass edition");
  const matches = artifact.contests.filter(c => c.id === contest.slug || c.label === contest.label);
  assert.equal(matches.length, 1, "Expected one " + contest.label + " contest");
  const [race] = matches;
  assert(race.id === contest.slug && race.label === contest.label, "Wrong contest");
  const source = artifact.sources.filter(s => s.url === canvassUrl + "#page=" + contest.firstPage);
  assert.equal(source.length, 1);
  assert.equal(source[0].sha256, pins["canvass.pdf"]);
  assert.deepEqual(race.sources, [source[0].file]);
  assert.deepEqual(race.candidates.map(c => c.id).sort(), choices.map(c => c.id).sort());
  const totals = new Map();
  for (const c of race.candidates) {
    const choice = choices.find(item => item.id === c.id);
    assert.equal(c.name, choice.label === "Write-In" ? "Write-in" : choice.label);
    assert.equal(c.party, choice.party);
    const printed = [...signed.values()].map(row => row.get(c.id).votes).filter(n => n !== null);
    const total = printed.reduce((sum, n) => sum + n, 0);
    assert.equal(total, c.votes, "Signed column total mismatch: " + c.name);
    totals.set(c.id, c.votes);
  }
  const seen = new Set();
  for (const county of race.counties) {
    assert.equal(roster.get(county.name), county.geoid, "Staged county mismatch");
    assert(!seen.has(county.geoid), "Duplicate staged county");
    seen.add(county.geoid);
    const values = race.candidates.map(c => signed.get(county.geoid).get(c.id).votes);
    assert.deepEqual(county.votes, values.map(n => n ?? 0), "Staging mismatch: " + county.name);
    assert.equal(county.total, values.filter(n => n !== null).reduce((sum, n) => sum + n, 0));
  }
  assert.equal(seen.size, roster.size, "Incomplete staged counties");
  assert.equal([...totals.values()].reduce((sum, n) => sum + n, 0), race.total);
  return totals;
}

// The bold Total row on the first physical page of each table was read
// independently of the county grid, in printed choice order.
export function verifyPrintedTotals(contest, controls) {
  const printed = contest.choices.map(c => controls.get(c.id)).join("|");
  assert.equal(digest(printed), contest.totalsSha256,
    "Statewide choices disagree with the signed Total row");
}

const validCount = n => Number.isSafeInteger(n) && n >= 0;

// Shared layout of the two-page statewide and congressional tables.
export function readCanvassTable(office, table, parts, pageByCounty, prefix = "") {
  assert.equal(table.totalPage, office.firstPage, "Wrong canvass total page");
  assert.deepEqual(table.columns, office.choices.map(c => c.label), "Wrong signed choices");
  assert.equal(table.totals.length, 3);
  assert(table.totals.every(validCount), "Invalid printed total");
  assert.deepEqual(table.parts.map(p => p.name), [...parts.keys()].sort(), "Wrong signed county parts");
  const signed = new Map();
  const sums = [0, 0, 0];
  for (const [i, { name, counts, page }] of table.parts.entries()) {
    const id = parts.get(name);
    assert.equal(page, office.firstPage + pageByCounty.get(name), "Wrong county page: " + name);
    assert(Array.isArray(counts) && counts.length === 3, "Expected three counts");
    const row = new Map();
    for (const [j, choice] of office.choices.entries()) {
      const votes = counts[j];
      if (isUnprinted(office, name, id, choice.id)) {
        assert.equal(votes, null, "Expected unprinted write-in: " + name);
      } else {
        assert(validCount(votes), "Missing or invalid signed count: " + name);
        sums[j] += votes;
      }
      const pointer = prefix + "/parts/" + i + "/counts/" + j;
      row.set(choice.id, { votes, page, pointer });
    }
    signed.set(id, row);
  }
  assert.deepEqual(sums, table.totals, "Printed county choices disagree with printed totals");
  const controls = new Map(office.choices.map((c, i) => [c.id, table.totals[i]]));
  return { signed, controls };
}

export function readStatewideTable(office, scan, roster) {
  assert(scan.version === 1 && scan.state === "AL" && scan.electionDate === "2026-11-03" &&
    scan.authority === "Alabama State Canvassing Board" && scan.certifiedOn === "2026-11-23" &&
    scan.signaturePage === 211 && scan.sourceUrl === canvassUrl && scan.sourceSha256 === pins["canvass.pdf"] &&
    scan.contestId === office.id && scan.contestName === office.canvassTitle, "Wrong " + office.label + " canvass");
  const names = [...roster.keys()].sort();
  const pageByCounty = new Map(names.map((name, i) => [name, i < 33 ? 0 : 1]));
  return readCanvassTable(office, scan, roster, pageByCounty);
}

export const readSecretaryTable = readStatewideTable.bind(null, secretaryOfState);
