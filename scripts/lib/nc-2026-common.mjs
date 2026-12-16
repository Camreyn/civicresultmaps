import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import { comparisonBlocker } from "../../src/lib/midterm-results.ts";

export const authority = "North Carolina State Board of Elections";
const base = "https://er.ncsbe.gov/enr/20261103/data/";
const announcement = "https://www.ncsbe.gov/news/press-releases/2026/11/24/state-board-unanimously-certifies-midterm-elections";
const canvass = "https://s3.amazonaws.com/dl.ncsbe.gov/State_Board_Meeting_Docs/2026-11-24/Canvass/State_Composite_Abstract_Report-";
export const pins = {
  "retrieval.json": "80ee4deb4ba5f81c9f23d6f13182e7d3e67d3641ccb8bb37d0864419367b2d2e",
  "normalized-v1.json": "147c6558adae9f56c604c77a7ea96801a1acb35b1f025dc29142dedbb0d6a159",
  "normalized-certified-v1.json": "8a16a838f312c124cb673aaf7936be8ef88a3d96402af0de5f7177442d64f45b",
  "County.pdf": "6810bef51ce01560e85941d2ea95ebfe3715d25260cb3fe5e5b47e08a7c8b080",
  "Contest.pdf": "f90c39a1f0f966403baaa7382373946cc95c8d088bac102ea65a6c386c77c939",
  "certification-press.html": "37108a4604f97905753beaafe50e5651cc6eeff73295624ad103837fe17b76b1",
};

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
export async function retained(dir, file, sha256 = pins[file]) {
  const bytes = await readFile(path.join(dir, file));
  assert.equal(digest(bytes), sha256, "Digest mismatch: " + file);
  return bytes;
}

async function submissions(dir, parseSubmission) {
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

export function compareCountyChanges(prior, current, earlier, later) {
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

export const columns = ["total", "electionDay", "earlyVoting", "absenteeByMail", "provisional"];

export function checkVector(values) {
  assert(values.length === columns.length && values.every(n => Number.isSafeInteger(n) && n >= 0),
    "Missing or invalid vote count");
  assert.equal(values[0], values.slice(1).reduce((a, b) => a + b, 0), "Voting methods disagree");
  return values;
}

// pdf-parse reads the five numeric cells right-to-left in BOTH pinned
// abstracts. The county file prints the name first; the contest file last.
export function readRow(line, statewide) {
  const cells = line.split("\t");
  if (statewide) cells.unshift(cells.pop());
  else {
    const split = cells[0].lastIndexOf(" ");
    cells.splice(0, 1, cells[0].slice(0, split), cells[0].slice(split + 1));
  }
  const name = cells.shift();
  const party = cells.length === 5 ? "" : cells.pop();
  const values = cells.reverse().map(cell => {
    assert.match(cell, /^(?:0|[1-9]\d{0,2}(?:,\d{3})*)$/, "Invalid printed count");
    return Number(cell.replaceAll(",", ""));
  });
  return { name, party, values: checkVector(values) };
}

export function submissionVector(row) {
  const counts = [row.vct, row.evc, row.ovc, row.avc, row.pvc].map(cell => {
    assert.match(cell, /^(0|[1-9]\d*)$/, "Invalid submission count");
    return Number(cell);
  });
  return checkVector(counts);
}

async function readAbstract(bytes, kind, parseAbstract) {
  const pdf = new PDFParse({ data: bytes });
  try {
    const { pages } = await pdf.getText();
    assert.equal(pages.length, kind === "County" ? 105 : 18, "Unexpected page count");
    return parseAbstract(pages, kind);
  } finally {
    await pdf.destroy();
  }
}

export async function loadEditions(workspace, dashboard, { parseSubmission, parseAbstract }) {
  const dir = path.join(workspace, ".etl", "nc-2026-certified");
  const earlier = await submissions(dashboard, parseSubmission);
  const { features } = JSON.parse(await readFile(new URL("../../data/nc-counties.geojson", import.meta.url)));
  const roster = new Map(features.map(({ properties: p }) => [p.GEOID, p.BASENAME]));
  assert.equal(roster.size, 100);
  assert.equal(new Set(roster.values()).size, 100);
  checkAnnouncement((await retained(dir, "certification-press.html")).toString("utf8"));
  const county = await readAbstract(await retained(dir, "County.pdf"), "County", parseAbstract);
  const contest = await readAbstract(await retained(dir, "Contest.pdf"), "Contest", parseAbstract);
  return {
    roster, earlier, county, contest,
    priorEvidence: {
      edition: "2026-11-21", status: "unofficial",
      retrievalManifestSha256: pins["retrieval.json"], sources: earlier.sources,
    },
    currentEvidence: {
      edition: "2026-11-24", status: "certified",
      statusEvidence: { url: announcement, sha256: pins["certification-press.html"] },
      sources: ["County", "Contest"].map(kind => ({
        url: canvass + kind + "-redacted_NCH62_DA21_w.pdf", sha256: pins[kind + ".pdf"],
      })),
    },
  };
}
