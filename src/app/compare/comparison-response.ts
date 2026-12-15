import { isVoteCount } from "../../lib/election-calculations.ts";
import type {
  ComparisonSource,
  NationalComparisonCoverage,
  NationalComparisonSummary,
  NationalCountyComparisonRow,
  NationalCountyElectionSnapshot,
} from "../../lib/national-county-comparison.ts";

export type ElectionSnapshot = Pick<NationalCountyElectionSnapshot,
  "year" | "winner" | "demCandidate" | "repCandidate" | "demVotes" | "repVotes" |
  "otherVotes" | "totalVotes" | "demMarginPct" | "turnout"> & { sourceId?: string; sourceIndex?: number };

export type ComparisonRow = Pick<NationalCountyComparisonRow,
  "caveat" | "confidence" | "county" | "direction" | "fips" | "state" |
  "marginSwingPct" | "totalVoteChange" | "totalVoteChangePct"> & {
  from: ElectionSnapshot;
  to: ElectionSnapshot;
};

type Coverage = Omit<NationalComparisonCoverage, "from" | "to">;
export type ComparisonData = {
  rows: ComparisonRow[];
  summary: NationalComparisonSummary;
  coverage: Coverage;
  sources: ComparisonSource[];
  dataRevision?: string;
};

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function snapshot(value: unknown, year: number, sourceCount: number) {
  return record(value) && value.year === year &&
    (value.sourceId === undefined || typeof value.sourceId === "string") &&
    (value.sourceIndex === undefined || (isVoteCount(value.sourceIndex) && value.sourceIndex < sourceCount)) &&
    typeof value.demCandidate === "string" && typeof value.repCandidate === "string" &&
    (value.winner === "red" || value.winner === "blue" || value.winner === "tie") &&
    isVoteCount(value.demVotes) && isVoteCount(value.repVotes) && isVoteCount(value.otherVotes) &&
    value.totalVotes === value.demVotes + value.repVotes + value.otherVotes &&
    (value.demMarginPct === null || Number.isFinite(value.demMarginPct)) &&
    (value.turnout == null || (record(value.turnout) && isVoteCount(value.turnout.ballotsCast) &&
      typeof value.turnout.denominatorNote === "string" &&
      (value.turnout.registeredVoters === null || isVoteCount(value.turnout.registeredVoters)) &&
      (value.turnout.turnoutPct == null || Number.isFinite(value.turnout.turnoutPct))));
}

// Compare requests one complete compact page. Never turn a missing or truncated
// response into a set of zeros, or infer a different result from the API's votes.
export function readComparison(payload: unknown, params: URLSearchParams): ComparisonData {
  const invalid = new Error("Comparison data is incomplete or inconsistent. Please try again.");
  if (!record(payload) || !Array.isArray(payload.data) || !record(payload.meta)) throw invalid;
  const { summary, coverage, pagination, filters, sources = [], dataRevision } = payload.meta;
  if ((dataRevision !== undefined && typeof dataRevision !== "string") ||
      !Array.isArray(sources) || !sources.every(source => record(source) &&
        (source.authority === null || typeof source.authority === "string") &&
        (source.sourceUrl === null || typeof source.sourceUrl === "string"))) throw invalid;
  const rows = payload.data;
  if (!record(summary) || !record(coverage) || !record(pagination) || !record(filters) ||
      pagination.offset !== 0 || pagination.hasMore !== false || pagination.total !== rows.length ||
      pagination.returned !== rows.length || summary.selectedCount !== rows.length ||
      !isVoteCount(summary.blueToRed) || !isVoteCount(summary.redToBlue) || !isVoteCount(summary.noFlip) ||
      summary.matchedCount !== summary.blueToRed + summary.redToBlue + summary.noFlip ||
      !isVoteCount(coverage.canonicalRegistryRows) || !isVoteCount(coverage.matchedCanonicalRows) ||
      coverage.matchedCanonicalRows > coverage.canonicalRegistryRows || summary.matchedCount > coverage.matchedCanonicalRows ||
      ![coverage.missingBothRows, coverage.missingFromRows, coverage.missingToRows, coverage.notComparableRows].every(isVoteCount) ||
      coverage.matchedCanonicalRows + Number(coverage.missingFromRows) + Number(coverage.missingToRows) +
        Number(coverage.missingBothRows) + Number(coverage.notComparableRows) !== coverage.canonicalRegistryRows ||
      !Array.isArray(coverage.caveats) || !coverage.caveats.every(caveat => typeof caveat === "string") ||
      coverage.scope !== (params.get("state") ?? "US")) throw invalid;

  for (const key of ["from", "to", "direction", "state", "q"]) {
    if (String(filters[key] ?? "") !== (params.get(key) ?? "")) throw invalid;
  }
  const direction = params.get("direction");
  const selectedCount = direction === "blue_to_red" ? summary.blueToRed
    : direction === "red_to_blue" ? summary.redToBlue
    : direction === "no_flip" ? summary.noFlip : summary.matchedCount;
  if (rows.length !== selectedCount) throw invalid;
  let blueToRed = 0;
  let redToBlue = 0;
  const seen = new Set<string>();
  for (const row of rows) {
    if (!record(row) || typeof row.fips !== "string" || !/^\d{5}$/.test(row.fips) || seen.has(row.fips) ||
        typeof row.county !== "string" || typeof row.state !== "string" ||
        (filters.state && row.state !== filters.state) ||
        (direction !== "all" && row.direction !== direction) ||
        !["red_to_blue", "blue_to_red", "no_flip"].includes(String(row.direction)) ||
        !["exact", "derived", "partial", "proxy"].includes(String(row.confidence)) ||
        (row.caveat != null && typeof row.caveat !== "string") ||
        ![row.marginSwingPct, row.totalVoteChange, row.totalVoteChangePct].every(n => n === null || Number.isFinite(n)) ||
        !snapshot(row.from, Number(filters.from), sources.length) || !snapshot(row.to, Number(filters.to), sources.length)) throw invalid;
    if (row.direction === "blue_to_red") blueToRed++;
    if (row.direction === "red_to_blue") redToBlue++;
    seen.add(row.fips);
  }
  if (direction === "all" && (blueToRed !== summary.blueToRed || redToBlue !== summary.redToBlue)) throw invalid;
  return { rows, summary, coverage, dataRevision, sources } as ComparisonData;
}
