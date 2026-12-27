import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { floridaSnapshotCounties, validateFloridaMidtermSnapshot as validateSnapshot, snapshotVoteLabel, snapshotScopeBinding } from "../../src/lib/florida-midterm-snapshot.ts";
import { loadPinnedFloridaMidtermRelease, loadFloridaMidtermRelease } from "../../src/lib/florida-midterm-release.ts";
import { projectFloridaMidtermSnapshot } from "../../scripts/project-fl-midterm-snapshot.mjs";
import { verifySnapshotBytes } from "../../scripts/verify-fl-midterm-snapshot.mjs";

// Synthetic, nonpolitical fixture: never a source result or deployable dataset.
function fixture() {
  return { schemaVersion: 1, product: "florida_midterm_report_snapshot", electionDate: "2026-11-03", state: "FL",
    releaseId: "fl-midterms-2026-test", publishedAtCentral: "2026-12-03T17:00:00-06:00",
    caveats: ["Synthetic fixture only, not election data."],
    counties: Object.entries(floridaSnapshotCounties).map(([geoid, expected]) => ({
      geoid, name: expected.name, scopeId: "synthetic-test-only", authority: "Synthetic authority",
      sourceUrl: "https://enr.electionsfl.org/SYNTHETIC/NOT-A-SOURCE/Summary/",
      sourceEdition: "Synthetic fixture edition", certification: "unofficial", caveats: ["Not real results."],
      contests: Array.from({ length: expected.contests }, (_, i) => {
        const printedChoices = expected.choices;
        const choiceCount = i === 0 ? printedChoices - expected.contests + 1 : 1;
        return { publisherId: null, title: `Synthetic group ${i}`, kind: i === 0 ? "measure" : i === 1 ? "retention" : "office",
          reportingArea: "Synthetic pooled reporting portion", publishedTotal: choiceCount, publishedTotalBasis: "all-printed",
          choices: Array.from({ length: choiceCount }, (_, j) => {
            return { name: `Synthetic choice ${j}`, party: null, votes: 1, valueStatus: "reported",
              coverageRole: "operative", coverageNote: null };
          }) };
      }),
    })),
  };
}
function scopes(v = fixture()) { return Object.fromEntries(v.counties.map((c) => [c.geoid, snapshotScopeBinding(c)])); }
function validateFloridaMidtermSnapshot(v, admitted = scopes()) { return validateSnapshot(v, admitted); }
test("exact seven scopes and operative row totals", () => {
  const value = validateFloridaMidtermSnapshot(fixture());
  assert.equal(value.counties.length, 7);
  assert.equal(value.counties.reduce((n, c) => n + c.contests.length, 0), 188);
  assert.equal(value.counties.reduce((n, c) => n + c.contests.reduce((m, r) => m + r.choices.length, 0), 0), 468);
});
for (const [name, change] of [
  ["wrong election", (v) => { v.electionDate = "2024-11-05"; }],
  ["unapproved county", (v) => { v.counties[0].geoid = "12031"; }],
  ["wrong county name", (v) => { v.counties[0].name = "Duval"; }],
  ["duplicate county", (v) => { v.counties[1] = structuredClone(v.counties[0]); }],
  ["partial release", (v) => { v.counties.pop(); }],
  ["missing group", (v) => { v.counties[0].contests.pop(); }],
  ["missing operative choice", (v) => { v.counties[0].contests[0].choices.pop(); }],
  ["invented canonical office field", (v) => { v.counties[0].contests[0].office = "senate"; }],
  ["raw body", (v) => { v.counties[0].raw = "not for publication"; }],
  ["method detail", (v) => { v.counties[0].contests[0].choices[0].mailVotes = 1; }],
  ["private path", (v) => { v.counties[0].caveats = ["C:/Users/private/file"]; }],
  ["private relative path", (v) => { v.counties[0].sourceEdition = ".etl/private.json"; }],
  ["unsafe source URL", (v) => { v.counties[0].sourceUrl = "javascript:alert(1)"; }],
  ["unreviewed source host", (v) => { v.counties[0].sourceUrl = "https://example.com/report"; }],
  ["credential in source URL", (v) => { v.counties[0].sourceUrl = "https://user:secret@enr.electionsfl.org/"; }],
  ["tokenized source URL", (v) => { v.counties[0].sourceUrl += "?token=private"; }],
  ["unadmitted same-host source edition", (v) => { v.counties[0].sourceUrl += "another-file"; }],
  ["wrong retained scope", (v) => { v.counties[0].scopeId = "unreviewed-scope"; }],
  ["wrong source edition", (v) => { v.counties[0].sourceEdition = "a different edition"; }],
  ["wrong source authority", (v) => { v.counties[0].authority = "Different authority"; }],
  ["wrong reporting area", (v) => { v.counties[0].contests[0].reportingArea = "Different county portion"; }],
  ["false certification claim", (v) => { v.counties[0].certification = "certified"; }],
  ["missing caveat", (v) => { v.counties[0].caveats = []; }],
  ["missing authority", (v) => { v.counties[0].authority = ""; }],
  ["guessed contest kind", (v) => { v.counties[0].contests[0].kind = "senate"; }],
  ["duplicate contest title", (v) => { v.counties[0].contests[1].title = v.counties[0].contests[0].title; }],
  ["duplicate choice", (v) => { v.counties[0].contests[0].choices[1] = structuredClone(v.counties[0].contests[0].choices[0]); }],
  ["printed total mismatch", (v) => { v.counties[0].contests[0].publishedTotal++; }],
  ["unknown converted to zero", (v) => { v.counties[0].contests[0].choices[0].valueStatus = "unknown"; v.counties[0].contests[0].choices[0].votes = 0; }],
  ["missing value status", (v) => { delete v.counties[0].contests[0].choices[0].valueStatus; }],
  ["negative votes", (v) => { v.counties[0].contests[0].choices[0].votes = -1; }],
  ["numeric string coerced", (v) => { v.counties[0].contests[0].choices[0].votes = "1"; }],
  ["missing values coerced", (v) => { delete v.counties[0].contests[0].choices[0].votes; }],
]) test(`rejects ${name}`, () => { const v = fixture(); change(v); assert.throws(() => validateFloridaMidtermSnapshot(v)); });

test("NR, unknown and suppressed stay null and distinct", () => {
  for (const status of ["not-reported", "unknown", "suppressed"]) {
    const v = fixture(), choice = v.counties[0].contests[0].choices[0];
    choice.votes = null; choice.valueStatus = status;
    assert.equal(validateFloridaMidtermSnapshot(v).counties[0].contests[0].choices[0].votes, null);
    assert.notEqual(snapshotVoteLabel(choice), "0");
  }
  assert.equal(snapshotVoteLabel({ name: "Synthetic zero", party: null, votes: 0, valueStatus: "reported", coverageRole: "operative", coverageNote: null }), "0");
});
test("byte verifier requires the actual derivative hash", () => {
  const bytes = Buffer.from(JSON.stringify(fixture()));
  const sha = createHash("sha256").update(bytes).digest("hex");
  assert.equal(verifySnapshotBytes(bytes, sha, scopes()).counties, 7);
  assert.throws(() => verifySnapshotBytes(bytes, "0".repeat(64), scopes()));
});
test("pure projector copies allowlisted pooled fields, never private/method data", () => {
  const v = fixture();
  const inputs = v.counties.map((county) => ({ metadata: county,
    pooled: { geoid: county.geoid, name: county.name, privatePath: "PRIVATE",
      contests: county.contests.map((c) => ({ sourceTitle: c.title, publisherId: c.publisherId,
        reportingGrain: c.reportingArea, reportedTotal: c.publishedTotal, reportedTotalBasis: c.publishedTotalBasis,
        choices: c.choices.map((choice) => ({ ...choice, method: "PRIVATE", sourcePointer: "PRIVATE" })) })) },
    contestKinds: Object.fromEntries(county.contests.map((c) => [c.title, c.kind])),
  }));
  const projected = projectFloridaMidtermSnapshot({ ...v, inputs }, scopes());
  assert.deepEqual(projected, v);
  assert.equal(JSON.stringify(projected).includes("PRIVATE"), false);
  delete inputs[0].contestKinds[inputs[0].pooled.contests[0].sourceTitle];
  assert.throws(() => projectFloridaMidtermSnapshot({ ...v, inputs }, scopes()));
});
test("separate admitted identity bindings are mandatory", () => {
  assert.throws(() => validateSnapshot(fixture()));
  assert.throws(() => validateSnapshot(fixture(), {}));
});
test("Marion has 60 result rows; a ballot-reference-only entry cannot become a result", () => {
  const v = fixture(), county = v.counties.find((c) => c.geoid === "12083");
  const all = county.contests.flatMap((c) => c.choices);
  assert.equal(all.length, 60);
  assert.equal(all.filter((c) => c.coverageRole === "operative").length, 60);
  validateFloridaMidtermSnapshot(v);
  county.contests[0].choices.push({ name: "Synthetic reference-only choice", party: null, votes: 0,
    valueStatus: "reported", coverageRole: "printed-noncounting", coverageNote: "Synthetic only" });
  assert.throws(() => validateSnapshot(v, scopes(v)));
});
test("the pinned reviewed release loads seven actual county report scopes", async () => {
  const release = await loadFloridaMidtermRelease();
  assert.ok(release);
  assert.equal(release.counties.length, 7);
  assert.equal(release.counties.reduce((n, c) => n + c.contests.length, 0), 188);
  assert.equal(release.counties.flatMap((c) => c.contests).flatMap((c) => c.choices).length, 468);
});
test("explicit null release performs no file read", async () => {
  let read = false;
  assert.equal(await loadPinnedFloridaMidtermRelease(null, async () => { read = true; throw Error("unexpected"); }), null);
  assert.equal(read, false);
});
test("loader rejects path escape before reading", async () => {
  let read = false;
  await assert.rejects(loadPinnedFloridaMidtermRelease({ file: "../private.json", sha256: "0".repeat(64), scopes: scopes() }, async () => { read = true; return Buffer.from(""); }));
  assert.equal(read, false);
});
test("loader rejects missing, oversized, mismatched and invalid public artifacts", async () => {
  const pin = { file: "fl-midterms-2026-test.json", sha256: "0".repeat(64), scopes: scopes() };
  await assert.rejects(loadPinnedFloridaMidtermRelease(pin, async () => { throw Error("ENOENT"); }));
  await assert.rejects(loadPinnedFloridaMidtermRelease(pin, async () => Buffer.alloc(2 * 1024 * 1024 + 1)));
  await assert.rejects(loadPinnedFloridaMidtermRelease(pin, async () => Buffer.from("{}")));
  const bad = Buffer.from("{}");
  await assert.rejects(loadPinnedFloridaMidtermRelease({ ...pin, sha256: createHash("sha256").update(bad).digest("hex") }, async () => bad));
});
test("loader reads only pinned, scope-bound public bytes", async () => {
  const bytes = Buffer.from(JSON.stringify(fixture()));
  const pin = { file: "fl-midterms-2026-test.json", sha256: createHash("sha256").update(bytes).digest("hex"), scopes: scopes() };
  const value = await loadPinnedFloridaMidtermRelease(pin, async (file) => { assert.equal(file, pin.file); return bytes; });
  assert.deepEqual(value, fixture());
});
test("independently serialized binding object key order does not change identity", () => {
  function reordered(v) {
    if (Array.isArray(v)) return v.map(reordered);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reordered(x)]));
    return v;
  }
  validateSnapshot(fixture(), reordered(scopes()));
});
test("printed totals have explicit all-printed, operative-only, unresolved or not-reported semantics", () => {
  const v = fixture(), group = v.counties.find((c) => c.geoid === "12083").contests[0];
  group.publishedTotalBasis = "operative-only";
  validateSnapshot(v, scopes(v));
  group.publishedTotalBasis = "unresolved"; group.publishedTotal = 123;
  validateSnapshot(v, scopes(v));
  group.publishedTotalBasis = "not-reported"; group.publishedTotal = null;
  validateSnapshot(v, scopes(v));
  group.publishedTotalBasis = "operative-only";
  assert.throws(() => validateSnapshot(v, scopes(v)));
});
