import { hasReportedMargin, resultWinnerLabel } from "../../lib/result-row-summary";
import { ArrowDownAZ, ArrowUpDown, ExternalLink, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Eli5 } from "../eli5";
import { formatIndicatorScopeSummary, presentIndicatorScope, summarizeIndicatorScopes } from "@/lib/indicator-presentation";
import type { AnalysisIndicator, ResultRow, ReviewRowSummary, SourceSummary } from "@/lib/types";
import {
  type SortKey,
  normalizeName,
  outcomeText,
  isDemocraticWinner,
  isRepublicanWinner,
  filterResults,
} from "./table-model";
import { reviewRowIsVoteShareOnly, possibleFlagBenefit } from "./review-direction";

type TableProps = {
  selectedState: string;
  countyLabel: string;
  yearCandidates: { dem: string; rep: string };
  results: ResultRow[];
  reviewRows: ReviewRowSummary[];
  indicatorsEvaluated: boolean;
  indicatorsForRow: (row: ResultRow) => AnalysisIndicator[];
  sourceById: Map<string, SourceSummary>;
  selectedMapName: string | null;
  pinnedMapName: string | null;
  pinnedMapResult?: ResultRow;
  pinnedMapIndicators: AnalysisIndicator[];
  inspectJurisdiction: (name: string, tag?: string | null) => void;
  clearPinnedJurisdiction: () => void;
  showSharing: () => void;
};

export function ResultsTable({
  selectedState, countyLabel, yearCandidates, results, reviewRows, indicatorsEvaluated, indicatorsForRow,
  sourceById, selectedMapName, pinnedMapName, pinnedMapResult, pinnedMapIndicators, inspectJurisdiction,
  clearPinnedJurisdiction, showSharing,
}: TableProps) {
  const [query, setQuery] = useState("");
  const [showFlaggedOnly, setShowFlaggedOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("jurisdiction");
  const voteShareReviewByJurisdiction = useMemo(() => {
    const map = new Set<string>();
    for (const row of reviewRows) {
      if (reviewRowIsVoteShareOnly(row)) {
        map.add(row.jurisdictionCode);
      }
    }
    return map;
  }, [reviewRows]);

  const voteShareReviewByName = useMemo(() => {
    const map = new Set<string>();
    for (const row of reviewRows) {
      if (reviewRowIsVoteShareOnly(row)) {
        map.add(normalizeName(row.jurisdictionName));
      }
    }
    return map;
  }, [reviewRows]);

  const pinnedMapIndicatorSummary = summarizeIndicatorScopes(pinnedMapIndicators);
  const pinnedSource = pinnedMapResult ? sourceById.get(pinnedMapResult.sourceId) : undefined;
  const selectedSourceUrl = (sourceId: string) => sourceById.get(sourceId)?.sourceUrl;
  const visibleResults = useMemo(
    () => filterResults(results, indicatorsForRow, query, indicatorsEvaluated && showFlaggedOnly, sortKey),
    [results, indicatorsForRow, query, indicatorsEvaluated, showFlaggedOnly, sortKey],
  );

  return (
    <section className="panel" id="workspace-results" tabIndex={-1} aria-label={`${selectedState} county results table`}>
      <div className="panel-header">
        <div>
          <h2>{countyLabel} Results</h2>
          <span>{visibleResults.length} visible reporting jurisdictions</span>
        </div>
        <div className="header-actions">
          <Eli5>
            This table is the spreadsheet version of the map. Each row is one jurisdiction, and sorting or filtering
            helps find the biggest margins, highest vote totals, or places with advisory flags.
          </Eli5>
          <span className="status-pill">
            <ArrowUpDown aria-hidden size={14} />
            Sort
          </span>
        </div>
      </div>
      {results.length > 0 ? (
        <>
          <div className="table-tools">
            <label className="table-search" htmlFor="result-search">
              <Search aria-hidden size={16} />
              <input
                autoComplete="off"
                id="result-search"
                onChange={(event) => setQuery(event.target.value)}
                placeholder={`Filter ${countyLabel.toLowerCase()} results`}
                type="search"
                value={query}
              />
            </label>
            <label className="sort-select-label" htmlFor="result-sort">
              <ArrowDownAZ aria-hidden size={16} />
              <select
                aria-label="Sort results"
                className="sort-select"
                id="result-sort"
                onChange={(event) => setSortKey(event.target.value as SortKey)}
                value={sortKey}
              >
                <option value="jurisdiction">Jurisdiction A-Z</option>
                <option value="margin">Margin (high to low)</option>
                <option value="total">Total votes (high to low)</option>
                <option value="winner">Winner A-Z</option>
              </select>
            </label>
            <label className="toggle-label" htmlFor="flagged-only">
              <input
                checked={indicatorsEvaluated && showFlaggedOnly}
                disabled={!indicatorsEvaluated}
                id="flagged-only"
                onChange={(event) => setShowFlaggedOnly(event.target.checked)}
                type="checkbox"
              />
              Flagged only
            </label>
          </div>
          <details className="review-direction-notice">
            <summary>About the directional review column</summary>
            <div className="review-direction-notice-body">
              <p>
                The column below is not a finding that interference occurred, and it does not prove that any candidate
                actually received extra votes. It is a rough advisory screen from the loaded review indicators. For
                down-ballot comparison flags, the app compares same-party presidential votes against a comparison race
                such as U.S. Senate or Governor, then labels the direction with the larger relative gap. Governor-only
                comparisons are marked low confidence because they can mostly reflect ordinary race-specific ticket
                splitting. When the comparison is U.S. House, the column names presidential-over-House dropoff direction
                instead of candidate benefit because House races are district- and candidate-specific controls.
              </p>
              <p>
                That direction can be affected by split-ticket voting, incumbency, local candidate strength, undervotes,
                uncontested races, one-sided comparison races, reporting-unit definitions, missing comparison rows, or ordinary political geography.
                Treat it as "if this pattern needs review, this is the side the math points toward," not as a causal claim
                or a conclusion.
              </p>
            </div>
          </details>
          {pinnedMapName && pinnedMapResult && (
            <div className="selected-result-callout" role="status">
              <div>
                <span className="section-label">Selected From Map</span>
                <strong>{pinnedMapName}</strong>
                <span>
                  {outcomeText(pinnedMapResult, "votes")} · {pinnedMapResult.totalVotes.toLocaleString()} total votes
                </span>
              </div>
              <div className="selected-result-actions">
                <span>{indicatorsEvaluated ? formatIndicatorScopeSummary(pinnedMapIndicatorSummary) : "Not evaluated"}</span>
                <a href="#selected-result-sharing" onClick={showSharing}>Cite or share</a>
                {pinnedSource?.sourceUrl && (
                  <a data-action-link="source" href={pinnedSource.sourceUrl} rel="noreferrer" target="_blank">
                    <ExternalLink aria-hidden size={14} />
                    Source
                  </a>
                )}
                <button aria-label="Clear selected county" onClick={clearPinnedJurisdiction} type="button">
                  <X aria-hidden size={15} />
                </button>
              </div>
            </div>
          )}
          <div className="table-wrap" data-tour="results-table">
            <table>
              <thead>
                <tr>
                  <th>Jurisdiction</th>
                  <th>Indicators / scope</th>
                  <th>Directional screen</th>
                  <th>Winner</th>
                  <th>{yearCandidates.dem}</th>
                  <th>{yearCandidates.rep}</th>
                  <th>Total</th>
                  <th>Margin</th>
                  <th>Source</th>
                  <th>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {visibleResults.map((row) => {
                  const isPinnedRow = pinnedMapName && normalizeName(row.jurisdictionName) === normalizeName(pinnedMapName);
                  const isPreviewRow =
                    !isPinnedRow && selectedMapName && normalizeName(row.jurisdictionName) === normalizeName(selectedMapName);
                  const rowIndicators = indicatorsForRow(row);
                  const hasVoteShareReviewRows =
                    voteShareReviewByJurisdiction.has(row.jurisdictionCode) ||
                    voteShareReviewByName.has(normalizeName(row.jurisdictionName));
                  const benefit = indicatorsEvaluated
                    ? possibleFlagBenefit(rowIndicators, row, hasVoteShareReviewRows)
                    : {
                        label: "Not evaluated",
                        title: "Same-grain comparison rows are not loaded for this state-year, so advisory indicators were not calculated.",
                      };
                  const rowClassName = [
                    "clickable-row",
                    isPinnedRow ? "selected-row" : isPreviewRow ? "preview-row" : null,
                  ]
                    .filter(Boolean)
                    .join(" ");
                  const handleRowInspect = (target: EventTarget | null) => {
                    if (target instanceof HTMLElement && target.closest("a, button, input, select, textarea")) {
                      return;
                    }

                    inspectJurisdiction(row.jurisdictionName, row.level === "county" ? row.jurisdictionTag : null);
                  };

                  return (
                  <tr
                    aria-label={`Inspect ${row.jurisdictionName}`}
                    data-crm-jurisdiction={row.jurisdictionCode}
                    data-crm-jurisdiction-tag={row.jurisdictionTag ?? ""}
                    className={rowClassName}
                    key={row.jurisdictionCode}
                    onClick={(event) => handleRowInspect(event.target)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") {
                        return;
                      }

                      if (event.target instanceof HTMLElement && event.target.closest("a, button, input, select, textarea")) {
                        return;
                      }

                      event.preventDefault();
                      inspectJurisdiction(row.jurisdictionName, row.level === "county" ? row.jurisdictionTag : null);
                    }}
                    tabIndex={0}
                    title={`Inspect ${row.jurisdictionName}`}
                  >
                    <td data-crm-field="jurisdictionName">{row.jurisdictionName}</td>
                    <td>
                      {rowIndicators.length > 0 ? (
                        <div className="indicator-stack">
                          {rowIndicators.map((indicator) => {
                            const scope = presentIndicatorScope(indicator);
                            return (
                              <span
                                className="indicator-table-entry"
                                key={indicator.id}
                                title={`${scope.label}. ${indicator.detail}`}
                              >
                                <span className="indicator-pill">! {indicator.label}</span>
                                <small className="indicator-scope-inline">{scope.label}</small>
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                                                  <span
                          className="no-indicator"
                          title={indicatorsEvaluated ? "No advisory flag crossed a threshold." : "Advisory indicators not evaluated for this state-year."}
                        >
                          {indicatorsEvaluated ? "0" : "Not evaluated"}
                        </span>
                      )}
                    </td>
                    <td className="benefit-cell" title={benefit.title}>{benefit.label}</td>
                    <td data-crm-field="winner" className={isDemocraticWinner(row.winner) ? "winner-harris" : isRepublicanWinner(row.winner) ? "winner-trump" : undefined}>
                      {resultWinnerLabel(row) || "Winner unavailable"}
                    </td>
                    <td data-crm-field="demVotes" className="mono">{row.votes[yearCandidates.dem]?.toLocaleString() ?? "Unavailable"}</td>
                    <td data-crm-field="repVotes" className="mono">{row.votes[yearCandidates.rep]?.toLocaleString() ?? "Unavailable"}</td>
                    <td data-crm-field="totalVotes" className="mono">{row.totalVotes.toLocaleString()}</td>
                    <td data-crm-field="margin" className="mono">
                      {!hasReportedMargin(row) ? "Unavailable"
                        : `${row.marginVotes.toLocaleString()} (${row.marginPct.toFixed(2)}%)`}
                    </td>
                    <td className="mono">
                      {selectedSourceUrl(row.sourceId) ? (
                        <a data-action-link="source" className="table-source-link" href={selectedSourceUrl(row.sourceId)} rel="noreferrer" target="_blank">
                          {row.sourceId}
                        </a>
                      ) : (
                        row.sourceId
                      )}
                    </td>
                    <td className="mono">
                      <button
                        className="table-link-button"
                        onClick={() => inspectJurisdiction(row.jurisdictionName, row.level === "county" ? row.jurisdictionTag : null)}
                        type="button"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="empty-panel" data-tour="results-table">
          <strong>No certified result rows loaded for {selectedState}</strong>
          <span>
            Advisory flags and directional screening require certified result rows plus review indicators. Turnout
            and equipment context may still be available in Data & Sources.
          </span>
        </div>
      )}
    </section>
  );
}
