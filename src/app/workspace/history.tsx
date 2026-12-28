import { TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Eli5 } from "../eli5";
import { historicalCountyTrends as countyTrends } from "@/lib/historical-series";
import { staticChartDiagnostic } from "./diagnostics";
import { GatedChart } from "./quality";
import type { HistoricalGraphType, Selection } from "./history-selection";

const historicalGraphOptions: Array<{ key: HistoricalGraphType; label: string }> = [
  { key: "share", label: "Vote Share" },
  { key: "margin", label: "Margin Trend" },
  { key: "movement", label: "County Movement" },
  { key: "klimek", label: "Klimek Fingerprints" },
  { key: "shpilkin", label: "Shpilkin Diagnostics" },
];

export function HistorySummary({ selection }: { selection: Selection }) {
  const {
    historicalYears, visibleHistoricalYearSet, setEnabledHistoricalYears,
    enabledHistoricalGraphs, setEnabledHistoricalGraphs, filteredHistoricalSummaries,
  } = selection;
  return (
    <>
      <div className="history-controls" aria-label="Historical year toggles">
        <span>Show years</span>
        {historicalYears.map((year) => (
          <label key={year}>
            <input
              checked={visibleHistoricalYearSet.has(year)}
              onChange={(event) => {
                setEnabledHistoricalYears((years) =>
                  event.target.checked ? [...years, year].sort() : years.filter((entry) => entry !== year),
                );
              }}
              type="checkbox"
            />
            {year}
          </label>
        ))}
      </div>
      <div className="history-controls graph-controls" aria-label="Historical graph toggles">
        <span>Show graphs</span>
        {historicalGraphOptions.map((option) => (
          <label key={option.key}>
            <input
              checked={enabledHistoricalGraphs.includes(option.key)}
              onChange={(event) => {
                setEnabledHistoricalGraphs((graphs) =>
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
      <div className="history-summary-grid">
        {filteredHistoricalSummaries.map((summary) => (
          <article key={summary.year}>
            <span>{summary.year} President</span>
            <strong>{summary.winner}</strong>
            <dl>
              <div>
                <dt>Dem</dt>
                <dd>{summary.incomplete ? "Unavailable" : summary.demVotes.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Rep</dt>
                <dd>{summary.incomplete ? "Unavailable" : summary.repVotes.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Total</dt>
                <dd>{summary.incomplete ? "Unavailable" : summary.totalVotes.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Margin</dt>
                <dd>
                  {summary.marginVotes == null ? "Unavailable" : `${summary.marginVotes.toLocaleString()} (${summary.marginPct.toFixed(2)}%)`}
                </dd>
              </div>
            </dl>
            <small>
              {summary.rows.toLocaleString()} rows - {summary.sourceCount} source
              {summary.sourceCount === 1 ? "" : "s"}
              {summary.excludedRows > 0 && ` · ${summary.excludedRows.toLocaleString()} rows excluded (missing or duplicate county identity, or different reporting level)`}
            </small>
          </article>
        ))}
      </div>
    </>
  );
}

export function HistoryCharts({ selection, countyLabel, selectedStateCode, stateName }: {
  selection: Selection;
  countyLabel: string;
  selectedStateCode: string;
  stateName: string;
}) {
  const {
    chartHistoricalRows, filteredHistoricalRows, enabledHistoricalYears, enabledHistoricalGraphs, filteredHistoricalSummaries,
  } = selection;
  const [historyLimit, setHistoryLimit] = useState(150);
  const visibleHistoricalRows = filteredHistoricalRows.slice(0, historyLimit);
  const maxHistoricalMargin = Math.max(1, ...filteredHistoricalSummaries.map((summary) => summary.marginPct));
  const historicalCountyTrends = useMemo(() => countyTrends(chartHistoricalRows).slice(0, 12), [chartHistoricalRows]);
  const historicalContextDiagnostic = staticChartDiagnostic({
    acknowledgementKey: `history-context:${selectedStateCode}:${filteredHistoricalRows.length}:${enabledHistoricalYears.join(" - ")}` ,
    actionHref: `/?state=${selectedStateCode}&tab=data`,
    actionLabel: "What source would improve this?",
    checked: [`${filteredHistoricalRows.length.toLocaleString()} historical baseline rows are loaded for the enabled years.`],
    issues: [
      "Historical baseline charts are context views, not a complete audit or ballot-accounting record.",
      "They should not be used as evidence by themselves, especially when source coverage or turnout denominators are missing.",
    ],
    rowCount: filteredHistoricalRows.length,
    status: filteredHistoricalRows.length ? "acknowledgement_required" : "blocked",
    summary: "Historical charts use contextual baseline rows. Read the source and coverage limits before comparing years.",
    title: `${stateName} historical context charts`,
  });
  const [acknowledgedChartKeys, setAcknowledgedChartKeys] = useState<string[]>([]);
  const acknowledgeChart = (key: string) => {
    setAcknowledgedChartKeys((current) => (current.includes(key) ? current : [...current, key]));
  };
  const historicalContextAcknowledged = acknowledgedChartKeys.includes(historicalContextDiagnostic.acknowledgementKey);

  return (
    <>
      <div className="history-chart-grid" data-tour="history-charts">
        {enabledHistoricalGraphs.includes("share") && (
          <article className="history-chart-card">
            <div>
              <strong>Vote Share in Reporting Counties</strong>
              <span>Shares reflect unique county and county-equivalent rows. Coverage can differ by year.</span>
              <Eli5>
                This is like dividing a pizza each year. The colored pieces show how much of the vote went to
                each group, so you can compare the slices from year to year.
              </Eli5>
            </div>
            <GatedChart diagnostic={historicalContextDiagnostic} acknowledged={historicalContextAcknowledged} onAcknowledge={acknowledgeChart}>
              <div className="history-share-chart" role="img" aria-label="Historical vote shares in reporting counties">
                {filteredHistoricalSummaries.map((summary) => {
                  const { demSharePct: demShare, repSharePct: repShare, otherSharePct: otherShare } = summary;
                  if (demShare == null || repShare == null || otherShare == null) {
                    return <p key={summary.year}>{summary.year}: Shares unavailable</p>;
                  }
                  return (
                    <div className="history-share-row" key={summary.year}>
                      <span>{summary.year}</span>
                      <div>
                        <i className="history-dem" style={{ width: `${demShare}%` }} title={`Dem ${demShare.toFixed(2)}%`} />
                        <i className="history-rep" style={{ width: `${repShare}%` }} title={`Rep ${repShare.toFixed(2)}%`} />
                        <i className="history-other" style={{ width: `${otherShare}%` }} title={`Other ${otherShare.toFixed(2)}%`} />
                      </div>
                      <strong>
                        D {demShare.toFixed(1)}% / R {repShare.toFixed(1)}%
                      </strong>
                    </div>
                  );
                })}
              </div>
            </GatedChart>
          </article>
        )}

        {enabledHistoricalGraphs.includes("margin") && (
          <article className="history-chart-card">
            <div>
              <strong>Margin Trend</strong>
              <span>Major-party vote gap as a share of total votes in reporting counties</span>
              <Eli5>
                A longer bar means a larger gap between the Democratic and Republican vote shares.
              </Eli5>
            </div>
            <GatedChart diagnostic={historicalContextDiagnostic} acknowledged={historicalContextAcknowledged} onAcknowledge={acknowledgeChart}>
              <div className="history-margin-chart" role="img" aria-label="Historical winner margin chart">
                {filteredHistoricalSummaries.map((summary) => {
                  if (!summary.marginVotes) return <p key={summary.year}>{summary.year}: {summary.winner}</p>;
                  const width = Math.max(4, (summary.marginPct / maxHistoricalMargin) * 100);
                  return (
                    <div className="history-margin-row" key={summary.year}>
                      <span>{summary.year}</span>
                      <div>
                        <i
                          className={summary.winner === "Democratic" ? "history-dem" : "history-rep"}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                      <strong>{summary.marginPct.toFixed(2)}%</strong>
                    </div>
                  );
                })}
              </div>
            </GatedChart>
          </article>
        )}

        {enabledHistoricalGraphs.includes("movement") && (
          <article className="history-chart-card wide">
            <div>
              <strong>Largest County Dem-Share Movement</strong>
              <span>Change between earliest and latest enabled historical year</span>
              <a href={`/compare?state=${encodeURIComponent(selectedStateCode)}&mapMode=swing`}>Open swing map in Compare</a>
              <Eli5>
                This is like asking which counties moved their chair the farthest between the first selected
                year and the last selected year. Blue means movement toward Democrats; red means movement away.
              </Eli5>
            </div>
            <GatedChart diagnostic={historicalContextDiagnostic} acknowledged={historicalContextAcknowledged} onAcknowledge={acknowledgeChart}>
              <div className="history-swing-list">
                {historicalCountyTrends.map((trend) => {
                  const width = Math.min(100, Math.max(5, Math.abs(trend.demShareChange) * 4));
                  return (
                    <div className="history-swing-row" key={trend.tag}>
                      <span>{trend.county}</span>
                      <div>
                        <i
                          className={trend.demShareChange >= 0 ? "history-dem" : "history-rep"}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                      <strong>
                        {trend.demShareChange >= 0 ? "+" : ""}
                        {trend.demShareChange.toFixed(2)} pts
                      </strong>
                    </div>
                  );
                })}
              </div>
            </GatedChart>
          </article>
        )}

      </div>
      <div className="table-wrap">
        <div className="table-helper-row">
          <Eli5>
            This table is the raw list feeding the history charts. Each row is one place in one election year,
            with Democratic, Republican, other, and total votes.
          </Eli5>
        </div>
        <table>
          <thead>
            <tr>
              <th>Year</th>
              <th>{countyLabel}</th>
              <th>Dem</th>
              <th>Rep</th>
              <th>Other</th>
              <th>Total</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {visibleHistoricalRows.map((row) => (
              <tr key={row.id}>
                <td className="mono">{row.electionYear}</td>
                <td>{row.jurisdictionName}</td>
                <td className="mono">{row.demVotes?.toLocaleString() ?? "Unavailable"}</td>
                <td className="mono">{row.repVotes?.toLocaleString() ?? "Unavailable"}</td>
                <td className="mono">{row.otherVotes?.toLocaleString() ?? "Unavailable"}</td>
                <td className="mono">{row.totalVotes?.toLocaleString() ?? "Unavailable"}</td>
                <td className="mono">{row.sourceId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filteredHistoricalRows.length > visibleHistoricalRows.length && (
        <div className="table-note">
          Showing {visibleHistoricalRows.length.toLocaleString()} of {filteredHistoricalRows.length.toLocaleString()} rows.{" "}
          <button type="button" onClick={() => setHistoryLimit(limit => limit + 150)}>Show more rows</button>
        </div>
      )}
    </>
  );
}
