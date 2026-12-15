import { hasReportedMargin, resultWinnerLabel } from "../../lib/result-row-summary.ts";
import { normalizeName } from "../../lib/map-name.ts";
import type { AnalysisIndicator, ResultRow } from "@/lib/types";

export { normalizeName };
export type SortKey = "jurisdiction" | "winner" | "total" | "margin";

export function outcomeText(row: ResultRow, format: "percent" | "short" | "votes" = "short") {
  if (!hasReportedMargin(row)) return resultWinnerLabel(row) || "Winner unavailable";
  if (row.winner === "Tie") return "Tie";
  const pct = row.marginPct.toFixed(2);
  if (format === "votes") return `${row.winner} by ${row.marginVotes.toLocaleString()} votes (${pct}%)`;
  return `${row.winner} by ${pct}${format === "percent" ? " percent" : "%"}`;
}

export function isDemocraticWinner(winner: string) {
  return ["Harris", "Biden", "Clinton", "Obama"].includes(winner);
}

export function isRepublicanWinner(winner: string) {
  return ["Trump", "Romney"].includes(winner);
}

function compareRows(a: ResultRow, b: ResultRow, sortKey: SortKey) {
  if (sortKey === "winner") {
    return a.winner.localeCompare(b.winner) || a.jurisdictionName.localeCompare(b.jurisdictionName);
  }

  if (sortKey === "total") {
    return b.totalVotes - a.totalVotes;
  }

  if (sortKey === "margin") {
    return b.marginPct - a.marginPct;
  }

  return a.jurisdictionName.localeCompare(b.jurisdictionName);
}

function groupIndicators(rows: AnalysisIndicator[], key: (row: AnalysisIndicator) => string | null | undefined) {
  const groups = new Map<string, AnalysisIndicator[]>();
  for (const row of rows) {
    const value = key(row);
    if (!value) continue;
    const group = groups.get(value);
    if (group) group.push(row);
    else groups.set(value, [row]);
  }
  return groups;
}

export function indexResultIndicators(indicators: AnalysisIndicator[]) {
  const indicatorsByJurisdiction = groupIndicators(indicators, row => row.jurisdictionCode);
  const indicatorsByTag = groupIndicators(indicators, row => row.jurisdictionTag);
  const indicatorsByName = groupIndicators(indicators, row => normalizeName(row.jurisdictionName));
  const forRow = (row: ResultRow) =>
    (row.jurisdictionTag ? indicatorsByTag.get(row.jurisdictionTag) : undefined)
      ?? indicatorsByJurisdiction.get(row.jurisdictionCode)
      ?? indicatorsByName.get(normalizeName(row.jurisdictionName))
      ?? [];
  return { indicatorsByTag, indicatorsByName, forRow };
}

export function filterResults(
  results: ResultRow[], forRow: (row: ResultRow) => AnalysisIndicator[],
  query: string, showFlaggedOnly: boolean, sortKey: SortKey,
) {
  const term = query.trim().toLowerCase();
  return results.filter(row => {
    if (showFlaggedOnly && !forRow(row).length) return false;
    return !term || row.jurisdictionName.toLowerCase().includes(term)
      || row.winner.toLowerCase().includes(term) || row.sourceId.toLowerCase().includes(term);
  }).sort((a, b) => compareRows(a, b, sortKey));
}
