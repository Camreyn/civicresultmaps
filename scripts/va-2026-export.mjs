import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { midtermEvent } from "../src/lib/midterm-releases.ts";

export const sourceId = "va-2026-november-enr";
export const sourceUrl = "https://enr.elections.virginia.gov/cdn/results/virginia/export-2026-November-General.json";
export const authority = "Virginia Department of Elections";
export const methods = ["Early Voting", "Election Day", "Mailed Absentee", "Post-Election", "Provisional"];
export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
export const sum = values => values.reduce((total, n) => total + n, 0);

export function checkFields(actual, expected, context) {
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(actual[key], value, context + ": invalid " + key);
  }
}

export function votes(n) {
  assert(Number.isSafeInteger(n) && n >= 0, "Invalid or missing count");
  return n;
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

export async function readVirginiaExport(root, retrievalId, normalizationId) {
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
    raw, artifact,
  };
}
