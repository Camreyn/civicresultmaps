import assert from "node:assert/strict";
import { hooks } from "../fixtures/server-jsx.mjs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test.after(() => hooks.deregister());

const { HistoryCharts, HistorySummary } = await import("../../src/app/workspace/history.tsx");
const { useHistorySelection } = await import("../../src/app/workspace/history-selection.ts");
const { staticChartDiagnostic } = await import("../../src/app/workspace/diagnostics.ts");
const { GatedChart } = await import("../../src/app/workspace/quality.tsx");

test("a populated history renders the three historical baseline charts and retains the raw source row", () => {
  function Fixture() {
    const selection = useHistorySelection([{
      id: "1", state: "WI", electionYear: 2020, sourceId: "fixture-source", sourceDocumentId: "database",
      sourceLevel: "county", rowMethod: "fixture", jurisdictionCode: "55001", jurisdictionName: "Example",
      jurisdictionTag: "county:55001", localUnit: "Example", demVotes: 55, repVotes: 40, otherVotes: 5,
      totalVotes: 100, metrics: {},
    }], "WI");
    return createElement("main", null,
      createElement(HistorySummary, { selection }),
      createElement(HistoryCharts, { selection, countyLabel: "County", selectedStateCode: "WI", stateName: "Wisconsin" }),
    );
  }
  const html = renderToStaticMarkup(createElement(Fixture));
  assert.ok(html.includes("D 55.0% / R 40.0%"));
  assert.ok(html.includes("Vote Share in Reporting Counties"));
  assert.ok(html.includes("fixture-source"));
  assert.equal(html.match(/data-tour="chart-caveat-gate"/g)?.length, 3);
});

test("blocked charts cannot be acknowledged and acknowledged limits remain visible", () => {
  const render = (rowCount, acknowledged) => renderToStaticMarkup(createElement(GatedChart, {
    acknowledged, onAcknowledge: () => {}, children: "Plot",
    diagnostic: staticChartDiagnostic({
      acknowledgementKey: "fixture", title: "Example", summary: "Source limitation", issues: ["Partial"], rowCount,
    }),
  }));
  assert.ok(render(0, false).includes("This chart cannot be evaluated yet"));
  assert.ok(!render(0, false).includes("I acknowledge these limits"));
  assert.ok(render(1, false).includes("I acknowledge these limits"));
  assert.ok(!render(1, true).includes("is-gated"));
  assert.ok(render(1, true).includes("Source limitation"));
});

test("release cards distinguish a pending correction from an earlier certified version", async () => {
  const { default: Page } = await import("../../src/app/elections/2026/page.tsx");
  const { publicMidtermReleases } = await import("../../src/lib/public-midterm-releases.ts");
  const { readMidtermReleases, midtermEvent } = await import("../../src/lib/midterm-releases.ts");
  const original = publicMidtermReleases.slice();
  const time = "2026-11-09T08:30:00.000Z";
  const certified = {
    id: "canvass", state: "WI", contestId: "test", contestTitle: "Fixture", reportingGrain: "county",
    certificationStatus: "certified", statusSourceUrl: "https://example.org/status", statusCheckedAt: time,
    certificationEvidenceUrl: "https://example.org/document", coverageNote: "For testing", publishedAt: time,
    supersedes: null, correctionNote: null, publicationEligible: true, sourceRevisions: [{
      authority: "Example", sourceId: "example", sourceUrl: "https://example.org/results",
      sourceUpdatedAt: null, retrievedAt: time, sourceSha256: "c".repeat(64), parser: "test",
    }],
  };
  const correction = {
    ...certified, id: "update", publishedAt: "2026-11-10T09:15:00.000Z", correctionNote: "Updated export",
    supersedes: certified.id, certificationStatus: "unofficial", certificationEvidenceUrl: null,
  };
  const releases = readMidtermReleases({ eventId: midtermEvent.id, releases: [certified, correction] });
  try {
    publicMidtermReleases.splice(0, original.length, ...releases.toReversed());
    const html = renderToStaticMarkup(createElement(Page));
    const [current, previous] = html.split('id="release-update"')[1].split('id="release-canvass"');
    assert.match(current, /Latest release.*Corrected.*unofficial.*Updated export/);
    assert.match(current, /href="#release-canvass"/);
    assert.match(current, /SHA-256: c{64}/);
    assert.match(current, /2026-11-09 08:30:00 UTC/);
    assert.doesNotMatch(current, /Certification record/);
    assert.match(previous, /Superseded.*certified.*https:\/\/example.org\/document/);
    assert.match(current, /Release metadata only/);
    assert.doesNotMatch(html, /data-release-results/);
  } finally {
    publicMidtermReleases.splice(0, publicMidtermReleases.length, ...original);
  }
});

test("reported votes keep the matching prior totals, source, correction and coverage together", async () => {
  const { default: Page } = await import("../../src/app/elections/2026/page.tsx");
  const { publicMidtermReleases } = await import("../../src/lib/public-midterm-releases.ts");
  const { fixtureReports } = await import("../fixtures/midterm-results.ts");
  const [first, updated] = fixtureReports();
  const original = publicMidtermReleases.slice();
  const render = () => renderToStaticMarkup(createElement(Page));
  try {
    publicMidtermReleases.splice(0, original.length, updated, first);
    const [latest, earlier] = render().split('id="release-fixture-canvass"');
    assert.match(latest, /Corrected.*unofficial.*Revised Example North export/);
    assert.match(latest, /2 of 2 reporting units included/);
    assert.match(latest, /Total votes<\/th><td>100<\/td><td>103<\/td><td>\+3/);
    assert.match(latest, /Choice A<\/th><td>70<\/td><td>68<\/td><td>-2/);
    assert.match(latest, /2026-11-13 08:30:00 UTC.*Retrieved.*2026-11-14 08:30:00 UTC.*SHA-256: b{64}/);
    assert.doesNotMatch(latest, /Certification record/);
    assert.match(earlier, /Total votes<\/th><td>100<\/td><\/tr>/);
    assert.match(earlier, /Certification record.*Not recorded.*SHA-256: a{64}/);
    updated.results.expectedUnits = 3;
    assert.match(render(), /Partial coverage.*Reporting coverage changed/);
    assert.doesNotMatch(render(), /<th scope="col">Change/);
    delete first.results;
    assert.match(render(), /previous release has no published vote counts/);
  } finally {
    publicMidtermReleases.splice(0, publicMidtermReleases.length, ...original);
  }
});
