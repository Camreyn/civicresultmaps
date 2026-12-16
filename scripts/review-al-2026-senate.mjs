import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { midtermEvent } from "../src/lib/midterm-releases.ts";
import { contestCounts, reconcileSnapshot } from "../src/lib/midterm-results.ts";
import {
  canvassUrl, checkStaging, choices, contest, countyRoster, digest, parseSigned,
  parseUnofficial, pins, retained, verifyPrintedTotals, workbookRows, workbookUrl,
} from "./lib/al-2026-senate-sources.mjs";

const sum = counts => counts.reduce((n, c) => n + c.votes, 0);
const summarize = totals => {
  const rows = choices.map(({ id, label }) => ({ id, label, votes: totals.get(id) }));
  return { totalVotes: sum(rows), choices: rows };
};

export function compareSenate(earlier, signed, roster, controls) {
  assert.equal(earlier.size, roster.size);
  assert.equal(signed.size, roster.size);
  const changes = [], unprinted = [];
  const totals = new Map(choices.map(c => [c.id, 0]));
  const units = Array.from(roster, ([label, id]) => {
    const from = earlier.get(id), to = signed.get(id);
    assert(from?.size === choices.length && to?.size === choices.length, "Incomplete county: " + label);
    const counts = choices.map(({ id: choiceId }) => {
      const previous = from.get(choiceId), current = to.get(choiceId);
      const before = previous.votes, after = current.votes;
      totals.set(choiceId, totals.get(choiceId) + before);
      const entry = {
        unitId: id, label, choiceId, from: before, to: after, workbookCell: previous.cell,
        canvassPage: current.page, transcriptionLine: current.transcriptionLine,
      };
      if (after === null) {
        assert(id === "01011" && choiceId === "senate-write-in", "Unexpected unprinted choice");
        unprinted.push({ ...entry, delta: null });
      } else if (before !== after) {
        changes.push({ ...entry, delta: after - before });
      }
      return { choiceId, votes: before };
    });
    return { id, label, counts, totalVotes: sum(counts) };
  });
  assert.equal(unprinted.length, 1, "Expected one unprinted choice");
  const prior = summarize(totals);
  reconcileSnapshot(contestCounts.parse({ ...prior, expectedUnits: roster.size, units }));
  // The certified grid has no explicit value for one cell. Never create
  // a complete resultSnapshot or derive statewide figures from the deltas.
  const current = summarize(controls);
  return {
    prior, current, voteDelta: current.totalVotes - prior.totalVotes,
    counties: roster.size, comparableCells: roster.size * choices.length - unprinted.length,
    changedCounties: new Set(changes.map(c => c.unitId)).size, changes, unprinted,
  };
}

export async function reviewSenate(workspace, batch) {
  const dir = path.join(workspace, ".etl", "al-2026-signed");
  const roster = await countyRoster();
  const manifest = JSON.parse(await retained(batch, "manifest.json"));
  const entries = manifest.artifacts.filter(a => a.state === "AL");
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert(entry.file === "al-sos-election-export.xlsx" && entry.sourceUrl === workbookUrl &&
    entry.sha256 === pins[entry.file] && entry.electionDate === midtermEvent.date &&
    entry.authority === "Alabama Secretary of State", "Wrong general-election source");
  const earlier = parseUnofficial(workbookRows(await retained(batch, entry.file)), roster);

  // Physical pp. 7–8 and signature p. 211 of this exact scanned edition
  // were reviewed manually. A new file requires a fresh visual review.
  await retained(dir, "canvass.pdf");
  const signed = parseSigned((await retained(dir, "visual-expanded.tsv")).toString("utf8"), roster);
  const cells = [...signed.values()].map(row => choices.map(c => row.get(c.id).votes ?? "-").join(" "));
  assert.equal(digest(cells.join(";")), "ad9cd83792f00a91e0f3060ae29225be1b36de81e66eb717e79874891b2941c2",
    "Independent Senate transcription mismatch");
  const staged = JSON.parse(await retained(dir, "normalized-four-v1.json"));
  const controls = checkStaging(staged, signed, roster);
  verifyPrintedTotals(controls);
  const comparison = compareSenate(earlier, signed, roster, controls);
  return {
    event: midtermEvent.id, state: "AL", contestId: contest.id, contestName: contest.name,
    reportingGrain: "county", publicationEligible: false, reviewStatus: "reconciled_with_unprinted_cell",
    parser: "al-2026-senate-v1",
    parserSha256: digest(await readFile(new URL("./lib/al-2026-senate-sources.mjs", import.meta.url))),
    ...comparison,
    prior: {
      ...comparison.prior, status: "unofficial", authority: entry.authority, sourceUrl: workbookUrl,
      sourceSha256: entry.sha256, manifestSha256: pins["manifest.json"], statusEvidence: entry.officialNavigation,
      observation: entry.downloadedAtCentral, timeBasis: entry.downloadTimeBasis, sheet: "AllResults",
      totalsBasis: "Sum of all 67 workbook county submissions by choice.",
    },
    current: {
      ...comparison.current, status: "certified", authority: staged.authority, certifiedOn: "2026-11-23",
      sourceUrl: canvassUrl, sourceSha256: pins["canvass.pdf"], tablePages: [7, 8], signaturePage: 211,
      totalsBasis: "Sum of the three statewide choice controls printed in the Total row on physical page 7.",
      transcriptionSha256: pins["visual-expanded.tsv"], artifactSha256: pins["normalized-four-v1.json"],
    },
    caveats: [
      "Two retained observations, not necessarily consecutive releases or corrections. Choice totals are not ballots.",
      "Bullock's Senate write-in is unprinted, not a reported zero. No comparison for that cell.",
      "File times are not publication or audited retrieval timestamps. No public snapshot is produced.",
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { workspace: { type: "string" }, batch: { type: "string" } } });
  assert(values.workspace && values.batch, "Supply --workspace and --batch for offline review");
  console.log(JSON.stringify(await reviewSenate(values.workspace, values.batch), null, 2));
}
