import type { HistoricalResultRowSummary, ResultRow } from "./types";

export type VoteCounts = Pick<HistoricalResultRowSummary, "demVotes" | "repVotes" | "otherVotes" | "totalVotes">;
export type VoteLeader = "dem" | "rep" | "tie" | "no_votes" | "unavailable";

export function isVoteCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// Compare stores percentage inputs at four places before taking differences.
export function roundComparison(value: number) {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

export function voteLabel(leader: VoteLeader, names: { dem: string; rep: string }) {
  if (leader === "dem" || leader === "rep") return names[leader];
  if (leader === "tie") return "Tie";
  return leader === "no_votes" ? "No votes reported" : "Winner unavailable";
}

// This is for two major candidates plus a combined residual, not an
// all-candidate ranking. A residual large enough to tie the lead is ambiguous.
export function calculateVotes({ demVotes: d, repVotes: r, otherVotes, totalVotes }: VoteCounts) {
  if (![d, r, otherVotes, totalVotes].every(n => n == null || isVoteCount(n))) return null;
  const complete = d != null && r != null;
  const known = (d ?? 0) + (r ?? 0) + (otherVotes ?? 0);
  const total = totalVotes ?? (complete && otherVotes != null ? known : null);
  if (!isVoteCount(total) || known > total || (complete && otherVotes != null && known !== total)) return null;
  const other = otherVotes ?? (complete ? total - d - r : null);
  let leader: VoteLeader = total === 0 ? "no_votes" : "unavailable";
  if (total > 0 && complete && other != null && other < Math.max(d, r)) {
    leader = d === r ? "tie" : d > r ? "dem" : "rep";
  }
  const signedMargin = complete && leader !== "unavailable" && leader !== "no_votes" ? d - r : null;
  const margin = signedMargin == null ? null : Math.abs(signedMargin);
  // Leave rounding to each presentation contract (two decimals in the
  // explorer, four for national comparisons, fractional shares for prisms).
  const percent = (n: number | null) => n == null || !total ? null : n / total * 100;
  return {
    total, other, leader, margin, signedMargin, complete,
    marginPct: percent(margin), signedMarginPct: percent(signedMargin),
    demSharePct: percent(d), repSharePct: percent(r), otherSharePct: percent(other),
    leadShare: (leader === "dem" || leader === "rep") && complete ? Math.max(d, r) / total : undefined,
  };
}

/** Use only the selected reporting grain plus its separately reported extras. */
export function summarizeDisplay(results: ResultRow[], statewideRows: ResultRow[]) {
  const loadedJurisdictions = new Set(results.map(row => row.jurisdictionTag ?? row.jurisdictionCode)).size;
  const candidates = new Map<string, number>();
  let totalVotes = 0;
  let complete = true;
  for (const row of statewideRows) {
    totalVotes += row.totalVotes;
    let counted = 0;
    for (const [name, votes] of Object.entries(row.votes)) {
      if (!isVoteCount(votes)) { complete = false; continue; }
      candidates.set(name, (candidates.get(name) ?? 0) + votes);
      counted += votes;
    }
    if (counted !== row.totalVotes || row.winner === "Winner unavailable") complete = false;
  }
  const candidateTotals = complete ? Array.from(candidates).sort((a, b) => b[1] - a[1]) : [];
  return { loadedJurisdictions, totalVotes, candidateTotals };
}
