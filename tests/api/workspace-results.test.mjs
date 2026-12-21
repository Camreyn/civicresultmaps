import assert from "node:assert/strict";
import test from "node:test";
import { getCoverage } from "../../src/lib/seed-data.ts";
import { calculateVotes, summarizeDisplay } from "../../src/lib/election-calculations.ts";
import { findCanonicalCountyByFips } from "../../src/lib/county-search.ts";
import { buildCountyProfile } from "../../src/lib/county-profile-core.ts";
import { buildCountyVoteRaces } from "../../src/lib/county-vote-races.ts";
import { historicalCountyRowsToResults, resolvePresidentialBuckets, selectPresidentialDisplay } from "../../src/lib/state-year-results.ts";
import { makeNationalCountySnapshot } from "../../src/lib/national-county-comparison.ts";

const county = findCanonicalCountyByFips("55025");
const base = { state: county.state, jurisdictionTag: county.jurisdictionTag, jurisdictionName: county.displayName,
  jurisdictionCode: county.fips, level: "county" };
const president = { ...base, year: 2024, office: "President", sourceId: "fixture", totalVotes: 30,
  votes: { Harris: 20, Trump: 10 }, winner: "Harris" };
const senate = { ...president, office: "Senate", sourceId: "other-contest", votes: { A: 7, B: 8 }, totalVotes: 15 };
const history = { ...base, electionYear: 2020, sourceLevel: "county", metrics: {}, sourceId: "baseline",
  sourceDocumentId: "database", demVotes: 30, repVotes: 25, otherVotes: 45, totalVotes: 100 };
function profile(currentResults, historicalRows = []) {
  return buildCountyProfile({ county, currentResults, historicalRows, sources: [], indicators: [],
    equipmentRows: [], turnoutRows: [], voteMethodRows: [] }).history;
}

test("mixed-office county profiles use only the requested presidential result, independent of order", () => {
  for (const rows of [[senate, president], [president, senate]]) {
    const result = profile(rows).find(r => r.year === 2024);
    assert.equal(result.totalVotes, 30);
    assert.equal(result.source.id, "fixture");
    assert.equal(result.available, true);
  }
  for (const rows of [[senate], [president, president], [{ ...president, year: 2020 }]]) {
    assert.equal(profile(rows).find(r => r.year === 2024).available, false);
  }
});

test("presidential display chooses one grain and adds unallocated rows only below state level", () => {
  const state = { ...president, level: "state" };
  const extra = { ...president, level: "non_geographic" };
  const town = { ...president, level: "town" };
  const rows = [senate, state, extra, { ...president, year: 2020 }, { ...president, state: "TX" }];
  assert.deepEqual(selectPresidentialDisplay(rows, "WI", 2024).statewideRows, [state]);
  assert.deepEqual(selectPresidentialDisplay([...rows, town], "WI", 2024).statewideRows, [town, extra]);
  assert.deepEqual(selectPresidentialDisplay([...rows, town, president], "WI", 2024).results, [president]);
});

test("state totals count unallocated votes once without inflating map coverage or inventing splits", () => {
  const extra = { ...president, level: "non_geographic", jurisdictionCode: "extra", jurisdictionTag: null,
    totalVotes: 5, votes: { Harris: 1, Trump: 4 }, winner: "Trump" };
  const rows = [senate, { ...president, level: "state" }, president, extra];
  const { results, statewideRows } = selectPresidentialDisplay(rows, "WI", 2024);
  assert.deepEqual(summarizeDisplay(results, statewideRows), {
    loadedJurisdictions: 1, totalVotes: 35, candidateTotals: [["Harris", 21], ["Trump", 14]],
  });
  for (const change of [{ votes: { Trump: 4 } }, { winner: "Winner unavailable" }]) {
    const partial = summarizeDisplay(results, [president, { ...extra, ...change }]);
    assert.equal(partial.totalVotes, 35);
    assert.deepEqual(partial.candidateTotals, []);
  }
});

test("a combined Other bucket is not a candidate, and an absent vote count is not zero", () => {
  for (const [votes, winner, margin] of [
    [{ Harris: 30, Trump: 25, Other: 45 }, "Winner unavailable", 0],
    [{ Trump: 75, Other: 25 }, "Winner unavailable", 0],
    [{ Harris: 50, Trump: 10, Other: 40 }, "Harris", 40],
    [{ Harris: 45, Trump: 45, Other: 10 }, "Tie", 0],
  ]) {
    const result = resolvePresidentialBuckets({ ...president, totalVotes: 100, votes });
    assert.deepEqual([result.winner, result.marginVotes, result.marginPct], [winner, margin, margin]);
  }
  assert.equal(resolvePresidentialBuckets(senate), senate);
});

test("historical counts agree across the table, 3D, profile and comparison", () => {
  for (const [counts, winner, leader, color] of [
    [[null, 40, 10, 100], "Winner unavailable", null, "unavailable"],
    [[30, 25, 45, 100], "Winner unavailable", null, "unavailable"],
    [[0, 0, 0, 0], "No votes reported", null, "unavailable"],
    [[45, 45, 10, 100], "Tie", "Tie", "tie"],
    [[55, 40, 5, 100], "Biden", "Democratic", "blue"],
  ]) {
    const [demVotes, repVotes, otherVotes, totalVotes] = counts;
    const row = { ...history, demVotes, repVotes, otherVotes, totalVotes };
    const flat = historicalCountyRowsToResults([row], 2020)[0];
    const prism = buildCountyVoteRaces("WI", 2020, [], [row], [])[0].counties[county.fips];
    assert.equal(flat.winner, winner);
    assert.equal(flat.sourceId, "baseline");
    if (demVotes == null) assert.equal(flat.votes.Biden, undefined);
    assert.equal(prism.outcome, winner);
    assert.equal(profile([], [row]).find(r => r.year === 2020).leader, leader);
    assert.equal(makeNationalCountySnapshot({ ...row, year: 2020, confidence: "exact" }).winner, color);
  }
});

test("one calculation supplies derived totals, source, signed margin and shares across county views", () => {
  const row = { ...history, demVotes: 20, repVotes: 39, otherVotes: 1, totalVotes: null, sourceDocumentId: "" };
  const flat = historicalCountyRowsToResults([row], 2020)[0];
  const prism = buildCountyVoteRaces("WI", 2020, [], [row], [])[0].counties[county.fips];
  const local = profile([], [row]).find(r => r.year === 2020);
  const national = makeNationalCountySnapshot({ ...row, year: 2020, confidence: "exact" });
  assert.deepEqual([flat.totalVotes, prism.total, local.totalVotes, national.totalVotes], [60, 60, 60, 60]);
  assert.deepEqual([flat.sourceId, prism.sourceId, local.source?.id], ["baseline", "baseline", "baseline"]);
  assert.equal(prism.leadShare, 39 / 60);
  assert.deepEqual([flat.marginPct, local.marginPct, national.demMarginPct], [31.67, 31.67, -31.6667]);
  assert.deepEqual([local.repSharePct, national.repSharePct], [65, 65]);
  const bad = { ...row, totalVotes: 10 };
  const invalid = makeNationalCountySnapshot({ ...bad, year: 2020, confidence: "exact" });
  assert.equal(invalid.winner, "unavailable");
  assert.equal(invalid.repSharePct, null);
  assert.equal(invalid.confidence, "partial");
});

test("residual votes need a complete split; contradictory and non-integer counts do not produce shares", () => {
  const row = { demVotes: 55, repVotes: 35, otherVotes: null, totalVotes: 100 };
  assert.equal(calculateVotes(row).other, 10);
  assert.equal(calculateVotes({ ...row, repVotes: null }).other, null);
  for (const otherVotes of [0, 11, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(calculateVotes({ ...row, otherVotes }), null);
  }
  assert.equal(calculateVotes({ ...row, totalVotes: null }), null);
});

test("the history chart uses the same county set as the map, with stable tags across name changes", async () => {
  const { historicalCountySeries, historicalCountyTrends } = await import("../../src/lib/historical-series.ts");
  const base = { ...history, demVotes: 55, repVotes: 35, otherVotes: 10 };
  const duplicate = { ...base, jurisdictionTag: "county:55001" };
  const rows = [base, duplicate, duplicate, { ...base, sourceLevel: "precinct" },
    { ...base, state: "TX", jurisdictionTag: "county:48001" },
    { ...base, electionYear: 2016, jurisdictionName: "Earlier name", demVotes: 45, repVotes: 45 },
    { ...base, electionYear: 2016, jurisdictionTag: "county:55003", demVotes: null }];
  const { summaries, chartRows } = historicalCountySeries(rows, "WI");
  assert.equal(summaries[0].year, 2020);
  assert.equal(summaries[0].totalVotes, 100);
  assert.equal(summaries[0].otherSharePct, 10);
  assert.equal(summaries[0].excludedRows, 3);
  assert.equal(summaries[0].marginVotes, 20);
  assert.equal(summaries[1].incomplete, true);
  assert.equal(summaries[1].marginVotes, null);
  assert.equal(chartRows.length, 2);
  const trends = historicalCountyTrends(chartRows);
  assert.equal(trends.length, 1);
  assert.equal(trends[0].county, base.jurisdictionName);
  assert.equal(Math.round(trends[0].demShareChange), 10);
  assert.equal(rows.length, 7, "raw rows remain available to the table and exports");
});

test("ambiguous, non-county and uncountable historical rows cannot supply a county winner", () => {
  for (const rows of [[history, history], [{ ...history, sourceLevel: "precinct" }],
    [{ ...history, totalVotes: null, demVotes: null }], [{ ...history, totalVotes: 12 }]]) {
    assert.deepEqual(historicalCountyRowsToResults(rows, 2020), []);
    assert.equal(profile([], rows).find(r => r.year === 2020).available, false);
  }
});

test("sample records never pass coverage", () => {
  const sample = getCoverage("WA", 2024);
  assert.equal(sample.loadedJurisdictions, 1);
  assert.equal(sample.expectedJurisdictions, 39);
  assert.equal(sample.validation.passed, false);
  assert.equal(sample.validation.status, "sample");
  assert.equal(sample.capabilities.certifiedResults, false);
});

test("coverage needs a matching report, jurisdiction count, vote total and linked sources", async () => {
  const { assessCoverage } = await import("../../src/lib/result-coverage.ts");
  const report = { passed: true, errors: [], warnings: [], metrics: {
    expectedJurisdictions: 1, expectedResultRows: 1, nativeResultTotalVotes: 30,
  } };
  const input = { state: "WI", year: 2024, results: [president], statewideRows: [president],
    sources: [{ id: "fixture", status: "loaded", sourceUrl: "https://example.org" }], report,
    capabilities: { certifiedResults: true } };
  for (const [change, status] of [
    [{}, "verified"], [{ report: null }, "unverified"], [{ results: [], statewideRows: [] }, "unavailable"],
    [{ report: { ...report, metrics: { ...report.metrics, expectedJurisdictions: 2 } } }, "partial"],
    [{ report: { ...report, passed: false } }, "partial"],
    [{ report: { ...report, metrics: { ...report.metrics, nativeResultTotalVotes: 31 } } }, "partial"],
    [{ sources: [] }, "partial"], [{ year: 2020, report: null }, "unverified"],
    [{ statewideRows: [{ ...president, votes: { Harris: 20 } }] }, "partial"],
  ]) {
    const summary = assessCoverage({ ...input, ...change });
    assert.equal(summary.validation.status, status);
    assert.equal(summary.validation.passed, status === "verified");
    if (change.report === null) assert.equal(summary.expectedJurisdictions, null);
  }
});

test("count verification checks every requested family, without treating deferred data as missing", async () => {
  const { matchesWorkspaceCounts } = await import("../../src/lib/result-coverage.ts");
  const expected = { reviewRowCount: 9348, turnoutRowCount: 9712, historicalRowCount: 762, equipmentRowCount: 0 };
  assert.equal(matchesWorkspaceCounts(expected, expected), true);
  assert.equal(matchesWorkspaceCounts(expected, { reviewRowCount: 9348 }), true);
  assert.equal(matchesWorkspaceCounts(expected, { ...expected, turnoutRowCount: 5000 }), false);
  assert.equal(matchesWorkspaceCounts(expected, { reviewRowCount: 5000 }), false);
  assert.equal(matchesWorkspaceCounts(undefined, { reviewRowCount: 1 }), false);
});

test("workspace rows include the last page, including exact boundaries and more than 5,000 rows", async () => {
  const { readCompletePublicRows } = await import("../../src/lib/public-data-pagination.ts");
  for (const length of [0, 1000, 5000, 5001, 9712, 10408]) {
    const all = Array.from({ length }, (_, i) => ({ id: String(i) }));
    const actual = await readCompletePublicRows({ revision: async () => "public:7",
      rows: async ({ offset, limit, strict }) => {
        assert.equal(strict, true);
        assert.ok(limit <= 5000);
        return all.slice(offset, offset + limit);
      } });
    assert.deepEqual(actual, all);
  }
});

test("workspace rejects an empty continuation after the previous page found another row", async () => {
  const { readCompletePublicRows, PublicPageError } = await import("../../src/lib/public-data-pagination.ts");
  await assert.rejects(readCompletePublicRows({
    revision: async () => "public:7",
    rows: async ({ offset, limit }) => offset ? [] : Array.from({ length: limit }, (_, i) => ({ id: String(i) })),
  }), error => error instanceof PublicPageError && error.code === "incomplete_public_rows" && error.status === 503);
});

test("workspace never returns partial rows on duplicates, a changed revision or a failed page", async () => {
  const { readCompletePublicRows } = await import("../../src/lib/public-data-pagination.ts");
  for (const failure of ["duplicate", "revision", "error"]) {
    let revision = "public:7";
    await assert.rejects(readCompletePublicRows({
      revision: async () => revision,
      rows: async ({ offset, limit }) => {
        if (offset && failure === "error") throw new Error("read failed");
        if (offset && failure === "revision") revision = "public:8";
        return offset ? [{ id: failure === "duplicate" ? "0" : "last" }]
          : Array.from({ length: limit }, (_, i) => ({ id: String(i) }));
      },
    }), /duplicate|revision|read failed/);
  }
});
