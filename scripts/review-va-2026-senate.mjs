import { strict as assert } from "node:assert";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { comparisonBlocker, contestCounts, reconcileSnapshot } from "../src/lib/midterm-results.ts";
import { midtermEvent } from "../src/lib/midterm-releases.ts";

import { checkFields, methods, readVirginiaExport, sourceId, sourceUrl, authority, sum, votes } from "./va-2026-export.mjs";

const contestId = "cc142";
const contestName = "Member, United States Senate";
const expectedUnits = 133;
const choiceIds = ["cs290", "cs291", "wi-cc142"];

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

export async function readRevision(root, retrievalId, normalizationId) {
  const { raw, artifact, ...evidence } = await readVirginiaExport(root, retrievalId, normalizationId);
  return { ...evidence, counts: checkSenate(raw, artifact) };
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
