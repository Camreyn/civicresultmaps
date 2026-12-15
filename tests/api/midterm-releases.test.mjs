import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { verifyReleaseHistory } from "../../scripts/verify-2026-releases.mjs";
import {
  latestMidtermReleases, midtermEvent, readMidtermReleases,
} from "../../src/lib/midterm-releases.ts";

const example = "https://example.org/";
const at = day => `2026-11-${String(day).padStart(2, "0")}T12:00:00.000Z`;
const source = {
  sourceId: "test-export", authority: "Synthetic fixture", sourceUrl: example + "export",
  sourceSha256: "a".repeat(64), sourceUpdatedAt: null, retrievedAt: at(4), parser: "fixture-v1",
};
const initial = {
  id: "first", state: "VA", contestId: "test-1", contestTitle: "Fixture", reportingGrain: "state",
  publishedAt: at(5), supersedes: null, certificationStatus: "preliminary", correctionNote: null,
  certificationEvidenceUrl: null, statusSourceUrl: example + "status", statusCheckedAt: at(5),
  coverageNote: "Test metadata only.", sourceRevisions: [source], publicationEligible: true,
};
const second = { ...initial, id: "second", supersedes: "first", publishedAt: at(6),
  statusCheckedAt: at(6), certificationStatus: "unofficial",
  sourceRevisions: [{ ...source, retrievedAt: at(6), sourceSha256: "b".repeat(64) }] };
const third = { ...second, id: "third", supersedes: "second", publishedAt: at(7),
  statusCheckedAt: at(7), certificationStatus: "certified", certificationEvidenceUrl: example + "canvass" };
const catalog = (...releases) => ({ eventId: midtermEvent.id, releases });
const read = (...releases) => readMidtermReleases(catalog(...releases));

test("Vercel includes the public release catalog while excluding raw data", () => {
  const rules = readFileSync(".vercelignore", "utf8").split(/\r?\n/);
  const excluded = rules.lastIndexOf("data/**");
  assert.ok(excluded >= 0);
  assert.ok(rules.lastIndexOf("!data/2026-general-releases.json") > excluded);
});

test("one source URL can have multiple immutable revisions; corrections never inherit certification", () => {
  const fourth = { ...second, id: "fourth", supersedes: "third", publishedAt: at(8), statusCheckedAt: at(8),
    correctionNote: "The authority replaced the export; new certification has not been documented." };
  const history = read(initial, second, third, fourth);
  assert.deepEqual(history.map(row => row.resultStatus), ["preliminary", "unofficial", "certified", "corrected"]);
  assert.equal(history[3].certificationStatus, "unofficial");
  assert.equal(history[3].certificationEvidenceUrl, null);
  assert.equal(history[2].certificationEvidenceUrl, example + "canvass");
  assert.deepEqual(history.slice(0, 2).map(row => row.sourceRevisions[0]), [source, second.sourceRevisions[0]]);
  assert.deepEqual(latestMidtermReleases(history), [history[3]]);
  const corrected = read(initial, second, { ...third, correctionNote: "Corrected canvass" })[2];
  assert.equal(corrected.resultStatus, "corrected");
  assert.equal(corrected.certificationStatus, "certified");
});

test("latest is per state, contest and reporting grain, regardless of array sort", () => {
  assert.deepEqual(read(), []);
  const history = read(initial, { ...initial, id: "towns", reportingGrain: "locality" },
    { ...initial, id: "other", contestId: "test-2" }, { ...initial, id: "another", state: "WA" }, second);
  assert.deepEqual(latestMidtermReleases(history.toReversed()).map(row => row.id), ["second", "another", "other", "towns"]);
});

test("do not release drafts, private source fields, unspecified status or unsupported certification", () => {
  assert.throws(() => readMidtermReleases({ ...catalog(initial), eventId: "2024-11-05-general" }));
  for (const override of [
    { publicationEligible: false }, { certificationStatus: "official" }, { certificationStatus: "certified" },
    { certificationEvidenceUrl: example }, { sourceRevisions: [] }, { sourceRevisions: [source, source] },
    { correctionNote: "No previous release" }, { state: "XX" }, { statusCheckedAt: at(6) },
    { statusCheckedAt: "2026-11-04" }, { publishedAt: "2026-02-30T12:00:00.000Z" },
  ]) assert.throws(() => read({ ...initial, ...override }), JSON.stringify(override));
  for (const invalid of [
    { sourceUrl: "file:///local" }, { sourceUrl: example + "?private=yes" }, { sourceUrl: "https://user@example.org" },
    { sourceSha256: "abc" }, { retrievedAt: at(6) }, { sourceUpdatedAt: at(5) }, { artifactPath: "private" },
  ]) assert.throws(() => read({ ...initial, sourceRevisions: [{ ...source, ...invalid }] }));
});

test("reject forks, cross-scope corrections and out-of-order evidence", () => {
  for (const override of [
    { id: "first" }, { supersedes: null }, { supersedes: "missing" }, { state: "MD" },
    { contestId: "different" }, { reportingGrain: "locality" }, { publishedAt: at(5) },
    { statusCheckedAt: at(4) },
  ]) assert.throws(() => read(initial, { ...second, ...override }));
  assert.throws(() => read(initial, second, { ...third, supersedes: "first" }));
  assert.throws(() => read(initial, second, third, { ...second, id: "fourth", supersedes: "third",
    publishedAt: at(8), statusCheckedAt: at(8) }), /documented correction/);
});

test("a valid replacement cannot overwrite, remove or reorder an existing release", () => {
  const old = catalog(initial, second);
  assert.equal(verifyReleaseHistory(null, catalog()), 0);
  assert.equal(verifyReleaseHistory(old, catalog(initial, second, third)), 3);
  assert.throws(() => verifyReleaseHistory(old, catalog(initial)), /append-only/);
  const revision = { ...source, sourceSha256: "c".repeat(64) };
  assert.throws(() => verifyReleaseHistory(old, catalog({ ...initial, sourceRevisions: [revision] }, second)), /append-only/);
  const independent = { ...initial, id: "other", reportingGrain: "county" };
  assert.throws(() => verifyReleaseHistory(catalog(initial, independent), catalog(independent, initial)), /append-only/);
});
