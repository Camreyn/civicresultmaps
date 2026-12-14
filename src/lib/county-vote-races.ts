import type { HistoricalResultRowSummary, ResultRow, ReviewRowSummary } from "./types";
import { candidateNamesForYear, historicalCountyEligible, historicalSourceId, resolvePresidentialBuckets } from "./state-year-results.ts";
import { calculateVotes, isVoteCount, voteLabel } from "./election-calculations.ts";
import type { SupportedPresidentialYear } from "./api-version";

export type VoteColor = "dem" | "rep" | "neutral";
export type CountyVote = { total: number; color: VoteColor; leadShare?: number; outcome: string; sourceId: string };
export type CountyVoteRace = {
  id: string;
  label: string;
  basis: "Result" | "County comparison";
  counties: Record<string, CountyVote | null>;
};

function countyId(tag?: string | null) {
  return tag?.match(/^county:(\d{5})$/)?.[1];
}

function partyVote(
  result: ReturnType<typeof calculateVotes>, names: { dem: string; rep: string }, sourceId: string,
): CountyVote | null {
  if (!result) return null;
  const { total, leader, leadShare } = result;
  return {
    total, sourceId, leadShare,
    color: leader === "dem" || leader === "rep" ? leader : "neutral",
    outcome: voteLabel(leader, names),
  };
}

export function buildCountyVoteRaces(
  state: string, year: SupportedPresidentialYear, results: ResultRow[],
  baselines: HistoricalResultRowSummary[], reviews: ReviewRowSummary[],
): CountyVoteRace[] {
  const races = new Map<string, CountyVoteRace>();
  function race(id: string, label: string, basis: CountyVoteRace["basis"]) {
    let item = races.get(id);
    if (!item) {
      item = { id, label, basis, counties: {} };
      races.set(id, item);
    }
    return item;
  }
  function put(item: CountyVoteRace, fips: string, vote: CountyVote | null) {
    // Competing observations aren't additive. Ambiguous counties stay flat.
    item.counties[fips] = fips in item.counties ? null : vote;
  }
  const names = candidateNamesForYear(year);
  const president = race("president", "President", "Result");
  for (const raw of results) {
    const row = resolvePresidentialBuckets(raw);
    const fips = countyId(row.jurisdictionTag);
    if (row.state !== state || row.year !== year || row.level !== "county" || row.resultStatus === "candidate_detail_suppressed" || !fips) continue;
    const office = row.office.trim().toLowerCase();
    if (!office) continue;
    const item = race(office, row.office.trim().replace(/[_-]+/g, " ").replace(/^./, c => c.toUpperCase()), "Result");
    const color = row.winnerParty === "dem" || (office === "president" && row.winner === names.dem) ? "dem"
      : row.winnerParty === "rep" || (office === "president" && row.winner === names.rep) ? "rep" : "neutral";
    put(item, fips, isVoteCount(row.totalVotes) ? {
      total: row.totalVotes, color: row.totalVotes && row.winner !== "Winner unavailable" && row.winner !== "Tie" ? color : "neutral",
      leadShare: row.totalVotes > 0 && isVoteCount(row.votes[row.winner]) ? row.votes[row.winner] / row.totalVotes : undefined,
      outcome: !row.totalVotes ? "No votes reported" : row.winner === "Other" ? "Winner unavailable" : row.winner || "Winner unavailable",
      sourceId: row.sourceId,
    } : null);
  }
  const nativePresidentCounties = new Set(Object.keys(president.counties));
  for (const row of baselines) {
    const fips = countyId(row.jurisdictionTag);
    if (row.state !== state || row.electionYear !== year || !fips || nativePresidentCounties.has(fips)) continue;
    if (!historicalCountyEligible(row)) continue;
    put(president, fips, partyVote(calculateVotes(row), names, historicalSourceId(row)));
  }
  for (const row of reviews) {
    const fips = countyId(row.jurisdictionTag);
    if (row.state !== state || row.electionYear !== year || !fips) continue;
    // Native county summaries may have legacy level "local"; a county tag
    // alone just identifies the parent of a precinct and is not enough.
    if (row.level !== "county" && !(row.level === "local" &&
      (row.localUnit === row.jurisdictionName || row.localUnit === "County total"))) continue;
    const m = row.metrics;
    const label = typeof m.comparisonContest === "string" ? m.comparisonContest.trim() : "";
    // District/different-seat comparisons aren't one statewide contest.
    if (!label || !/^presidentVs(?:US)?(?:Senate|Governor|AttorneyGeneral)(?:County)?$/i.test(String(m.coverageMode))) continue;
    const d = m.comparisonDemVotes, r = m.comparisonRepVotes, o = m.comparisonOtherVotes;
    if (!isVoteCount(d) || !isVoteCount(r) || !isVoteCount(o)) continue;
    const result = calculateVotes({ demVotes: d, repVotes: r, otherVotes: o, totalVotes: null });
    if (!result?.total) continue;
    const item = race("comparison:" + label, label, "County comparison");
    const source = typeof m.comparisonSourceId === "string" && m.comparisonSourceId || row.sourceId;
    put(item, fips, partyVote(result, {
      dem: String(m.comparisonDemCandidate || "Democratic lead"),
      rep: String(m.comparisonRepCandidate || "Republican lead"),
    }, source));
  }
  return Array.from(races.values()).sort((a, b) =>
    Number(b.id === "president") - Number(a.id === "president") || a.label.localeCompare(b.label));
}
