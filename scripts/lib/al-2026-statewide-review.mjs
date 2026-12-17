import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { midtermEvent } from "../../src/lib/midterm-releases.ts";
import { contestCounts, reconcileSnapshot } from "../../src/lib/midterm-results.ts";
import {
  canvassUrl, checkStaging, countyRoster, digest, isUnprinted, parseSigned,
  parseUnofficial, pins, readStatewideTable, retained, verifyPrintedTotals, workbookRows, workbookUrl,
} from "./al-2026-statewide-sources.mjs";

const sum = counts => counts.reduce((n, c) => n + c.votes, 0);
const summarize = (choices, totals) => {
  const rows = choices.map(({ id, label }) => ({ id, label, votes: totals.get(id) }));
  return { totalVotes: sum(rows), choices: rows };
};

export async function loadWorkbook(batch) {
  const manifest = JSON.parse(await retained(batch, "manifest.json"));
  const entries = manifest.artifacts.filter(a => a.state === "AL");
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert(entry.file === "al-sos-election-export.xlsx" && entry.sourceUrl === workbookUrl &&
    entry.sha256 === pins[entry.file] && entry.electionDate === midtermEvent.date &&
    entry.authority === "Alabama Secretary of State", "Wrong general-election source");
  return { entry, rows: workbookRows(await retained(batch, entry.file)) };
}

export function compareCountyChoices(contest, earlier, signed, roster, controls) {
  const { choices } = contest;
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
        canvassPage: current.page,
        ...(current.pointer ? { transcriptionPointer: current.pointer } : { transcriptionLine: current.transcriptionLine }),
      };
      if (after === null) {
        assert(isUnprinted(contest, label, id, choiceId), "Unexpected unprinted choice");
        unprinted.push({ ...entry, delta: null });
      } else if (before !== after) {
        changes.push({ ...entry, delta: after - before });
      }
      return { choiceId, votes: before };
    });
    return { id, label, counts, totalVotes: sum(counts) };
  });
  assert.equal(unprinted.length, contest.unprinted?.length ?? 0, "Unexpected unprinted choice count");
  const prior = summarize(choices, totals);
  reconcileSnapshot(contestCounts.parse({ ...prior, expectedUnits: roster.size, units }));
  const current = summarize(choices, controls);
  // Never manufacture a complete snapshot when the signed grid has a blank.
  if (!unprinted.length) {
    const currentUnits = Array.from(roster, ([label, id]) => {
      const counts = choices.map(c => ({ choiceId: c.id, votes: signed.get(id).get(c.id).votes }));
      return { id, label, counts, totalVotes: sum(counts) };
    });
    reconcileSnapshot(contestCounts.parse({ ...current, expectedUnits: roster.size, units: currentUnits }));
    assert.equal(changes.reduce((n, c) => n + c.delta, 0), current.totalVotes - prior.totalVotes);
  }
  return {
    prior, current, voteDelta: current.totalVotes - prior.totalVotes,
    counties: roster.size, comparableCells: roster.size * choices.length - unprinted.length,
    changedCounties: new Set(changes.map(c => c.unitId)).size, changes, unprinted,
  };
}

export { compareCountyChoices as compareStatewide };

async function readFourOfficeCanvass(contest, dir, roster) {
  const { choices } = contest;
  const signed = parseSigned(contest, (await retained(dir, "visual-expanded.tsv")).toString("utf8"), roster);
  const cells = [...signed.values()].map(row => choices.map(c => row.get(c.id).votes ?? "-").join(" "));
  assert.equal(digest(cells.join(";")), contest.gridSha256,
    "Independent " + contest.label + " transcription mismatch");
  const staged = JSON.parse(await retained(dir, "normalized-four-v1.json"));
  const controls = checkStaging(contest, staged, signed, roster);
  return {
    signed, controls, authority: staged.authority,
    evidence: { transcriptionSha256: pins["visual-expanded.tsv"], artifactSha256: pins["normalized-four-v1.json"] },
  };
}

// Later offices use separate, individually reviewed transcriptions.
async function readSingleOfficeCanvass(contest, transcription, roster) {
  assert(transcription, "Supply --transcription for " + contest.label);
  const bytes = await readFile(transcription);
  const transcriptionSha256 = digest(bytes);
  assert.equal(transcriptionSha256, contest.transcriptionSha256, "Unreviewed " + contest.label + " transcription");
  const scan = JSON.parse(bytes);
  return {
    ...readStatewideTable(contest, scan, roster), authority: scan.authority,
    evidence: { transcriptionSha256 },
  };
}

export async function reviewStatewide(contest, workspace, batch, transcription) {
  const { firstPage } = contest;
  const dir = path.join(workspace, ".etl", "al-2026-signed");
  const roster = await countyRoster();
  const { entry, rows } = await loadWorkbook(batch);
  const earlier = parseUnofficial(contest, rows, roster);

  // Physical pp. 5–6 (Governor and Lieutenant Governor), 7–8 (Senate and Attorney General),
  // 11–12 (Secretary of State and State Treasurer), 13–14 (State Auditor and Commissioner
  // of Agriculture and Industries) and signature p. 211 were reviewed manually.
  // A new edition needs a fresh review.
  await retained(dir, "canvass.pdf");
  const { signed, controls, authority, evidence } = contest.transcriptionSha256
    ? await readSingleOfficeCanvass(contest, transcription, roster)
    : await readFourOfficeCanvass(contest, dir, roster);
  verifyPrintedTotals(contest, controls);
  const comparison = compareCountyChoices(contest, earlier, signed, roster, controls);
  return {
    event: midtermEvent.id, state: "AL", contestId: contest.id, contestName: contest.name,
    reportingGrain: "county", publicationEligible: false,
    reviewStatus: comparison.unprinted.length > 1 ? "reconciled_with_unprinted_cells" :
      comparison.unprinted.length === 1 ? "reconciled_with_unprinted_cell" : "reconciled",
    parser: contest.parser,
    parserSha256: digest(await readFile(new URL("./al-2026-statewide-sources.mjs", import.meta.url))),
    comparisonSha256: digest(await readFile(new URL(import.meta.url))),
    ...comparison,
    prior: {
      ...comparison.prior, status: "unofficial", authority: entry.authority, sourceUrl: workbookUrl,
      sourceSha256: entry.sha256, manifestSha256: pins["manifest.json"], statusEvidence: entry.officialNavigation,
      observation: entry.downloadedAtCentral, timeBasis: entry.downloadTimeBasis, sheet: "AllResults",
      totalsBasis: "Sum of all 67 workbook county submissions by choice.",
    },
    current: {
      ...comparison.current, status: "certified", authority, certifiedOn: "2026-11-23",
      sourceUrl: canvassUrl, sourceSha256: pins["canvass.pdf"], tablePages: [firstPage, firstPage + 1], signaturePage: 211,
      totalsBasis: "Sum of the three statewide choice controls printed in the Total row on physical page " + firstPage + ".",
      ...evidence,
    },
    caveats: [
      "Two retained observations, not necessarily consecutive releases or corrections. Choice totals are not ballots.",
      ...comparison.unprinted.map(({ label }) =>
        label + "'s " + contest.label.replace(/^U\.S\. /, "") +
        " write-in is unprinted, not a reported zero. No comparison for that cell."),
      "File times are not publication or audited retrieval timestamps. No public snapshot is produced.",
    ],
  };
}

export async function runReview(review, { withTranscription = false } = {}) {
  const options = { workspace: { type: "string" }, batch: { type: "string" } };
  if (withTranscription) options.transcription = { type: "string" };
  const { values } = parseArgs({ options });
  assert(values.workspace && values.batch, "Supply --workspace and --batch for offline review");
  console.log(JSON.stringify(await review(values.workspace, values.batch, values.transcription), null, 2));
}
