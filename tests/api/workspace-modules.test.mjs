import assert from "node:assert/strict";
import test from "node:test";
import { filterResults, indexResultIndicators, outcomeText } from "../../src/app/results/table-model.ts";
import { possibleFlagBenefit, reviewRowIsVoteShareOnly } from "../../src/app/results/review-direction.ts";
import { workspaceExportFiles } from "../../src/app/workspace/exports.ts";
import { countyFill } from "../../src/lib/workspace-map-paint.ts";
import { PRIVACY_SUPPRESSED_TOTAL_LABEL } from "../../src/lib/result-row-summary.ts";
import { summarizeVoteMethods } from "../../src/lib/vote-method-summary.ts";
import { buildDataNoteSections } from "../../src/app/workspace/data-notes.ts";
import { buildTicketSplitSummary } from "../../src/app/workspace/review.ts";
import { dropoffHistogram, linearRegression, staticChartDiagnostic } from "../../src/app/workspace/diagnostics.ts";
import { buildWorkspaceTourSteps } from "../../src/app/workspace/tour.ts";

const county = {
  jurisdictionCode: "001", jurisdictionTag: "county:55001", jurisdictionName: 'East, "Lake" County',
  totalVotes: 100, winner: "Harris", votes: { Harris: 60, Trump: 40 }, marginVotes: 20, marginPct: 20, sourceId: "fixture",
};

test("table filtering and row display agree on tag, code and normalized-name priority", () => {
  const byName = { jurisdictionName: "East Lake", jurisdictionCode: "002" };
  const byCode = { jurisdictionCode: county.jurisdictionCode, jurisdictionName: "Other" };
  const byTag = { ...county, jurisdictionCode: "003" };
  const { forRow } = indexResultIndicators([byName, byCode, byTag]);
  assert.deepEqual(forRow(county), [byTag]);
  assert.deepEqual(forRow({ ...county, jurisdictionTag: null }), [byCode]);
  assert.deepEqual(forRow({ ...county, jurisdictionTag: null, jurisdictionCode: "004" }), [byName, byTag]);
  const second = { ...county, jurisdictionName: "West", jurisdictionCode: "005", jurisdictionTag: null, totalVotes: 120 };
  const rows = [county, second];
  assert.deepEqual(filterResults(rows, forRow, " FiXtUre ", true, "total"), [county]);
  assert.deepEqual(filterResults(rows, forRow, "", false, "total"), [second, county]);
  assert.deepEqual(rows, [county, second]);
});

test("table labels distinguish ties, missing winners and vote-share-only review", () => {
  assert.equal(outcomeText({ ...county, totalVotes: 0 }), "No votes reported");
  assert.equal(outcomeText({ ...county, winner: "" }), "Winner unavailable");
  assert.equal(outcomeText({ ...county, winner: "Tie" }), "Tie");
  assert.equal(possibleFlagBenefit([], county, false).label, "-");
  assert.equal(reviewRowIsVoteShareOnly({ metrics: { coverageMode: "voteShareOnly" } }), true);
  assert.equal(possibleFlagBenefit([], county, true).label, "Harris share");
});

test("ticket-split summaries require a contest and both finite candidate measures", () => {
  const row = { metrics: { coverageMode: "presidentVsSenate" }, demDropoff: 5, repDropoff: -2 };
  const summary = buildTicketSplitSummary([row, { ...row, metrics: {} }, { ...row, repDropoff: null },
    { ...row, demDropoff: NaN }, { ...row, demDropoff: -1, repDropoff: 0 }]);
  assert.equal(summary.rowCount, 2);
  assert.deepEqual(summary.comparisonContests, ["United States Senator"]);
  assert.deepEqual([summary.averageDemDropoff, summary.averageRepDropoff, summary.materialRows], [2, -1, 1]);
  assert.equal(buildTicketSplitSummary([]).averageDemDropoff, null);
});

test("chart gates and regression handle empty, limited, and degenerate data", () => {
  const input = { acknowledgementKey: "history", issues: [], title: "Example", summary: "Fixture" };
  assert.equal(staticChartDiagnostic({ ...input, rowCount: 0 }).status, "blocked");
  assert.equal(staticChartDiagnostic({ ...input, rowCount: 2, issues: ["limited"] }).status, "acknowledgement_required");
  assert.equal(staticChartDiagnostic({ ...input, rowCount: 2 }).readiness, "ready");
  assert.equal(linearRegression([{ x: 1, y: 2 }, { x: 1, y: 4 }]), null);
  assert.equal(linearRegression([{ x: 1, y: 2 }, { x: 2, y: 4 }]).slope, 2);
});

test("drop-off buckets clamp outliers at the endpoints without counting absent values", () => {
  const { dropoffBuckets, maxDropoffBucket } = dropoffHistogram([
    { demDropoff: -31, repDropoff: 30 }, { demDropoff: -30, repDropoff: null },
    { demDropoff: NaN, repDropoff: 0 },
  ]);
  assert.equal(dropoffBuckets[0].dem, 2);
  assert.equal(dropoffBuckets[6].rep, 1);
  assert.equal(dropoffBuckets.at(-1).rep, 1);
  assert.equal(dropoffBuckets.reduce((sum, bucket) => sum + bucket.dem + bucket.rep, 0), 4);
  assert.equal(maxDropoffBucket, 2);
});

test("tour targets switch to the fallback steps when history or review rows are absent", () => {
  const ids = loaded => buildWorkspaceTourSteps({
    visibleTabs: ["history", "review"], stateName: "Example", hasReviewRows: loaded, hasHistoricalRows: loaded,
  }).map(step => step.id);
  assert.ok(ids(false).includes("history-empty"));
  assert.ok(ids(false).includes("evidence-toolkit-empty"));
  assert.ok(!ids(true).includes("history-empty"));
  assert.ok(ids(true).includes("evidence-toolkit"));
  assert.ok(ids(true).includes("fingerprints"));
});

test("workspace tour steps carry the displayed chapter for each destination", () => {
  const chapters = {
    map: "Map", review: "Review", history: "History", electronic: "Records", planner: "Sources",
    data: "Data", methodology: "Method", exports: "Exports", imports: "Imports", support: "Support",
  };
  for (const loaded of [false, true]) {
    const steps = buildWorkspaceTourSteps({
      visibleTabs: Object.keys(chapters), stateName: "Example", hasReviewRows: loaded, hasHistoricalRows: loaded,
    });
    assert.deepEqual(new Set(steps.map(step => step.chapter)), new Set(["Orientation", ...Object.values(chapters)]));
    for (const step of steps) {
      assert.equal(step.chapter, step.tab ? chapters[step.tab] : "Orientation", step.id);
    }
  }
});

test("tour steps never navigate to a tab hidden by the active layout", () => {
  const steps = buildWorkspaceTourSteps({ stateName: "Example", visibleTabs: ["map"], hasHistoricalRows: true });
  assert.ok(steps.some(step => step.id === "tabs"));
  assert.ok(steps.some(step => step.id === "map-controls"));
  assert.ok(steps.every(step => !step.tab || step.tab === "map"));
});

function exportInput() {
  return {
    selectedStateCode: "WI", stateName: "Wisconsin", results: [county], indicators: [], indicatorsEvaluated: false, sources: [],
    reviewRows: [], historicalRows: [], equipmentRows: [], turnoutRows: [], voteMethodRows: [],
    coverage: null, selectedImportRuns: [], equipmentDiagnostics: [], dataNoteSections: [],
    flaggedAreaCount: 0, flaggedCountyCount: 0, indicatorTypes: [],
    evidenceReadiness: { label: "Unknown", blockerCount: 1 }, evidenceReadinessScorePct: 0,
    dataIssueUrl: "", reviewIssueUrl: "", recordsResponseUrl: "", sourceRecordsResponseUrl: "",
  };
}

test("map participation summaries separate methods and exclude missing counts from the denominator", () => {
  const row = { method: "mail", methodLabel: "Mail", county: "Dane County", jurisdictionName: "Town",
    voters: 10, totalVoters: 40, valueStatus: "reported" };
  const summary = summarizeVoteMethods([
    row, { ...row, county: "Dane", voters: 0, totalVoters: 60 },
    { ...row, voters: null }, { ...row, valueStatus: "unavailable" },
    { ...row, method: "early", methodLabel: "Early" },
    { ...row, county: "", jurisdictionName: "Waukesha" },
  ]);
  assert.equal(summary.rowCount, 6);
  assert.deepEqual(summary.layers.map(layer => layer.label), ["Mail", "Early"]);
  const mail = new Map(summary.layers[0].counties);
  assert.deepEqual(mail.get("DANE"), { voters: 10, totalVoters: 100, reportedRows: 2, unavailableRows: 2 });
  assert.equal(mail.get("WAUKESHA").totalVoters, 40);
  assert.equal(summary.layers[1].counties.length, 1);
  assert.equal(summary.layers[1].counties[0][1].voters, 10);
});

test("deferred counts are partial availability, not loaded detail or evidence for another year", () => {
  const notes = year => buildDataNoteSections({
    ...exportInput(), stateCode: "XX", importRuns: [], voteMethodCount: year === 2024 ? 5200 : 0,
    coverage: { year, validation: { status: "sample", passed: false, errors: [], warnings: [] } },
    completeness: { reviewRowCount: 5001, historicalRowCount: 3, turnoutRowCount: 4, equipmentRowCount: 5 },
  });
  for (const key of ["review", "history", "turnout", "equipment"]) {
    const note = notes(2024).find(item => item.key === key);
    assert.equal(note.status, "partial");
    assert.match(note.detail, /rows available/);
    assert.doesNotMatch(notes(2020).find(item => item.key === key).detail, /rows available/);
  }
  assert.equal(notes(2024).find(item => item.key === "vote-methods").status, "partial");
  assert.equal(notes(2020).find(item => item.key === "vote-methods").status, "missing");
});

test("rendering the export controls and requesting only results never enumerate review records", () => {
  const reviewRows = new Proxy([], { get() { throw new Error("unexpected review read"); } });
  const files = workspaceExportFiles({ ...exportInput(), reviewRows });
  const csv = files.csv["results.csv"]();
  assert.ok(csv.endsWith('"East, ""Lake"" County","Harris","60","40","","100","20","20","fixture"\r\n'));
});

test("large review downloads keep the final row and historical blanks stay distinct from zero", async () => {
  const reviewRows = Array.from({ length: 5001 }, (_, index) => ({
    jurisdictionName: "Area " + (index + 1), sourceId: "review", level: "county",
  }));
  const historicalRows = [{ jurisdictionName: "Example", electionYear: 2020, sourceLevel: "county",
    demVotes: null, repVotes: 0, otherVotes: null, totalVotes: 20, sourceId: "history" }];
  const files = workspaceExportFiles({ ...exportInput(), reviewRows, historicalRows });
  const csv = files.csv["review-rows.csv"]();
  const lines = csv.trimEnd().split("\r\n");
  assert.equal(lines.length, 5002);
  assert.match(lines.at(-1), /^"Area 5001",/);
  const zip = await files.reviewPackage();
  assert.equal(await zip.file("review-rows.csv").async("string"), csv);
  assert.ok((await zip.file("historical-rows.csv").async("string"))
    .endsWith('"2020","Example","","county","","0","","20","history"\r\n'));
});

test("ZIP uses all nine standalone CSV builders and preserves missing splits and caveats", async () => {
  const note = { status: "partial", label: "History", detail: "Limited", why: "No split" };
  const missing = { ...county, votes: { Trump: 0 }, winner: "Winner unavailable" };
  const files = workspaceExportFiles({ ...exportInput(), results: [county, missing], dataNoteSections: [note] });
  const zip = await files.reviewPackage();
  assert.equal(Object.keys(files.csv).length, 9);
  for (const [name, build] of Object.entries(files.csv)) assert.equal(await zip.file(name).async("string"), build());
  assert.ok(files.csv["results.csv"]().includes('"Winner unavailable","","0","","100","","","fixture"'));
  const manifest = JSON.parse(await zip.file("review-packet-manifest.json").async("string"));
  assert.equal(manifest.rowCounts.results, 2);
  assert.equal(manifest.coverageStatus, "unavailable");
  assert.deepEqual(manifest.missingDataChecklist, [note]);
  assert.match(await zip.file("SUMMARY.md").async("string"), /review prompts only/);
});

test("reported zeros, a suppressed total, a tie and named write-ins keep their meaning in map and exports", async () => {
  const suppressed = { ...county, jurisdictionName: "Suppressed", resultStatus: "candidate_detail_suppressed",
    winner: "", marginVotes: 0, marginPct: 0, votes: { [PRIVACY_SUPPRESSED_TOTAL_LABEL]: 100 } };
  const zero = { ...county, jurisdictionName: "Zero", totalVotes: 0, votes: { Harris: 0, Trump: 0 }, winner: "", marginVotes: 0, marginPct: 0 };
  const tie = { ...county, jurisdictionName: "Tie", votes: { Harris: 45, Trump: 45, Other: 8, "Write-in": 2 },
    winner: "Tie", marginVotes: 0, marginPct: 0 };
  assert.equal(outcomeText(suppressed), "Candidate detail suppressed");
  assert.equal(outcomeText(zero), "No votes reported");
  assert.equal(outcomeText(tie), "Tie");
  for (const row of [suppressed, zero, { ...county, winner: "Winner unavailable" }]) {
    assert.equal(countyFill(row, "margin", 100), countyFill(undefined, "margin", 100));
  }
  assert.notEqual(countyFill(suppressed, "volume", 100), countyFill(undefined, "volume", 100));
  const files = workspaceExportFiles({ ...exportInput(), results: [suppressed, zero, tie] });
  const csv = files.csv["results.csv"]();
  assert.deepEqual(csv.trimEnd().split("\r\n").slice(1), [
    '"Suppressed","Candidate detail suppressed","","","","100","","","fixture"',
    '"Zero","No votes reported","0","0","","0","","","fixture"',
    '"Tie","Tie","45","45","10","100","0","0","fixture"',
  ]);
  const zip = await files.reviewPackage();
  assert.equal(await zip.file("results.csv").async("string"), csv);
});

test("review packets distinguish no indicators from a review that was never evaluated", async () => {
  for (const evaluated of [false, true]) {
    const zip = await workspaceExportFiles({ ...exportInput(), indicatorsEvaluated: evaluated }).reviewPackage();
    const manifest = JSON.parse(await zip.file("review-packet-manifest.json").async("string"));
    const summary = JSON.parse(await zip.file("indicator-summary.json").async("string"));
    assert.deepEqual(summary, manifest.indicatorSummary);
    const count = evaluated ? 0 : null;
    assert.deepEqual(summary, { evaluated, indicatorCount: count, flaggedAreas: count, flaggedCountyCount: count, indicatorTypes: [] });
    assert.ok((await zip.file("SUMMARY.md").async("string")).includes("Advisory indicators: " + (count ?? "Not evaluated")));
  }
});
