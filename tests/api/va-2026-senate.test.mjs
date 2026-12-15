import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { checkSenate, compareRevisions, readRevision } from "../../scripts/review-va-2026-senate.mjs";
import { midtermEvent } from "../../src/lib/midterm-releases.ts";

// No Virginia results or MCP runtime required. Synthetic counts include
// explicit zeros, leading-zero IDs and choices reordered between units.
const sourceId = "va-2026-november-enr";
const contestName = "Member, United States Senate";
const at = "2026-11-12T10:01:02.345678Z";
const sha = value => createHash("sha256").update(value).digest("hex");

function fixture() {
  const rows = [];
  function unit(id, name, scale, index) {
    const local = index !== undefined;
    const prefix = local ? "/localResults/" + index : "/results";
    const ids = ["cs290", "cs291", "wi-cc142"];
    if (local) ids.reverse();
    const ballotOptions = ids.map((candidateId, i) => {
      const votes = candidateId === "wi-cc142" ? 0 : scale;
      const votingMethods = ["Early Voting", "Election Day", "Mailed Absentee", "Provisional", "Post-Election"]
        .map((method, j) => ({ method, votes: j ? 0 : votes }));
      rows.push({
        state: "VA", sourceId, electionYear: 2026, electionEventId: midtermEvent.id, electionDate: midtermEvent.date,
        level: local ? "locality" : "state", reportingUnitId: id, reportingUnitName: name,
        contestId: "cc142", contestName, contestType: "Candidate", contestScope: "State", voteFor: 1,
        office: "us_senate", candidateId, candidateName: candidateId, votes, votingMethods,
        sourcePointer: prefix + "/ballotItems/0/ballotOptions/" + i,
      });
      return { id: candidateId, name: candidateId, voteCount: votes,
        groupResults: votingMethods.map(v => ({ groupName: v.method, voteCount: v.votes })) };
    });
    return { id, name, ballotItems: [{
      id: "cc142", name: contestName, type: "State", voteFor: 1, contestType: "Candidate",
      rankedChoiceResults: null, ballotOptions,
    }] };
  }
  const raw = {
    electionName: "2026 November General", electionDate: midtermEvent.date, createdAt: at,
    results: unit("state", "Virginia", 133),
    localResults: Array.from({ length: 133 }, (_, i) => unit(String(i + 1).padStart(3, "0"), "Unit " + i, 1, i)),
  };
  return { raw, artifact: { rows: rows.reverse() } };
}

test("Senate review reconciles each source choice without adding statewide rows to units", () => {
  const { raw, artifact } = fixture();
  const counts = checkSenate(raw, artifact);
  assert.equal(counts.totalVotes, 266);
  assert.equal(counts.units.length, 133);
  assert.equal(counts.units[0].id, "001");
  assert.equal(counts.choices.find(c => c.id === "wi-cc142").votes, 0);
});

test("reject missing zeros, other events or contests, incomplete coverage and stale provenance", () => {
  for (const [change, expected] of [
    [f => f.raw.electionDate = "2024-11-05", /electionDate/],
    [f => f.raw.localResults.pop(), /133/],
    [f => f.raw.results.ballotItems[0].voteFor = 2, /voteFor/],
    [f => f.raw.localResults[0].ballotItems[0].rankedChoiceResults = [], /rankedChoiceResults/],
    [f => f.raw.localResults[0].ballotItems[0].ballotOptions.shift(), /choices/],
    [f => f.artifact.rows.pop(), /Missing normalized/],
    [f => f.artifact.rows[0].sourcePointer = f.artifact.rows[1].sourcePointer, /Duplicate source pointer/],
    [f => f.artifact.rows[0].reportingUnitId = "002", /reportingUnitId/],
    [f => f.artifact.rows[0].votes = 98, /votes/],
    [f => f.raw.results.ballotItems[0].ballotOptions[0].groupResults[0].voteCount++, /methods disagree/],
  ]) {
    const f = fixture();
    change(f);
    assert.throws(() => checkSenate(f.raw, f.artifact), expected);
  }
});

test("reject a statewide method shift even when totals and normalized rows agree", () => {
  const { raw, artifact } = fixture();
  const groups = raw.results.ballotItems[0].ballotOptions[0].groupResults;
  const row = artifact.rows.find(r => r.level === "state" && r.candidateId === "cs290");
  groups[0].voteCount--;
  groups[1].voteCount++;
  row.votingMethods[0].votes--;
  row.votingMethods[1].votes++;
  assert.throws(() => checkSenate(raw, artifact), /Localities disagree with statewide Early Voting/);
});

test("compare by ID across reorderings and surface offsetting changes even with no net change", () => {
  const { raw, artifact } = fixture();
  const prior = { counts: checkSenate(raw, artifact), sourceSha256: "a", sourceUpdatedAt: at, exportStatus: "passed" };
  const current = { ...structuredClone(prior), sourceSha256: "b", sourceUpdatedAt: "2026-11-15T12:00:00Z" };
  current.counts.units.reverse();
  current.counts.choices.reverse();
  const report = compareRevisions(prior, current);
  assert.deepEqual(report.changes, []);
  assert.equal(report.publicationEligible, false);
  assert.equal(report.certificationVerified, false);
  assert.equal(report.reviewStatus, "reconciled");
  assert.equal(compareRevisions({ ...prior, exportStatus: "needs_review" }, current).reviewStatus, "needs_review");
  assert.equal(compareRevisions(prior, { ...current, exportStatus: "needs_review" }).reviewStatus, "needs_review");
  for (const [index, delta] of [[0, 1], [1, -1]]) {
    const unit = current.counts.units[index];
    unit.counts[1].votes += delta;
    unit.totalVotes += delta;
  }
  const updated = compareRevisions(prior, current);
  assert.equal(updated.voteDelta, 0);
  assert.deepEqual(updated.changes.map(c => c.delta), [1, -1]);
  assert.throws(() => compareRevisions(prior, prior), /distinct/);
  assert.throws(() => compareRevisions(current, prior), /oldest first/);
  current.counts.units[0].id = "999";
  assert.throws(() => compareRevisions(prior, current), /coverage changed/);
});

// Exercise the actual audit + file reader without writing to the project.
test("pair the exact retained bytes with both audit IDs and never lift the full-export hold", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "crm-va-senate-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  async function put(file, body) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), body);
  }
  const { raw, artifact } = fixture();
  const sourceSha256 = sha(JSON.stringify(raw));
  const parserSha256 = sha("fixture");
  const dir = ".etl/midterms/2026/va/" + sourceId;
  const rawPath = dir + "/raw/" + sourceSha256 + "/source.json";
  const base = { sourceId, state: "VA", event: midtermEvent, sourceSha256, publicationEligible: false };
  const source = {
    ...base, sourceUpdatedAt: at, parser: "virginia-enr-json-v1", definitionSha256: "d".repeat(64),
    artifactPath: rawPath, certificationStatus: "unofficial", statusCheckedAt: "2026-11-12",
    authority: "Virginia Department of Elections",
    sourceUrl: "https://enr.elections.virginia.gov/cdn/results/virginia/export-2026-November-General.json",
  };
  const reconciliation = { failedChecks: [], status: "needs_review", unsupportedContestScopes: 1 };
  const normalized = JSON.stringify({
    ...artifact, ...base, sourceUpdatedAt: at, source: { ...source, parserSha256 },
    schemaVersion: "crm-midterm-normalized-v1", reconciliation,
    unsupportedContests: [{ level: "locality", reportingUnitId: "013", contestId: "cc381",
      contestName: "Member County Board (Arlington County)" }],
  });
  const artifactSha256 = sha(normalized);
  const artifactPath = dir + "/normalized/" + artifactSha256 + ".json";
  const retrieve = "midterm-00000000-0000-0000-0000-000000000001";
  const normalize = "midterm-00000000-0000-0000-0000-000000000002";
  const input = { state: "VA", year: 2026, sourceId };
  const auditPath = id => ".etl/mcp-runs/" + id + "/manifest.json";
  await put("tools/civicresultmaps-mcp/midterm-results.ts", "fixture");
  await put(rawPath, JSON.stringify(raw));
  await put(artifactPath, normalized);
  await put(auditPath(retrieve), JSON.stringify({
    operation: "retrieve", run: { id: retrieve, status: "passed" }, input,
    result: { ...source, status: "retrieved", retrievedAt: "2026-11-14T12:00:00Z" },
  }));
  await put(auditPath(normalize), JSON.stringify({
    operation: "normalize", run: { id: normalize, status: "failed" }, input: { ...input, sourceSha256 },
    result: { ...base, parserSha256, artifactPath, artifactSha256, reconciliation, status: "needs_review" },
  }));
  const load = () => readRevision(root, retrieve, normalize);
  assert.equal((await load()).exportStatus, "needs_review");
  await assert.rejects(readRevision(root, normalize, retrieve));
  await put(artifactPath, normalized + " ");
  await assert.rejects(load(), /Digest mismatch/);
  await put(artifactPath, normalized);
  await put(rawPath, "{}");
  await assert.rejects(load(), /Digest mismatch/);
});
