import { calculateVotes, voteLabel } from "./election-calculations.ts";
import { historicalSourceId, uniqueHistoricalCounties } from "./state-year-results.ts";
import type { HistoricalResultRowSummary } from "./types";

type ChartRow = HistoricalResultRowSummary & {
  jurisdictionTag: string;
  demVotes: number;
  repVotes: number;
  totalVotes: number;
  demSharePct: number;
};

// Never aggregate the unfiltered export. Multiple levels and duplicate
// observations may describe the same votes. Keep exclusions visible by year.
export function historicalCountySeries(rows: HistoricalResultRowSummary[], state: string) {
  const rawCounts = new Map<number, number>();
  const scoped = rows.filter(row => row.state === state);
  for (const { electionYear } of scoped) rawCounts.set(electionYear, (rawCounts.get(electionYear) ?? 0) + 1);
  const groups = new Map<number, HistoricalResultRowSummary[]>();
  for (const row of uniqueHistoricalCounties(scoped)) {
    const group = groups.get(row.electionYear) ?? [];
    group.push(row);
    groups.set(row.electionYear, group);
  }

  const chartRows: ChartRow[] = [];
  const summaries = Array.from(rawCounts, ([year, rawCount]) => {
    const group = groups.get(year) ?? [];
    const totals = { demVotes: 0, repVotes: 0, otherVotes: 0, totalVotes: 0 };
    const sources = new Set<string>();
    let incomplete = group.length === 0;
    for (const row of group) {
      const counts = calculateVotes(row);
      const { demVotes, repVotes, jurisdictionTag } = row;
      sources.add(historicalSourceId(row));
      if (!counts || demVotes == null || repVotes == null || !jurisdictionTag) {
        incomplete = true;
        continue;
      }
      totals.demVotes += demVotes;
      totals.repVotes += repVotes;
      totals.otherVotes += counts.other ?? 0;
      totals.totalVotes += counts.total;
      if (counts.demSharePct != null) {
        chartRows.push({ ...row, demVotes, repVotes, jurisdictionTag, totalVotes: counts.total, demSharePct: counts.demSharePct });
      }
    }
    const result = incomplete ? null : calculateVotes(totals);
    return {
      ...totals, year, rows: group.length, excludedRows: rawCount - group.length, sourceCount: sources.size,
      incomplete: !result,
      winner: voteLabel(result?.leader ?? "unavailable", { dem: "Democratic", rep: "Republican" }),
      marginVotes: result?.margin ?? null, marginPct: result?.marginPct ?? 0,
      demSharePct: result?.demSharePct ?? null, repSharePct: result?.repSharePct ?? null,
      otherSharePct: result?.otherSharePct ?? null,
    };
  }).sort((a, b) => b.year - a.year);
  return { summaries, chartRows };
}

export function historicalCountyTrends(rows: ChartRow[]) {
  const counties = new Map<string, ChartRow[]>();
  for (const row of rows) {
    const series = counties.get(row.jurisdictionTag) ?? [];
    series.push(row);
    counties.set(row.jurisdictionTag, series);
  }
  return Array.from(counties, ([tag, series]) => {
    series.sort((a, b) => a.electionYear - b.electionYear);
    const first = series[0], last = series[series.length - 1];
    return { tag, county: last.jurisdictionName, years: series.length, demShareChange: last.demSharePct - first.demSharePct };
  }).filter(trend => trend.years >= 2).sort((a, b) => Math.abs(b.demShareChange) - Math.abs(a.demShareChange));
}
