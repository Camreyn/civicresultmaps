import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { comparisonBlocker, contestCounts, reconcileSnapshot } from "../src/lib/midterm-results.ts";
import { midtermEvent } from "../src/lib/midterm-releases.ts";

const sourceId = "va-2026-november-enr";
const sourceUrl = "https://enr.elections.virginia.gov/cdn/results/virginia/export-2026-November-General.json";
const authority = "Virginia Department of Elections";
const contestId = "cc142";
const contestName = "Member, United States Senate";
const expectedUnits = 133;
const methods = ["Early Voting", "Election Day", "Mailed Absentee", "Post-Election", "Provisional"];
const choiceIds = ["cs290", "cs291", "wi-cc142"];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const sum = values => values.reduce((total, n) => total + n, 0);

function checkFields(actual, expected, context) {
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(actual[key], value, context + ": invalid " + key);
  }
}

function votes(n) {
  assert(Number.isSafeInteger(n) && n >= 0, "Invalid or missing count");
  return n;
}

// Walk the export independently of the normalized row order. A missing zero,
// switched locality, stale source pointer or repeated choice is a hard failure.
export function checkSenate(raw, normalized) {
  checkFields(raw, { electionName: "2026 November General", electionDate: midtermEvent.date }, "Virginia export");
  assert.equal(raw.results.name.trim(), "Virginia");
  assert.equal(raw.localResults.length, expectedUnits, "Expected 133 Virginia localities");
  const selected = normalized.rows.filter(row => row.contestId === contestId || row.office === "us_senate");
  const byPointer = new Map(selected.map(row => [row.sourcePointer, row]));
  assert.equal(byPointer.size, selected.length, "Duplicate source pointer");

  const names = new Map();
  function readUnit(unit, level, pointer) {
    if (level === "locality") assert.match(unit.id, /^\d{3}$/, "Invalid Virginia locality ID");
    const matches = unit.ballotItems.filter(item => item.id === contestId || item.name.trim() === contestName);
    assert.equal(matches.length, 1, "Expected one Senate contest for " + unit.id);
    const [contest] = matches;
    checkFields(contest, { id: contestId, name: contestName, voteFor: 1, type: "State",
      contestType: "Candidate", rankedChoiceResults: null }, "Senate contest");
    assert.deepEqual(contest.ballotOptions.map(o => o.id).sort(), choiceIds, "Incomplete or changed Senate choices");
    const counts = contest.ballotOptions.map((option, i) => {
      const p = pointer + "/ballotItems/" + unit.ballotItems.indexOf(contest) + "/ballotOptions/" + i;
      const row = byPointer.get(p);
      assert(row, "Missing normalized choice at " + p);
      byPointer.delete(p);
      const label = option.name.trim();
      if (level === "state") names.set(option.id, label);
      assert.equal(label, names.get(option.id), "Choice name changed between units");
      const votingMethods = option.groupResults.map(group => ({
        method: group.groupName, votes: votes(group.voteCount),
      }));
      assert.deepEqual(votingMethods.map(m => m.method).sort(), methods, "Incomplete voting methods");
      assert.equal(sum(votingMethods.map(m => m.votes)), votes(option.voteCount), "Voting methods disagree");
      checkFields(row, {
        sourceId, state: "VA", electionYear: 2026, electionEventId: midtermEvent.id, electionDate: midtermEvent.date,
        level, reportingUnitId: unit.id, reportingUnitName: unit.name.trim(), contestId, contestName,
        office: "us_senate", contestType: "Candidate", contestScope: "State", voteFor: 1,
        candidateId: option.id, candidateName: label, votes: option.voteCount, votingMethods,
      }, p);
      return { choiceId: option.id, votes: option.voteCount };
    });
    return { id: unit.id, label: unit.name.trim(), counts, totalVotes: sum(counts.map(c => c.votes)) };
  }
  const state = readUnit(raw.results, "state", "/results");
  const units = raw.localResults.map((unit, i) => readUnit(unit, "locality", "/localResults/" + i));
  assert.equal(byPointer.size, 0, "Unmatched normalized Senate rows");
  const choices = state.counts.map(({ choiceId, votes }) => ({ id: choiceId, label: names.get(choiceId), votes }));
  const counts = contestCounts.parse({ expectedUnits, totalVotes: state.totalVotes, choices, units });
  reconcileSnapshot(counts);
  for (const choice of selected.filter(row => row.level === "state")) {
    const local = selected.filter(row => row.level === "locality" && row.candidateId === choice.candidateId);
    for (const { method, votes } of choice.votingMethods) {
      const total = sum(local.map(row => row.votingMethods.find(m => m.method === method).votes));
      assert.equal(total, votes, "Localities disagree with statewide " + method + " for " + choice.candidateId);
    }
  }
  return counts;
}

async function audit(root, id, operation) {
  assert.match(id, /^midterm-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/, "Expected a midterm audit ID");
  const file = path.join(root, ".etl", "mcp-runs", id, "manifest.json");
  const log = JSON.parse(await readFile(file, "utf8"));
  assert.equal(log.operation, operation);
  assert.equal(log.run.id, id);
  checkFields(log.input, { year: 2026, sourceId, state: "VA" }, operation);
  checkFields(log.result, { event: midtermEvent, state: "VA", sourceId, publicationEligible: false }, operation);
  return log;
}

async function verifiedJson(root, file, expected) {
  assert.match(expected, /^[0-9a-f]{64}$/);
  const bytes = await readFile(path.join(root, file));
  assert.equal(digest(bytes), expected, "Digest mismatch: " + file);
  return JSON.parse(bytes);
}

export async function readRevision(root, retrievalId, normalizationId) {
  const fetched = await audit(root, retrievalId, "retrieve");
  const converted = await audit(root, normalizationId, "normalize");
  const source = fetched.result;
  const { sourceSha256, sourceUpdatedAt, retrievedAt, definitionSha256 } = source;
  const { artifactSha256, parserSha256 } = converted.result;
  const dir = ".etl/midterms/2026/va/" + sourceId;
  const rawPath = dir + "/raw/" + sourceSha256 + "/source.json";
  const normalizedPath = dir + "/normalized/" + artifactSha256 + ".json";
  assert.equal(fetched.run.status, "passed");
  assert.equal(converted.input.sourceSha256, sourceSha256, "Wrong normalization input");
  checkFields(source, { status: "retrieved", authority, sourceUrl, parser: "virginia-enr-json-v1",
    artifactPath: rawPath }, "Virginia retrieval");
  checkFields(converted.result, { sourceSha256, artifactPath: normalizedPath }, "Virginia normalization");
  assert.match(definitionSha256, /^[a-f0-9]{64}$/);
  assert.match(source.certificationStatus, /\S/);
  assert.match(source.statusCheckedAt, /^\d{4}-\d{2}-\d{2}$/);
  const parser = await readFile(path.join(root, "tools/civicresultmaps-mcp/midterm-results.ts"));
  assert.equal(digest(parser), parserSha256, "Parser changed since normalization");
  const raw = await verifiedJson(root, rawPath, sourceSha256);
  const artifact = await verifiedJson(root, normalizedPath, artifactSha256);
  checkFields(artifact, {
    schemaVersion: "crm-midterm-normalized-v1", event: midtermEvent, state: "VA",
    sourceUpdatedAt, publicationEligible: false, reconciliation: converted.result.reconciliation,
  }, "Normalized artifact");
  checkFields(artifact.source, { state: "VA", event: midtermEvent, sourceId, sourceUrl, sourceSha256,
    artifactPath: rawPath, sourceUpdatedAt, definitionSha256, parserSha256, parser: source.parser,
    statusCheckedAt: source.statusCheckedAt, certificationStatus: source.certificationStatus }, "Source revision");
  assert.equal(raw.createdAt, sourceUpdatedAt);
  assert(Date.parse(sourceUpdatedAt) >= Date.parse(midtermEvent.date) &&
    Date.parse(sourceUpdatedAt) <= Date.parse(retrievedAt), "Invalid source chronology");

  // A failed whole-export audit is not a pass. Only the specifically reviewed
  // out-of-scope ranked-choice exclusion permits this narrow diagnostic.
  const { reconciliation, unsupportedContests } = artifact;
  assert.deepEqual(reconciliation.failedChecks, [], "Unresolved source reconciliation failures");
  assert.equal(reconciliation.unsupportedContestScopes, unsupportedContests.length);
  if (unsupportedContests.length) {
    assert.equal(unsupportedContests.length, 1);
    checkFields(unsupportedContests[0], {
      level: "locality", reportingUnitId: "013", contestId: "cc381",
      contestName: "Member County Board (Arlington County)",
    }, "Unexpected unsupported contest");
  }
  const status = unsupportedContests.length ? "needs_review" : "passed";
  assert.equal(reconciliation.status, status);
  assert.equal(converted.result.status, unsupportedContests.length ? "needs_review" : "normalized");
  assert.equal(converted.run.status, unsupportedContests.length ? "failed" : "passed");
  return {
    retrievalId, normalizationId, rawPath, normalizedPath, sourceSha256, artifactSha256, parserSha256,
    definitionSha256, sourceUpdatedAt, retrievedAt, adapterStatus: source.certificationStatus,
    statusCheckedAt: source.statusCheckedAt, exportStatus: status, unsupportedContests,
    counts: checkSenate(raw, artifact),
  };
}

export function compareRevisions(prior, current) {
  assert.notEqual(prior.sourceSha256, current.sourceSha256, "Select distinct source revisions");
  assert(Date.parse(prior.sourceUpdatedAt) < Date.parse(current.sourceUpdatedAt), "Select revisions oldest first");
  assert.equal(prior.parserSha256, current.parserSha256, "Parser changed");
  assert.equal(prior.definitionSha256, current.definitionSha256, "Source definition changed");
  const blocker = comparisonBlocker(current.counts, prior.counts);
  assert(!blocker, blocker);
  const changes = [];
  const before = new Map(prior.counts.units.map(unit => [unit.id, unit]));
  for (const unit of current.counts.units) {
    const previous = new Map(before.get(unit.id).counts.map(c => [c.choiceId, c.votes]));
    for (const { choiceId, votes } of unit.counts) {
      const from = previous.get(choiceId);
      if (votes !== from) changes.push({ unitId: unit.id, label: unit.label, choiceId, from, to: votes, delta: votes - from });
    }
  }
  const summarize = ({ counts, ...evidence }) => ({
    ...evidence, localities: counts.units.length, totalVotes: counts.totalVotes, choices: counts.choices,
  });
  return {
    event: midtermEvent.id, state: "VA", authority, sourceUrl, contestId, contestName,
    reportingGrain: "locality", publicationEligible: false, certificationVerified: false,
    reviewStatus: prior.exportStatus === "passed" && current.exportStatus === "passed" ? "reconciled" : "needs_review",
    prior: summarize(prior), current: summarize(current),
    voteDelta: current.counts.totalVotes - prior.counts.totalVotes, changes,
    caveats: [
      "Only the Senate contest was reviewed. These are two retained observations, not necessarily consecutive releases.",
      "Vote totals sum the reported choices, including write-ins. They are not ballots cast.",
      "Reconciliation within one export is not independent certification or publication approval.",
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ options: { workspace: { type: "string" } }, allowPositionals: true });
  assert.equal(positionals.length, 4, "Supply retrieval and normalization run IDs for each version, oldest pair first");
  const root = values.workspace ?? process.cwd();
  const prior = await readRevision(root, positionals[0], positionals[1]);
  const current = await readRevision(root, positionals[2], positionals[3]);
  const report = compareRevisions(prior, current);
  console.log(JSON.stringify(report, null, 2));
  if (report.reviewStatus === "needs_review") process.exitCode = 2;
}
