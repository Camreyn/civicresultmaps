import assert from "node:assert/strict";
import test from "node:test";
import { filterResults, indexResultIndicators, outcomeText } from "../../src/app/results/table-model.ts";
import { possibleFlagBenefit, reviewRowIsVoteShareOnly } from "../../src/app/results/review-direction.ts";
import { workspaceExportFiles } from "../../src/app/workspace/exports.ts";
import { citeMapRow, formatCitation, mapResultHref, resultSources, sharedUnit } from "../../src/lib/result-sharing.ts";
import { boundaryKeyIndex } from "../../src/lib/map-selection.ts";
import { countyFill } from "../../src/lib/workspace-map-paint.ts";
import { PRIVACY_SUPPRESSED_TOTAL_LABEL } from "../../src/lib/result-row-summary.ts";
import { voteSteps } from "../../src/lib/result-verification.ts";
import { recordedSourceLocation, verificationMetrics } from "../../src/lib/source-location.ts";
import { historicalCountyRowsToResults } from "../../src/lib/state-year-results.ts";
import { summarizeVoteMethods } from "../../src/lib/vote-method-summary.ts";
import { buildDataNoteSections } from "../../src/app/workspace/data-notes.ts";
import { buildEvidenceReadinessDimensions, buildTicketSplitSummary } from "../../src/app/workspace/review.ts";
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
    dataRevision: "public:73", selectedStateCode: "WI", stateName: "Wisconsin", results: [county], indicators: [], indicatorsEvaluated: false, sources: [],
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

const result = { ...county, level: "county", year: 2024, state: "WI", office: "president" };
const source = {
  id: "wi-2024-fixture", authority: "Example authority", state: "WI", electionYear: 2024,
  sourceUrl: "https://example.org/2024.pdf", title: "Canvass",
};

test("citations match only the selected jurisdiction's state, election and source", () => {
  const sources = [source, { ...source, state: "MI" }, { ...source, electionYear: 2020 }];
  const index = resultSources(sources, "WI", 2024);
  assert.equal(index.get("fixture"), undefined);
  assert.equal(index.get(source.id), source);
  assert.equal(resultSources([source], "WI", 2020).get(source.id), undefined);
  const exact = { ...source, id: "fixture" };
  assert.equal(resultSources([exact, source], "WI", 2024).get("fixture"), exact);
  const duplicate = { ...source, sourceUrl: "https://example.org/different.pdf" };
  assert.equal(resultSources([source, duplicate, source], "WI", 2024).get(source.id), undefined);
  const text = formatCitation([citeMapRow({ ...result, sourceId: source.id }, index.get(source.id))], "public:73");
  for (const field of [county.jurisdictionName, "WI (FIPS 55001)", "2024 President", "Total votes: 100",
    "Harris: 60", "Trump: 40", source.authority, source.id, source.sourceUrl, "Data revision: public:73"]) {
    assert.ok(text.includes(field), field);
  }
});

test("citations distinguish suppressed detail, unavailable counts, real zeros and sample data", () => {
  const suppressed = { ...result, resultStatus: "candidate_detail_suppressed" };
  const text = formatCitation([citeMapRow(suppressed, { sourceUrl: "https://private@example.org" })], "seed-data");
  assert.match(text, /Total votes: 100/);
  assert.match(text, /Candidate detail suppressed/);
  assert.match(text, /Authority unavailable/);
  assert.match(text, /URL unavailable/);
  assert.match(text, /seed-data \(sample data\)/);
  assert.doesNotMatch(text, /private|Harris|Trump/);
  const missing = citeMapRow({ ...result, votes: { A: null, B: 0 }, totalVotes: null });
  assert.match(formatCitation([missing]), /Total votes: Unavailable; A: Unavailable; B: 0/);
});

test("verification shows actual counts but never divides by zero, ranks Other, or exposes withheld detail", () => {
  const proof = fields => voteSteps(citeMapRow({ ...result, ...fields }), false).steps;
  assert.equal(proof({})[0].formula, "60 ÷ 100 × 100 ≈ 60.00%");
  assert.equal(proof({}).at(-1).formula, "(60 − 40) ÷ 100 × 100 ≈ 20.00 pp");
  assert.match(proof({ totalVotes: 0 })[0].formula, /No votes/);
  assert.match(proof({ votes: { Harris: 41, Other: 39 } })[0].formula, /incomplete/);
  assert.match(proof({ votes: { Harris: 41, Trump: 39, Other: 10 } })[0].formula, /incomplete/);
  assert.equal(proof({ votes: { Harris: 55, Trump: 35, Other: null } })[2].note, "Remainder check: 100 − 55 − 35 = 10.");
  assert.match(proof({ votes: { Harris: 30, Trump: 30, Other: 40 } }).at(-1).label, /unavailable/);
  assert.match(proof({ votes: { Harris: 100, Trump: 0 } })[1].formula, /0 ÷ 100 × 100 ≈ 0.00%/);
  for (const fields of [{ votes: { [PRIVACY_SUPPRESSED_TOTAL_LABEL]: 100 } }, { resultStatus: "candidate_detail_suppressed" }]) {
    assert.match(proof(fields)[0].formula, /withheld/);
    assert.doesNotMatch(JSON.stringify(proof(fields)), /Harris|Trump|60 ÷/);
  }
});

test("verification locations are explicit, row-scoped and never expose raw source records", () => {
  const metrics = { page: 8, sheetName: "County totals", sourceRow: "17", cell: "D17", raw: "unrelated" };
  assert.deepEqual(verificationMetrics(metrics), { page: "8", sheet: "County totals", row: "17", cell: "D17" });
  assert.equal(recordedSourceLocation(metrics), "Page 8 · Sheet County totals · Row 17 · Cell D17");
  assert.deepEqual(verificationMetrics({ sourcePage: "https://example.org", row: { raw: true },
    sheet: "/local/path.xlsx", cell: "=A1", sourceRowCount: 123, sourceMetadata: { page: 1 } }), {});
  assert.equal(recordedSourceLocation({ sourceRowCount: 99 }), undefined);
  const [row] = historicalCountyRowsToResults([{ ...result, electionYear: 2020, sourceLevel: "county",
    totalVotes: 100, demVotes: 60, repVotes: 40, otherVotes: 0, jurisdictionTag: "county:55001",
    metrics: { ...metrics, resultStatus: "candidate_detail_suppressed" } }], 2020);
  const citation = formatCitation([citeMapRow(row)]);
  assert.match(citation, /Page 8 · Sheet County totals · Row 17 · Cell D17/);
  assert.match(citation, /Total votes: 100/);
  assert.doesNotMatch(citation, /unrelated|Biden:|Trump:/);
});

test("sharing restores map mode and unique reporting units without selecting a parent county", () => {
  const params = row => new URL(mapResultHref(row, 2024, "method", "mail"), "https://example.org").searchParams;
  assert.deepEqual(Object.fromEntries(params(result)), {
    state: "WI", year: "2024", tab: "map", mode: "method", method: "mail", fips: "55001",
  });
  const town = { ...result, level: "town", jurisdictionCode: "A & B" };
  const key = params(town).get("unit");
  assert.equal(params(town).has("fips"), false);
  assert.equal(key, "town:A & B");
  assert.equal(sharedUnit([result, town], key), town);
  assert.equal(sharedUnit([town, town], key), undefined);
  assert.equal(sharedUnit([town], "county:A & B"), undefined);
  assert.doesNotMatch(mapResultHref(result, 2024, "margin", "mail"), /method|unit/);
});

test("review packet and standalone manifests carry one snapshot revision and generation time", async () => {
  const files = workspaceExportFiles({ ...exportInput(), sources: [source] });
  const zip = await files.reviewPackage();
  const { generatedAt } = files.sourceManifest();
  assert.ok(Number.isFinite(Date.parse(generatedAt)));
  for (const file of ["review-packet-manifest.json", "import-summary.json", "source-manifest.json"]) {
    const doc = JSON.parse(await zip.file(file).async("string"));
    assert.equal(doc.dataRevision, "public:73");
    assert.equal(doc.generatedAt, generatedAt);
  }
  assert.equal(files.importSummary().dataRevision, files.sourceManifest().dataRevision);
  for (const file of ["README.txt", "SUMMARY.md"]) {
    const text = await zip.file(file).async("string");
    assert.match(text, /Data revision: public:73/);
    assert.ok(text.includes(generatedAt));
    assert.match(text, /results\.csv/);
  }
  const csv = await zip.file("sources.csv").async("string");
  assert.match(csv, /"source_id","state","year"/);
  assert.match(csv, /"wi-2024-fixture","WI","2024"/);
});

test("map keyboard navigation wraps, skips empty maps and leaves other keys alone", () => {
  for (const key of ["ArrowLeft", "ArrowUp"]) assert.equal(boundaryKeyIndex(key, 0, 3), 2);
  for (const key of ["ArrowRight", "ArrowDown"]) assert.equal(boundaryKeyIndex(key, 2, 3), 0);
  assert.equal(boundaryKeyIndex("Home", 1, 3), 0);
  assert.equal(boundaryKeyIndex("End", 1, 3), 2);
  assert.equal(boundaryKeyIndex("End", 0, 0), null);
  assert.equal(boundaryKeyIndex("ArrowRight", 0, 1), 0);
  for (const key of ["Enter", " ", "Tab", "Escape"]) assert.equal(boundaryKeyIndex(key, 0, 3), null);
});

test("readiness and Screening agree on usable same-row comparisons and keep grains and contests apart", () => {
  const row = { state: "WI", electionYear: 2024, level: "county",
    metrics: { coverageMode: "presidentVsSenate" }, demDropoff: 0, repDropoff: 2 };
  const invalid = [{ ...row, metrics: { comparisonContest: " " } }, { ...row, metrics: { comparisonContest: "mixed" } },
    { ...row, demDropoff: null }, { ...row, repDropoff: Infinity },
    ...["voteShareOnly", "oneSidedHouseComparison", "multiDistrictHouseComparison", "mixed"].map(
      coverageMode => ({ ...row, metrics: { coverageMode, comparisonContest: "U.S. House" } })),
  ];
  function readiness(reviewRows) {
    return buildEvidenceReadinessDimensions({
      reviewRows, sources: [], sourceRecordsRequestRows: [], dataNotes: [], indicators: [], turnoutRows: [], historicalRows: [],
    }).dimensions.find(item => item.label === "Comparison contest");
  }
  assert.equal(readiness(invalid).status, "missing");
  assert.equal(readiness([row, ...invalid]).status, "partial");
  assert.equal(readiness([row]).status, "ready");
  const summary = buildTicketSplitSummary([row, { ...row, demDropoff: 6 }, ...invalid,
    { ...row, metrics: { comparisonContest: "Governor" }, demDropoff: 60 },
    { ...row, level: "ward", demDropoff: -3 }, { ...row, electionYear: 2020, demDropoff: 8 },
  ]);
  assert.equal(summary.rowCount, 5);
  assert.equal(summary.averageDemDropoff, null);
  assert.equal(summary.averageRepDropoff, null);
  assert.deepEqual(summary.breakdown.map(group => [group.contest, group.level, group.year, group.count, group.averageDemDropoff]), [
    ["United States Senator", "county", 2024, 2, 3], ["Governor", "county", 2024, 1, 60],
    ["United States Senator", "ward", 2024, 1, -3], ["United States Senator", "county", 2020, 1, 8],
  ]);
});
