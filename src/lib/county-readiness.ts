import {
  buildNationalCountyComparison, countyPairGap, nationalComparisonYears, type CanonicalCountyReference,
  type NationalComparisonYear, type NationalYearDataset,
} from "./national-county-comparison.ts";
import { publicSourceUrl } from "./seo.ts";
import { usStateOptions } from "./us-states.ts";

export type CoverageSelection = { from: NationalComparisonYear; to: NationalComparisonYear; state?: string };

export function coverageSelection(query: Record<string, string | string[] | undefined>): CoverageSelection | null {
  const from = nationalComparisonYears.find(year => String(year) === (query.from ?? "2012"));
  const to = nationalComparisonYears.find(year => String(year) === (query.to ?? "2024"));
  const state = typeof query.state === "string" ? query.state.toUpperCase() : "";
  if (!from || !to || from >= to || Array.isArray(query.state) ||
      (state && !usStateOptions.some(([code]) => code === state))) return null;
  return { from, to, state: state || undefined };
}

export function coverageUrl({ from, to, state }: CoverageSelection, compare = false, fips?: string) {
  const params = new URLSearchParams({ from: String(from), to: String(to) });
  if (state) params.set("state", state);
  if (fips) params.set("fips", fips);
  return (compare ? "/compare?" : "/readiness/counties?") + params;
}

export function resultCoverage(row: {
  candidateDetailSuppressed?: true;
  totalVotes: number | null; demVotes: number | null; repVotes: number | null;
}, comparable: boolean) {
  if (row.candidateDetailSuppressed) return "Candidate detail withheld";
  if (comparable) return "Available";
  if (row.totalVotes === 0) return "No votes reported";
  if (row.totalVotes == null || row.demVotes == null || row.repVotes == null) return "Cannot calculate";
  return "Winner indeterminate";
}

function indexYear(dataset: NationalYearDataset) {
  const snapshots = new Map(dataset.snapshots.map(row => [row.jurisdictionTag, row.snapshot]));
  return (tag: string) => {
    const snapshot = snapshots.get(tag);
    const turnout = dataset.turnoutByTag?.get(tag) ?? snapshot?.turnout;
    const excluded = dataset.excludedTags?.get(tag);
    const comparable = snapshot != null && snapshot.winner !== "unavailable";
    const result = !snapshot
      ? excluded === "duplicate" ? "Multiple matches" : excluded === "other_level" ? "Different geography" : "No county match"
      : resultCoverage(snapshot, comparable);
    const rate = turnout && !turnout.warningRequired && Boolean(turnout.registeredVoters)
      && turnout.denominatorNote.trim() && turnout.turnoutPct != null && Number.isFinite(turnout.turnoutPct);
    return {
      year: dataset.year, snapshot, result, excluded, comparable, hasTurnout: !!turnout,
      source: publicSourceUrl(snapshot?.sourceUrl),
      turnout: !turnout ? "No turnout match" : rate ? "Turnout available" : "Ballots · check rate",
    };
  };
}

export function countyReadiness(
  references: CanonicalCountyReference[], years: NationalYearDataset[], selection: CoverageSelection,
) {
  const { state, from, to } = selection;
  const start = years.find(dataset => dataset.year === from);
  const end = years.find(dataset => dataset.year === to);
  if (!start || !end) throw new Error("Coverage requires both election years.");
  // The summary is exactly the unfiltered Compare result, not a count of
  // imported rows. The county list also retains the unmatched registry rows.
  const { coverage } = buildNationalCountyComparison({ references, from: start, to: end, state });
  const indexes = years.map(indexYear);
  const groups = new Map<string, { state: string; total: number; matched: number; potential: number; years: { year: number; results: number; turnout: number }[] }>();
  const counties = [];
  for (const ref of references) {
    if (state && ref.state !== state) continue;
    const cells = indexes.map(lookup => lookup(ref.jurisdictionTag));
    const earlier = cells.find(cell => cell.year === from)!;
    const later = cells.find(cell => cell.year === to)!;
    const gap = countyPairGap(earlier.snapshot, later.snapshot);
    const group = groups.get(ref.state) ?? {
      state: ref.state, total: 0, matched: 0, potential: 0,
      years: years.map(({ year }) => ({ year, results: 0, turnout: 0 })),
    };
    group.total++;
    if (!gap) group.matched++;
    // Only an absent earlier match with a usable later result is a candidate.
    // Do not count duplicates, other reporting levels or a zero-vote later year.
    if (gap === "missing_from" && !earlier.excluded && later.comparable) group.potential++;
    cells.forEach((cell, i) => {
      if (cell.comparable) group.years[i].results++;
      if (cell.hasTurnout) group.years[i].turnout++;
    });
    groups.set(ref.state, group);
    if (state) counties.push({ ref, cells, gap });
  }
  const states = [...groups.values()].sort((a, b) => a.state.localeCompare(b.state));
  const sample = years.some(year => year.source === "seed_fallback");
  const priorities = sample ? [] : states.filter(s => s.potential > 0)
    .sort((a, b) => b.potential - a.potential || a.state.localeCompare(b.state)).slice(0, 3);
  counties.sort((a, b) => a.ref.displayName.localeCompare(b.ref.displayName));
  return { coverage, states, counties, priorities, sample };
}

export type ReadinessCounty = ReturnType<typeof countyReadiness>["counties"][number];
