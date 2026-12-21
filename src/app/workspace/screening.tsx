import type { Dispatch, SetStateAction } from "react";
import { Download, MapIcon, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { Eli5 } from "../eli5";
import type { ImportRunSummary, ReviewRowSummary } from "@/lib/types";
import { formatSignedPct, buildTicketSplitSummary } from "./review";
import { normalizePct } from "./format";
import {
  linearRegression,
  clamp,
  buildVoteShareScatterDiagnostic,
  buildDropoffDiagnostic,
  dropoffHistogram,
} from "./diagnostics";
import { ChartQualityNotice, ChartGate } from "./quality";
import { downloadSvgElement } from "./downloads";

export type ScreeningGraphType = "voteShareScatter" | "dropoffHistogram";

type ScreeningProps = {
  reviewRows: ReviewRowSummary[];
  selectedReviewRows: ReviewRowSummary[];
  importRuns: ImportRunSummary[];
  resultCount: number;
  selectedStateCode: string;
  stateName: string;
  selectedReviewJurisdictionName: string;
  reviewJurisdictionOptions: { jurisdictionCode: string; jurisdictionName: string; rows: number }[];
  reviewGraphCoverageIsPartial: boolean;
  screeningJurisdiction: string;
  setScreeningJurisdiction: (value: string) => void;
  enabledScreeningGraphs: ScreeningGraphType[];
  setEnabledScreeningGraphs: Dispatch<SetStateAction<ScreeningGraphType[]>>;
  acknowledgedChartKeys: string[];
  acknowledgeChart: (key: string) => void;
};

export function ReviewScreening({
  reviewRows, selectedReviewRows, importRuns, resultCount, selectedStateCode, stateName,
  selectedReviewJurisdictionName, reviewJurisdictionOptions, reviewGraphCoverageIsPartial,
  screeningJurisdiction, setScreeningJurisdiction, enabledScreeningGraphs, setEnabledScreeningGraphs,
  acknowledgedChartKeys, acknowledgeChart,
}: ScreeningProps) {
  const screeningGraphOptions: Array<{ key: ScreeningGraphType; label: string }> = [
    { key: "voteShareScatter", label: "Vote-Share Scatterplot" },
    { key: "dropoffHistogram", label: "Drop-Off Histogram" },
  ];
  const scatterRows = selectedReviewRows.filter(
    (row) =>
      (row.harrisVotes ?? 0) > 0 &&
      (row.trumpVotes ?? 0) > 0 &&
      normalizePct(row.harrisShare) !== null &&
      normalizePct(row.trumpShare) !== null,
  );
  const scatterMaxVotes = Math.max(
    1,
    ...scatterRows.flatMap((row) => [row.harrisVotes ?? 0, row.trumpVotes ?? 0]),
  );
  const harrisScatterPoints = scatterRows.map((row) => ({
    id: row.id,
    label: row.localUnit,
    votes: row.harrisVotes ?? 0,
    x: row.harrisVotes ?? 0,
    y: normalizePct(row.harrisShare) ?? 0,
  }));
  const trumpScatterPoints = scatterRows.map((row) => ({
    id: row.id,
    label: row.localUnit,
    votes: row.trumpVotes ?? 0,
    x: row.trumpVotes ?? 0,
    y: normalizePct(row.trumpShare) ?? 0,
  }));
  const harrisTrend = linearRegression(harrisScatterPoints);
  const trumpTrend = linearRegression(trumpScatterPoints);
  const scatterDiagnostic = buildVoteShareScatterDiagnostic({
    importRuns,
    jurisdictionName: selectedReviewJurisdictionName,
    resultJurisdictions: resultCount,
    reviewJurisdictions: reviewJurisdictionOptions.length,
    rows: selectedReviewRows,
    scatterRows,
    stateCode: selectedStateCode,
  });
  const dropoffDiagnostic = buildDropoffDiagnostic({
    importRuns,
    jurisdictionName: selectedReviewJurisdictionName,
    resultJurisdictions: resultCount,
    reviewJurisdictions: reviewJurisdictionOptions.length,
    rows: selectedReviewRows,
    stateCode: selectedStateCode,
  });
  const statewideTicketSplitSummary = useMemo(() => buildTicketSplitSummary(reviewRows), [reviewRows]);
  const selectedTicketSplitSummary = useMemo(() => buildTicketSplitSummary(selectedReviewRows), [selectedReviewRows]);
  const ticketSplitComparisonLabel = statewideTicketSplitSummary.comparisonContests.length
    ? statewideTicketSplitSummary.comparisonContests.join(" - ")
    : "No comparison contest loaded";
  const reviewElectionYearLabel = reviewRows[0]?.electionYear ?? "selected election";
  const scatterAcknowledged = acknowledgedChartKeys.includes(scatterDiagnostic.acknowledgementKey);
  const dropoffAcknowledged = acknowledgedChartKeys.includes(dropoffDiagnostic.acknowledgementKey);
  const { dropoffBuckets, maxDropoffBucket } = dropoffHistogram(selectedReviewRows);
  const screeningSlug = `${selectedStateCode.toLowerCase()}-${screeningJurisdiction.toLowerCase() || "review"}`;
  const scatterSvgId = `${screeningSlug}-vote-share-scatter`;
  const dropoffSvgId = `${screeningSlug}-dropoff-histogram`;
  const scatterX = (votes: number) => 52 + (votes / scatterMaxVotes) * 438;
  const scatterY = (share: number) => 246 - (share / 100) * 210;
  const trendY = (trend: { intercept: number; slope: number } | null, x: number) =>
    trend ? scatterY(clamp(trend.intercept + trend.slope * x, 0, 100)) : null;

  return (
      <section className="review-view-panel" data-tour="review-screening-view" aria-label="Screening charts">
    {reviewRows.length ? (
      <section className="screening-section" aria-label="Statistical screening graphs">
        <div className="screening-toolbar">
          <label className="sort-select-label" htmlFor="screening-jurisdiction">
            <MapIcon aria-hidden size={16} />
            <select
              className="sort-select"
              id="screening-jurisdiction"
              onChange={(event) => setScreeningJurisdiction(event.target.value)}
              value={screeningJurisdiction}
            >
              {reviewJurisdictionOptions.map((option) => (
                <option key={option.jurisdictionCode} value={option.jurisdictionCode}>
                  {option.jurisdictionName} ({option.rows} rows)
                </option>
              ))}
            </select>
          </label>
          <div className="history-controls graph-controls compact-controls" aria-label="Screening graph toggles">
            <span>Show screening graphs</span>
            {screeningGraphOptions.map((option) => (
              <label key={option.key}>
                <input
                  checked={enabledScreeningGraphs.includes(option.key)}
                  onChange={(event) => {
                    setEnabledScreeningGraphs((graphs) =>
                      event.target.checked
                        ? [...graphs, option.key]
                        : graphs.filter((entry) => entry !== option.key),
                    );
                  }}
                  type="checkbox"
                />
                {option.label}
              </label>
            ))}
          </div>
        </div>
        {reviewGraphCoverageIsPartial && (
          <div className="data-warning strong-warning" role="status">
            <TriangleAlert aria-hidden size={18} />
            <div>
              <strong>Partial screening data</strong>
              <span>
                These graphs cover {reviewJurisdictionOptions.length.toLocaleString()} of{" "}
                {resultCount.toLocaleString()} result jurisdictions with local review rows. Use them as
                advisory screening views, not statewide precinct coverage.
              </span>
            </div>
          </div>
        )}

        <div className="ticket-split-panel" data-tour="ticket-splitting">
          <div>
            <span className="section-label">Ticket-Splitting Proxy</span>
            <strong>President vs comparison contest</strong>
            <p>
              This summarizes the loaded same-row drop-off values for {stateName} {reviewElectionYearLabel}.
              Positive values mean the presidential candidate ran ahead of the same-party comparison candidate in the
              loaded review rows.
            </p>
          </div>
          {statewideTicketSplitSummary.rowCount > 0 ? (
            <>
              <div className="export-summary-grid ticket-split-summary">
                <article>
                  <span>Comparison contest</span>
                  <strong>{ticketSplitComparisonLabel}</strong>
                </article>
                <article>
                  <span>Rows with values</span>
                  <strong>{statewideTicketSplitSummary.rowCount.toLocaleString()}</strong>
                </article>
                <article>
                  <span>State avg DEM gap</span>
                  <strong>{formatSignedPct(statewideTicketSplitSummary.averageDemDropoff)}</strong>
                </article>
                <article>
                  <span>State avg REP gap</span>
                  <strong>{formatSignedPct(statewideTicketSplitSummary.averageRepDropoff)}</strong>
                </article>
                <article>
                  <span>DEM ahead rows</span>
                  <strong>{statewideTicketSplitSummary.demAheadRows.toLocaleString()}</strong>
                </article>
                <article>
                  <span>REP ahead rows</span>
                  <strong>{statewideTicketSplitSummary.repAheadRows.toLocaleString()}</strong>
                </article>
                <article>
                  <span>
                    {">= "}
                    {statewideTicketSplitSummary.thresholdPct}
                    {"% local gap"}
                  </span>
                  <strong>{statewideTicketSplitSummary.materialRows.toLocaleString()}</strong>
                </article>
                <article>
                  <span>Selected area avg</span>
                  <strong>
                    D {formatSignedPct(selectedTicketSplitSummary.averageDemDropoff)} / R{" "}
                    {formatSignedPct(selectedTicketSplitSummary.averageRepDropoff)}
                  </strong>
                </article>
              </div>
              {statewideTicketSplitSummary.breakdown.length > 1 && (
                <>
                  <p className="planner-note">Averages are shown separately for each contest, election and reporting level.</p>
                  <ul>
                    {statewideTicketSplitSummary.breakdown.map(group => (
                      <li key={group.key}>
                        {group.year} · {group.contest} · {group.level.replaceAll("_", " ")} ({group.count.toLocaleString()} rows):
                        {" "}D {formatSignedPct(group.averageDemDropoff)} / R {formatSignedPct(group.averageRepDropoff)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className="planner-note">
                {reviewRows.length > statewideTicketSplitSummary.rowCount && (
                  <>{(reviewRows.length - statewideTicketSplitSummary.rowCount).toLocaleString()} rows excluded: incomplete or non-comparable contest data.{" "}</>
                )}
                This is not ballot-level ticket-splitting. It is a comparison-contest proxy built from the same
                review rows that feed the drop-off histogram and CSV export.
              </p>
            </>
          ) : (
            <p className="planner-note">
              No comparable contest has both same-row gap values for this state and election, so the ticket-splitting
              proxy is unavailable until review rows include presidential and comparison-contest values.
            </p>
          )}
        </div>

        <div className="screening-grid" data-tour="screening-grid">
          {enabledScreeningGraphs.includes("voteShareScatter") && (
            <article className="screening-card" data-tour="review-scatter">
              <div className="screening-card-head">
                <div>
                  <span>Statistical Screening Graph</span>
                  <strong>Vote-Share by Vote-Count Scatterplot</strong>
                  <small>
                    {selectedReviewJurisdictionName}: {scatterRows.length} local rows
                  </small>
                </div>
                <button
                  className="secondary-button"
                  disabled={scatterDiagnostic.status !== "ready" && !scatterAcknowledged}
                  onClick={() => downloadSvgElement(scatterSvgId, `${screeningSlug}-vote-share-scatter.svg`)}
                  type="button"
                >
                  <Download aria-hidden size={15} />
                  Download SVG
                </button>
                <Eli5>
                  Imagine lining up jars by how many marbles are inside, then marking what share of each jar is
                  blue or red. This chart asks whether bigger local rows lean differently than smaller rows.
                </Eli5>
              </div>
              <ChartQualityNotice diagnostic={scatterDiagnostic} />
              <div
                className={`screening-chart-shell ${
                  scatterDiagnostic.status !== "ready" && !scatterAcknowledged ? "is-gated" : ""
                }`}
              >
                <div className="screening-chart-frame">
                  <svg
                    aria-hidden={scatterDiagnostic.status !== "ready" && !scatterAcknowledged}
                    aria-label={`${selectedReviewJurisdictionName} vote-share by vote-count scatterplot`}
                    id={scatterSvgId}
                    role="img"
                    viewBox="0 0 560 300"
                  >
                    <rect className="screening-svg-bg" height="300" width="560" />
                    {[0, 25, 50, 75, 100].map((share) => (
                      <g key={share}>
                        <line className="screening-gridline" x1="52" x2="490" y1={scatterY(share)} y2={scatterY(share)} />
                        <text className="screening-axis-label" x="22" y={scatterY(share) + 4}>
                          {share}%
                        </text>
                      </g>
                    ))}
                    {[0, 0.5, 1].map((ratio) => (
                      <g key={ratio}>
                        <line
                          className="screening-gridline"
                          x1={52 + ratio * 438}
                          x2={52 + ratio * 438}
                          y1="36"
                          y2="246"
                        />
                        <text className="screening-axis-label" x={42 + ratio * 438} y="274">
                          {Math.round(scatterMaxVotes * ratio).toLocaleString()}
                        </text>
                      </g>
                    ))}
                    <text className="screening-title" x="52" y="24">
                      {selectedReviewJurisdictionName}: local vote-share chart
                    </text>
                    <text className="screening-axis-title centered" x="271" y="286">
                      Candidate votes in local row
                    </text>
                    <text className="screening-axis-title vertical" transform="translate(14 186) rotate(-90)">
                      Candidate vote share
                    </text>
                    {harrisScatterPoints.map((point) => (
                      <circle
                        className="screening-dot dem"
                        cx={scatterX(point.x)}
                        cy={scatterY(point.y)}
                        key={`harris-${point.id}`}
                        r="3"
                      >
                        <title>
                          {`${point.label}: Harris ${point.votes.toLocaleString()} votes, ${point.y.toFixed(2)}%`}
                        </title>
                      </circle>
                    ))}
                    {trumpScatterPoints.map((point) => (
                      <circle
                        className="screening-dot rep"
                        cx={scatterX(point.x)}
                        cy={scatterY(point.y)}
                        key={`trump-${point.id}`}
                        r="3"
                      >
                        <title>
                          {`${point.label}: Trump ${point.votes.toLocaleString()} votes, ${point.y.toFixed(2)}%`}
                        </title>
                      </circle>
                    ))}
                    {harrisTrend && trendY(harrisTrend, 0) !== null && trendY(harrisTrend, scatterMaxVotes) !== null && (
                      <line
                        className="screening-trend dem"
                        x1={scatterX(0)}
                        x2={scatterX(scatterMaxVotes)}
                        y1={trendY(harrisTrend, 0) ?? 0}
                        y2={trendY(harrisTrend, scatterMaxVotes) ?? 0}
                      />
                    )}
                    {trumpTrend && trendY(trumpTrend, 0) !== null && trendY(trumpTrend, scatterMaxVotes) !== null && (
                      <line
                        className="screening-trend rep"
                        x1={scatterX(0)}
                        x2={scatterX(scatterMaxVotes)}
                        y1={trendY(trumpTrend, 0) ?? 0}
                        y2={trendY(trumpTrend, scatterMaxVotes) ?? 0}
                      />
                    )}
                    <g className="screening-legend">
                      <circle className="screening-dot rep" cx="430" cy="24" r="4" />
                      <text x="440" y="28">Trump</text>
                      <circle className="screening-dot dem" cx="486" cy="24" r="4" />
                      <text x="496" y="28">Harris</text>
                    </g>
                  </svg>
                </div>
                <ChartGate
                  acknowledged={scatterAcknowledged}
                  diagnostic={scatterDiagnostic}
                  onAcknowledge={() => acknowledgeChart(scatterDiagnostic.acknowledgementKey)}
                />
              </div>
              <details className="how-to-read">
                <summary>How to read this</summary>
                <p>
                  Each dot is one local result row. Left-to-right shows how many votes a candidate received in
                  that row; up-and-down shows that candidate&apos;s share of the same row.
                </p>
                <p>
                  The trend lines help show whether larger local rows lean differently than smaller ones. A flag
                  means &quot;look closer,&quot; not proof that something happened.
                </p>
              </details>
            </article>
          )}

          {enabledScreeningGraphs.includes("dropoffHistogram") && (
            <article className="screening-card" data-tour="review-dropoff">
              <div className="screening-card-head">
                <div>
                  <span>Statistical Screening Graph</span>
                  <strong>Presidential-Versus-Comparison Drop-Off Histogram</strong>
                  <small>
                    {selectedReviewJurisdictionName}: DEM and REP local drop-off rates
                  </small>
                </div>
                <button
                  className="secondary-button"
                  disabled={dropoffDiagnostic.status !== "ready" && !dropoffAcknowledged}
                  onClick={() => downloadSvgElement(dropoffSvgId, `${screeningSlug}-dropoff-histogram.svg`)}
                  type="button"
                >
                  <Download aria-hidden size={15} />
                  Download SVG
                </button>
                <Eli5>
                  Imagine comparing two receipts from the same store trip. If one item is much larger or smaller
                  than expected across many receipts, the bars show where those differences pile up.
                </Eli5>
              </div>
              <ChartQualityNotice diagnostic={dropoffDiagnostic} />
              <div
                className={`screening-chart-shell ${
                  dropoffDiagnostic.status !== "ready" && !dropoffAcknowledged ? "is-gated" : ""
                }`}
              >
                <div className="screening-chart-frame">
                  <svg
                    aria-hidden={dropoffDiagnostic.status !== "ready" && !dropoffAcknowledged}
                    aria-label={`${selectedReviewJurisdictionName} presidential versus comparison drop-off histogram`}
                    id={dropoffSvgId}
                    role="img"
                    viewBox="0 0 560 300"
                  >
                    <rect className="screening-svg-bg" height="300" width="560" />
                    {[0, 0.5, 1].map((ratio) => (
                      <g key={ratio}>
                        <line
                          className="screening-gridline"
                          x1="52"
                          x2="506"
                          y1={246 - ratio * 210}
                          y2={246 - ratio * 210}
                        />
                        <text className="screening-axis-label" x="26" y={250 - ratio * 210}>
                          {Math.round(maxDropoffBucket * ratio)}
                        </text>
                      </g>
                    ))}
                    <line className="screening-midline" x1="279" x2="279" y1="36" y2="246" />
                    <text className="screening-title" x="52" y="24">
                      {selectedReviewJurisdictionName}: President vs comparison drop-off rates
                    </text>
                    <text className="screening-axis-title centered" x="279" y="284">
                      <tspan x="279" dy="0">Presidential votes minus comparison votes</tspan>
                      <tspan x="279" dy="12">as % of presidential votes</tspan>
                    </text>
                    <text className="screening-axis-title vertical" transform="translate(14 172) rotate(-90)">
                      Local row count
                    </text>
                    {dropoffBuckets.map((bucket, index) => {
                      const x = 58 + index * 34;
                      const demHeight = (bucket.dem / maxDropoffBucket) * 196;
                      const repHeight = (bucket.rep / maxDropoffBucket) * 196;
                      return (
                        <g key={bucket.label}>
                          <rect
                            className="screening-bar dem"
                            height={Math.max(1, demHeight)}
                            width="12"
                            x={x}
                            y={246 - demHeight}
                          >
                            <title>
                              {`DEM ${bucket.label}: ${bucket.dem} local rows`}
                            </title>
                          </rect>
                          <rect
                            className="screening-bar rep"
                            height={Math.max(1, repHeight)}
                            width="12"
                            x={x + 14}
                            y={246 - repHeight}
                          >
                            <title>
                              {`REP ${bucket.label}: ${bucket.rep} local rows`}
                            </title>
                          </rect>
                        </g>
                      );
                    })}
                    <text className="screening-axis-label" x="48" y="274">-30%</text>
                    <text className="screening-axis-label" x="270" y="274">0%</text>
                    <text className="screening-axis-label" x="482" y="274">+30%</text>
                    <g className="screening-legend">
                      <rect className="screening-bar dem" height="10" width="10" x="430" y="16" />
                      <text x="444" y="25">DEM</text>
                      <rect className="screening-bar rep" height="10" width="10" x="486" y="16" />
                      <text x="500" y="25">REP</text>
                    </g>
                  </svg>
                </div>
                <ChartGate
                  acknowledged={dropoffAcknowledged}
                  diagnostic={dropoffDiagnostic}
                  onAcknowledge={() => acknowledgeChart(dropoffDiagnostic.acknowledgementKey)}
                />
              </div>
              <details className="how-to-read">
                <summary>How to read this</summary>
                <p>
                  This compares presidential votes with a same-party comparison contest in the same local row.
                  Bars near zero mean the two contests moved similarly in that place.
                </p>
                <p>
                  Bars far left or right show larger drop-off differences. Normal split-ticket voting can cause
                  differences; the chart helps show whether those differences cluster oddly.
                </p>
              </details>
            </article>
          )}
        </div>
      </section>
    ) : (
      <div className="empty-state compact">
        <strong>No statistical screening rows loaded for {stateName}</strong>
        <span>These graphs need reviewCharts.metadata.rows from the legacy bundle.</span>
      </div>
    )}
      </section>
  );
}
