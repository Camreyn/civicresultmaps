import type { HistoricalResultRowSummary, ResultRow } from "./types";
import type { SupportedPresidentialYear } from "./api-version";

import { calculateVotes, voteLabel } from "./election-calculations.ts";
import { PRIVACY_SUPPRESSED_TOTAL_LABEL } from "./result-row-summary.ts";
import { recordedSourceLocation } from "./source-location.ts";
export { calculateVotes as presidentialOutcome } from "./election-calculations.ts";

export const presidentialCandidates = {
  2012: { dem: "Barack Obama", rep: "Mitt Romney" },
  2016: { dem: "Hillary Clinton", rep: "Donald Trump" },
  2020: { dem: "Joe Biden", rep: "Donald Trump" },
  2024: { dem: "Kamala Harris", rep: "Donald Trump" },
} as const satisfies Record<SupportedPresidentialYear, { dem: string; rep: string }>;

// These are the normalized column names, not an attempt to parse source names.
const candidateNames: Record<SupportedPresidentialYear, { dem: string; rep: string }> = {
  2012: { dem: "Obama", rep: "Romney" },
  2016: { dem: "Clinton", rep: "Trump" },
  2020: { dem: "Biden", rep: "Trump" },
  2024: { dem: "Harris", rep: "Trump" },
};

export function candidateNamesForYear(year: SupportedPresidentialYear) {
  return candidateNames[year];
}

export function historicalSourceId(row: HistoricalResultRowSummary) {
  return row.sourceDocumentId && row.sourceDocumentId !== "database" ? row.sourceDocumentId : row.sourceId;
}

export function presidentialCounts(row: ResultRow, year: SupportedPresidentialYear) {
  const names = candidateNamesForYear(year);
  return {
    demVotes: row.votes[names.dem] ?? null, repVotes: row.votes[names.rep] ?? null,
    otherVotes: row.votes.Other ?? null, totalVotes: row.totalVotes,
  };
}

// The legacy county query has no reporting-unit metadata. Its reserved
// reported-total label must never be counted as an "Other" candidate.
export function countyCandidateDetailSuppressed(status: unknown, names: string[]) {
  return status === "candidate_detail_suppressed" || names.includes(PRIVACY_SUPPRESSED_TOTAL_LABEL);
}

export function withheldCountyVotes(totalVotes: number | null) {
  return { totalVotes, demVotes: null, repVotes: null, otherVotes: null, candidateDetailSuppressed: true as const };
}

export function historicalCountyEligible(row: Pick<HistoricalResultRowSummary, "state" | "sourceLevel">) {
  return row.sourceLevel === "county" || row.sourceLevel === "county_equivalent"
    || (row.state === "VA" && row.sourceLevel === "locality");
}

// A local turnout row can carry its parent county tag without describing the county.
export function countyTurnoutEligible(row: { state: string; level: string }) {
  return /^(county|county_equivalent|parish|borough|planning_region)$/i.test(row.level)
    || (row.state === "VA" && row.level === "locality");
}

export function presidentialRows(rows: ResultRow[], state: string, year: number) {
  return rows.filter(row => row.state === state && row.year === year && row.office.trim().toLowerCase() === "president");
}

// Only normalized presidential buckets use this rule. Named, all-candidate
// results retain their actual top-two ranking.
export function resolvePresidentialBuckets(row: ResultRow): ResultRow {
  if (row.office.trim().toLowerCase() !== "president" || row.year !== 2024 || !row.totalVotes
    || !Object.keys(row.votes).every(name => ["Harris", "Trump", "Other"].includes(name))) return row;
  const outcome = calculateVotes(presidentialCounts(row, 2024));
  return {
    ...row,
    winner: voteLabel(outcome?.leader ?? "unavailable", candidateNamesForYear(2024)),
    marginVotes: outcome?.margin ?? 0,
    marginPct: Number(outcome?.marginPct?.toFixed(2) ?? 0),
  };
}

export function selectPresidentialDisplay(rows: ResultRow[], state: string, year: number) {
  const scoped = presidentialRows(rows, state, year);
  const grain = ["county", "city", "city_town", "town", "state"].find(level => scoped.some(row => row.level === level));
  const results = scoped.filter(row => row.level === grain);
  const extras = scoped.filter(row => row.level === "federal_precincts" || row.level === "non_geographic");
  const statewideRows = grain === "state" ? results : Array.from(new Map(
    [...results, ...extras].map(row => [row.level + ":" + row.jurisdictionCode, row]),
  ).values());
  return { results, statewideRows };
}

// A tag is only usable once per election. A subcounty unit with the same
// parent tag does not compete with the actual county observation.
export function uniqueHistoricalCounties(rows: HistoricalResultRowSummary[]) {
  const unique = new Map<string, HistoricalResultRowSummary | null>();
  for (const row of rows) {
    const tag = row.jurisdictionTag;
    if (!tag || !/^county:\d{5}$/.test(tag) || !historicalCountyEligible(row)) continue;
    const key = `${row.state}:${row.electionYear}:${tag}`;
    unique.set(key, unique.has(key) ? null : row);
  }
  return Array.from(unique.values()).filter(row => row !== null);
}

export function historicalCountyRowsToResults(
  rows: HistoricalResultRowSummary[],
  year: Exclude<SupportedPresidentialYear, 2024>,
): ResultRow[] {
  const candidates = candidateNamesForYear(year);
  return uniqueHistoricalCounties(rows.filter(row => row.electionYear === year))
    .flatMap((row): ResultRow[] => {
      const suppressed = countyCandidateDetailSuppressed(row.metrics?.resultStatus, []);
      const outcome = calculateVotes(suppressed ? withheldCountyVotes(row.totalVotes) : row);
      if (!outcome) return [];
      const { total: totalVotes, other, leader, margin } = outcome;
      const winner = voteLabel(leader, candidates);
      const votes: Record<string, number> = {};
      if (!suppressed && row.demVotes != null) votes[candidates.dem] = row.demVotes;
      if (!suppressed && row.repVotes != null) votes[candidates.rep] = row.repVotes;
      if (other != null) votes.Other = other;
      return [{
        state: row.state,
        year,
        office: "president",
        level: "county",
        jurisdictionCode: row.jurisdictionCode,
        jurisdictionName: row.jurisdictionName,
        jurisdictionTag: row.jurisdictionTag,
        votes,
        totalVotes,
        marginVotes: margin ?? 0,
        marginPct: Number(outcome.marginPct?.toFixed(2) ?? 0),
        winner,
        sourceId: historicalSourceId(row),
        sourceLocation: recordedSourceLocation(row.metrics),
        ...(suppressed && { resultStatus: "candidate_detail_suppressed" as const }),
      }];
    })
    .sort((left, right) => left.jurisdictionName.localeCompare(right.jurisdictionName));
}
