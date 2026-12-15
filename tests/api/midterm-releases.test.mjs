import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { verifyReleaseHistory } from "../../scripts/verify-2026-releases.mjs";
import { priorResults } from "../../src/lib/midterm-results.ts";
import { fixtureCatalog, fixtureReports } from "../fixtures/midterm-results.ts";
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

test("pilot counts require separate approval, the exact release and a retained source revision", () => {
  const [first, correction] = fixtureReports();
  assert.equal(first.results.totalVotes, 100);
  assert.equal(correction.results.totalVotes, 103);
  assert.equal(correction.resultStatus, "corrected");
  assert.equal(correction.certificationStatus, "unofficial");
  assert.equal(correction.certificationEvidenceUrl, null);
  assert.deepEqual(priorResults(correction, first).previous, first.results);
  assert.equal(priorResults(first).previous, undefined);

  for (const override of [
    { publicationApproved: false }, { publicationApproved: undefined }, { releaseId: first.id },
    { approvalEvidenceUrl: undefined }, { approvalEvidenceUrl: "file:///private" },
    { approvedAt: first.statusCheckedAt }, { approvedAt: at(20) },
    { sourceId: "another" }, { sourceSha256: first.results.sourceSha256 }, { localPath: "private" },
  ]) {
    const input = fixtureCatalog();
    Object.assign(input.releases[1].results, override);
    assert.throws(() => readMidtermReleases(input));
  }
  const original = fixtureCatalog();
  const rewritten = fixtureCatalog();
  rewritten.releases[0].results.units[0].label = "Edited unit";
  assert.throws(() => verifyReleaseHistory(original, rewritten), /append-only/);
  const extra = fixtureCatalog();
  extra.releases.push({ ...extra.releases[0], state: "MD", id: "extra",
    results: { ...extra.releases[0].results, releaseId: "extra" } });
  assert.throws(() => readMidtermReleases(extra), /one result scope/);
});

test("reconcile every reporting unit, choice and independent contest total; missing is not zero", () => {
  const mutations = [
    r => r.units.pop(), r => r.units.length = 0, r => r.expectedUnits = 1, r => r.totalVotes++,
    r => r.units[0].id = r.units[1].id, r => r.units[0].totalVotes++, r => r.choices[0].votes--,
    r => r.choices[0].id = r.choices[1].id, r => r.units[0].counts[0].choiceId = "unknown",
    r => r.units[0].counts[0].choiceId = "b", r => r.units[0].counts[0].votes = null,
    r => r.units[0].counts[0].votes = -1, r => r.totalVotes = 1.2,
    r => r.totalVotes = Number.MAX_SAFE_INTEGER + 1,
  ];
  for (const mutate of mutations) {
    const input = fixtureCatalog();
    mutate(input.releases[0].results);
    assert.throws(() => readMidtermReleases(input), String(mutate));
  }
  const input = fixtureCatalog();
  const r = input.releases[0].results;
  r.units[0].counts[1].votes = 0;
  r.units[0].totalVotes = 40;
  r.choices[1].votes = 10;
  r.totalVotes = 80;
  assert.equal(readMidtermReleases(input)[0].results.totalVotes, 80);
  r.units[0].counts.pop();
  assert.throws(() => readMidtermReleases(input), /Missing choice/);
});

test("changes require the immediate predecessor and matching scope, units, coverage and choices", () => {
  const [first, correction] = fixtureReports();
  for (const override of [
    { id: "older" }, { state: "VA" }, { contestId: "different" }, { reportingGrain: "state" }, { results: undefined },
  ]) assert.equal(priorResults(correction, { ...first, ...override }).previous, undefined);
  for (const mutate of [
    r => r.expectedUnits++, r => r.units[0].id = "east", r => r.units[0].label = "Another unit",
    r => r.choices[0].label = "Different option",
  ]) {
    const input = fixtureCatalog();
    mutate(input.releases[1].results);
    const [previous, latest] = readMidtermReleases(input);
    assert.match(priorResults(latest, previous).reason, /not comparable/);
  }
});
