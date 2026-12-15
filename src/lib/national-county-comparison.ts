import { supportedPresidentialYears } from "./api-version.ts";
import { calculateVotes, roundComparison as round } from "./election-calculations.ts";
import { presidentialCandidates, withheldCountyVotes } from "./state-year-results.ts";

export const nationalComparisonYears = supportedPresidentialYears;

export type NationalComparisonYear = (typeof nationalComparisonYears)[number];
export type CountyWinner = "blue" | "red" | "tie" | "unavailable";
export type CountyFlipDirection = "red_to_blue" | "blue_to_red" | "no_flip";
export type CountyDataConfidence = "exact" | "derived" | "partial" | "proxy";

export type CanonicalCountyReference = {
  aliases: string[];
  caveat: string;
  displayName: string;
  fips: string;
  jurisdictionTag: string;
  state: string;
};

export type CountyTurnoutSnapshot = {
  sourceUrl?: string | null;
  sourceIndex?: number;
  level?: string;
  warningRequired?: boolean;
  ballotsCast: number;
  denominatorNote: string;
  registeredVoters: number | null;
  turnoutPct: number | null;
};

export type NationalCountyElectionSnapshot = {
  sourceLocation?: string;
  candidateDetailSuppressed?: true;
  caveat: string | null;
  confidence: CountyDataConfidence;
  demCandidate: string;
  demMarginPct: number | null;
  demMarginVotes: number | null;
  demSharePct: number | null;
  demVotes: number | null;
  otherVotes: number | null;
  repCandidate: string;
  repSharePct: number | null;
  repVotes: number | null;
  sourceAuthority: string | null;
  sourceConfidence: string | null;
  sourceId: string;
  sourceUrl: string | null;
  totalVotes: number | null;
  turnout: CountyTurnoutSnapshot | null;
  winner: CountyWinner;
  year: NationalComparisonYear;
};

export type NationalCountyComparisonRow = {
  aliases: string[];
  caveat: string | null;
  confidence: CountyDataConfidence;
  county: string;
  direction: CountyFlipDirection;
  fips: string;
  from: NationalCountyElectionSnapshot;
  jurisdictionTag: string;
  marginSwingPct: number | null;
  state: string;
  to: NationalCountyElectionSnapshot;
  totalVoteChange: number | null;
  totalVoteChangePct: number | null;
  turnoutBallotsChange: number | null;
  turnoutBallotsChangePct: number | null;
};

export type NationalYearDatasetCoverage = {
  canonicalTaggedRows: number;
  comparableRows: number;
  duplicateTags: number;
  invalidCanonicalTags: number;
  nonGeographicRows: number;
  rawJurisdictions: number;
  unresolvedRows: number;
};

export type NationalYearDataset = {
  // Server-only coverage indexes. A turnout row may exist without a result.
  turnoutByTag?: Map<string, CountyTurnoutSnapshot>;
  excludedTags?: Map<string, "duplicate" | "other_level">;
  coverage: NationalYearDatasetCoverage;
  family: "historical" | "results";
  snapshots: NationalCountySnapshotRecord[];
  source: "database" | "seed_fallback";
  stateCoverage: Record<string, NationalYearDatasetCoverage>;
  year: NationalComparisonYear;
};

export type NationalCountySnapshotRecord = {
  fips: string;
  jurisdictionTag: string;
  snapshot: NationalCountyElectionSnapshot;
  state: string;
};

export type NationalComparisonSummary = {
  blueToRed: number;
  matchedCount: number;
  noFlip: number;
  redToBlue: number;
  selectedCount: number;
};

export type NationalComparisonCoverage = {
  canonicalRegistryRows: number;
  caveats: string[];
  from: NationalYearDatasetCoverage & {
    dataSource: NationalYearDataset["source"];
    unavailableRegistryRows: number;
    year: NationalComparisonYear;
  };
  matchedCanonicalRows: number;
  missingBothRows: number;
  missingFromRows: number;
  missingToRows: number;
  notComparableRows: number;
  scope: string;
  to: NationalYearDatasetCoverage & {
    dataSource: NationalYearDataset["source"];
    unavailableRegistryRows: number;
    year: NationalComparisonYear;
  };
};

export type NationalComparisonResult = {
  coverage: NationalComparisonCoverage;
  rows: NationalCountyComparisonRow[];
  summary: NationalComparisonSummary;
};

const confidenceRank: Record<CountyDataConfidence, number> = {
  exact: 0,
  derived: 1,
  partial: 2,
  proxy: 3,
};

function percentage(numerator: number, denominator: number) {
  return denominator > 0 ? round((numerator / denominator) * 100) : null;
}

export function dataConfidenceForPath(input: {
  demVotes: number | null;
  otherVotes: number | null;
  repVotes: number | null;
  sourceLevel?: string | null;
  sourceParser?: string | null;
  sourceStatus?: string | null;
  totalVotes: number | null;
}): CountyDataConfidence {
  const outcome = calculateVotes(input);
  if (
    !outcome?.complete
    || !input.totalVotes
    || input.sourceStatus === "needs_data"
    || input.sourceStatus === "candidate"
  ) {
    return "partial";
  }

  const path = `${input.sourceLevel ?? ""} ${input.sourceParser ?? ""}`.toLowerCase();
  if (/wikipedia|secondary|third[-_ ]?party|mit election|open ?elections/.test(path)) {
    return "proxy";
  }

  if (/aggregat|precinct|municipalit|town|district|locality|split/.test(path)) {
    return "derived";
  }

  return "exact";
}

export function makeNationalCountySnapshot(raw: {
  sourceLocation?: string;
  candidateDetailSuppressed?: true;
  caveat?: string | null;
  confidence: CountyDataConfidence;
  demVotes: number | null;
  otherVotes: number | null;
  repVotes: number | null;
  sourceAuthority?: string | null;
  sourceConfidence?: string | null;
  sourceId: string;
  sourceUrl?: string | null;
  totalVotes: number | null;
  turnout?: CountyTurnoutSnapshot | null;
  year: NationalComparisonYear;
}): NationalCountyElectionSnapshot {
  const input = raw.candidateDetailSuppressed ? { ...raw, ...withheldCountyVotes(raw.totalVotes) } : raw;
  const outcome = calculateVotes(input);
  const winner: CountyWinner = outcome?.leader === "dem" ? "blue" : outcome?.leader === "rep" ? "red"
    : outcome?.leader === "tie" ? "tie" : "unavailable";
  const labels = presidentialCandidates[input.year];
  const comparisonPct = (value?: number | null) => value == null ? null : round(value);

  return {
    caveat: input.caveat?.trim() || null,
    ...(input.candidateDetailSuppressed && { candidateDetailSuppressed: true as const }),
    confidence: outcome?.complete && outcome.total ? input.confidence : "partial",
    demCandidate: labels.dem,
    demMarginPct: comparisonPct(outcome?.signedMarginPct),
    demMarginVotes: outcome?.signedMargin ?? null,
    demSharePct: comparisonPct(outcome?.demSharePct),
    demVotes: outcome ? input.demVotes : null,
    otherVotes: outcome?.other ?? null,
    repCandidate: labels.rep,
    repSharePct: comparisonPct(outcome?.repSharePct),
    repVotes: outcome ? input.repVotes : null,
    sourceAuthority: input.sourceAuthority?.trim() || null,
    sourceConfidence: input.sourceConfidence?.trim() || null,
    sourceId: input.sourceId,
    ...(input.sourceLocation && { sourceLocation: input.sourceLocation }),
    sourceUrl: input.sourceUrl?.trim() || null,
    totalVotes: outcome?.total ?? null,
    turnout: input.turnout ?? null,
    winner,
    year: input.year,
  };
}

function combineConfidence(...values: CountyDataConfidence[]) {
  return values.reduce((worst, value) => (
    confidenceRank[value] > confidenceRank[worst] ? value : worst
  ), "exact" as CountyDataConfidence);
}

function combineCaveats(...values: Array<string | null | undefined>) {
  const unique = Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean) as string[]));
  return unique.length ? unique.join(" ") : null;
}

function flipDirection(from: CountyWinner, to: CountyWinner): CountyFlipDirection {
  if (from === "red" && to === "blue") {
    return "red_to_blue";
  }
  if (from === "blue" && to === "red") {
    return "blue_to_red";
  }
  return "no_flip";
}

function emptyCoverage(): NationalYearDatasetCoverage {
  return {
    canonicalTaggedRows: 0,
    comparableRows: 0,
    duplicateTags: 0,
    invalidCanonicalTags: 0,
    nonGeographicRows: 0,
    rawJurisdictions: 0,
    unresolvedRows: 0,
  };
}

function addCoverage(
  left: NationalYearDatasetCoverage,
  right: NationalYearDatasetCoverage,
): NationalYearDatasetCoverage {
  return {
    canonicalTaggedRows: left.canonicalTaggedRows + right.canonicalTaggedRows,
    comparableRows: left.comparableRows + right.comparableRows,
    duplicateTags: left.duplicateTags + right.duplicateTags,
    invalidCanonicalTags: left.invalidCanonicalTags + right.invalidCanonicalTags,
    nonGeographicRows: left.nonGeographicRows + right.nonGeographicRows,
    rawJurisdictions: left.rawJurisdictions + right.rawJurisdictions,
    unresolvedRows: left.unresolvedRows + right.unresolvedRows,
  };
}

function coverageForScope(dataset: NationalYearDataset, state?: string) {
  if (!state) {
    return dataset.coverage;
  }
  return dataset.stateCoverage[state] ?? emptyCoverage();
}

function snapshotMap(dataset: NationalYearDataset, state?: string) {
  return new Map(
    dataset.snapshots
      .filter((row) => !state || row.state === state)
      .map((row) => [row.jurisdictionTag, row.snapshot]),
  );
}

function referenceMatchesQuery(reference: CanonicalCountyReference, query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return [
    reference.displayName,
    reference.fips,
    reference.jurisdictionTag,
    reference.state,
    ...reference.aliases,
  ].some((value) => value.toLowerCase().includes(normalized));
}

function missingTagCaveats(input: {
  fromMap: Map<string, NationalCountyElectionSnapshot>;
  references: CanonicalCountyReference[];
  state?: string;
  toMap: Map<string, NationalCountyElectionSnapshot>;
}) {
  const caveats: string[] = [];
  const scopeIncludes = (state: string) => !input.state || input.state === state;

  const lacksComparableSnapshot = (
    map: Map<string, NationalCountyElectionSnapshot>, tag: string,
  ) => !map.has(tag) || map.get(tag)?.winner === "unavailable";

  if (scopeIncludes("AK")) {
    const alaskaRows = input.references.filter((row) => row.state === "AK");
    const missingAlaska = alaskaRows.filter(
      (row) => lacksComparableSnapshot(input.fromMap, row.jurisdictionTag) || lacksComparableSnapshot(input.toMap, row.jurisdictionTag),
    ).length;
    if (missingAlaska > 0) {
      caveats.push(
        `Alaska has ${missingAlaska} county-equivalent FIPS rows without a matched county-grain comparison. Official election-district results are not allocated to boroughs or census areas.`,
      );
    }
  }

  if (scopeIncludes("HI")) {
    const kalawao = input.references.find((row) => row.jurisdictionTag === "county:15005");
    if (kalawao && (lacksComparableSnapshot(input.fromMap, kalawao.jurisdictionTag) || lacksComparableSnapshot(input.toMap, kalawao.jurisdictionTag))) {
      caveats.push("Kalawao County presidential rows use the official Hawaii precinct 13-09 assignment to county FIPS 15005; a missing comparison year is not inferred or allocated.");
    }
  }

  return caveats;
}

function matchedCounty(
  reference: CanonicalCountyReference,
  from: NationalCountyElectionSnapshot,
  to: NationalCountyElectionSnapshot,
): NationalCountyComparisonRow {
  const totalVoteChange = from.totalVotes != null && to.totalVotes != null
    ? to.totalVotes - from.totalVotes
    : null;
  const turnoutBallotsChange = from.turnout && to.turnout
    ? to.turnout.ballotsCast - from.turnout.ballotsCast
    : null;
  const direction = flipDirection(from.winner, to.winner);

  return {
    aliases: reference.aliases,
    caveat: combineCaveats(reference.caveat, from.caveat, to.caveat),
    confidence: combineConfidence(from.confidence, to.confidence),
    county: reference.displayName,
    direction,
    fips: reference.fips,
    from,
    jurisdictionTag: reference.jurisdictionTag,
    marginSwingPct: from.demMarginPct != null && to.demMarginPct != null
      ? round(to.demMarginPct - from.demMarginPct)
      : null,
    state: reference.state,
    to,
    totalVoteChange,
    totalVoteChangePct: totalVoteChange != null && from.totalVotes != null
      ? percentage(totalVoteChange, from.totalVotes)
      : null,
    turnoutBallotsChange,
    turnoutBallotsChangePct: turnoutBallotsChange != null && from.turnout
      ? percentage(turnoutBallotsChange, from.turnout.ballotsCast)
      : null,
  };
}

export type PinGap = {
  fips: string;
  county: string | null;
  state: string | null;
  reason: "unknown" | "missing_both" | "missing_from" | "missing_to" | "not_comparable";
};

export function countyPairGap(from?: NationalCountyElectionSnapshot, to?: NationalCountyElectionSnapshot) {
  if (!from) return to ? "missing_from" : "missing_both";
  if (!to) return "missing_to";
  return from.winner === "unavailable" || to.winner === "unavailable" ? "not_comparable" : null;
}

// Reuse the two already-loaded datasets, before search, outcome and state filters.
// Never use a parent geography or a similarly named county to fill a gap.
export function comparePinnedCounties(
  pins: string[], references: CanonicalCountyReference[], start: NationalYearDataset, end: NationalYearDataset,
) {
  const rows: NationalCountyComparisonRow[] = [];
  const gaps: PinGap[] = [];
  const fromMap = snapshotMap(start);
  const toMap = snapshotMap(end);
  for (const fips of pins) {
    const ref = references.find(row => row.fips === fips);
    if (!ref) {
      gaps.push({ fips, county: null, state: null, reason: "unknown" });
      continue;
    }
    const from = fromMap.get(ref.jurisdictionTag);
    const to = toMap.get(ref.jurisdictionTag);
    const reason = countyPairGap(from, to);
    if (reason) {
      gaps.push({ fips, county: ref.displayName, state: ref.state, reason });
    } else if (from && to) {
      rows.push(matchedCounty(ref, from, to));
    }
  }
  return { rows, gaps };
}

export function buildNationalCountyComparison(input: {
  direction?: CountyFlipDirection | "all";
  fips?: string;
  from: NationalYearDataset;
  query?: string;
  references: CanonicalCountyReference[];
  state?: string;
  to: NationalYearDataset;
}): NationalComparisonResult {
  const state = input.state?.toUpperCase();
  const scopedReferences = input.references.filter((row) => !state || row.state === state);
  const fromMap = snapshotMap(input.from, state);
  const toMap = snapshotMap(input.to, state);
  const allMatchedRows: NationalCountyComparisonRow[] = [];
  const gaps = { missing_from: 0, missing_to: 0, missing_both: 0, not_comparable: 0 };

  for (const reference of scopedReferences) {
    const from = fromMap.get(reference.jurisdictionTag);
    const to = toMap.get(reference.jurisdictionTag);
    const reason = countyPairGap(from, to);
    if (reason) gaps[reason]++;
    if (reason || !from || !to) continue;
    if (input.fips && reference.fips !== input.fips) {
      continue;
    }
    if (input.query && !referenceMatchesQuery(reference, input.query)) {
      continue;
    }

    allMatchedRows.push(matchedCounty(reference, from, to));
  }

  allMatchedRows.sort((left, right) => (
    left.state.localeCompare(right.state)
    || left.county.localeCompare(right.county)
    || left.fips.localeCompare(right.fips)
  ));

  const summaryBase = allMatchedRows.reduce(
    (summary, row) => {
      if (row.direction === "red_to_blue") summary.redToBlue += 1;
      if (row.direction === "blue_to_red") summary.blueToRed += 1;
      if (row.direction === "no_flip") summary.noFlip += 1;
      return summary;
    },
    { blueToRed: 0, noFlip: 0, redToBlue: 0 },
  );
  const rows = input.direction && input.direction !== "all"
    ? allMatchedRows.filter((row) => row.direction === input.direction)
    : allMatchedRows;

  const fromScopeCoverage = coverageForScope(input.from, state);
  const toScopeCoverage = coverageForScope(input.to, state);
  const { missing_from: missingFromRows, missing_to: missingToRows,
    missing_both: missingBothRows, not_comparable: notComparableRows } = gaps;
  const matchedCanonicalRows = Math.max(scopedReferences.length - missingFromRows - missingToRows - missingBothRows - notComparableRows, 0);
  const caveats = missingTagCaveats({ fromMap, references: scopedReferences, state, toMap });
  if (input.from.year === 2012 || input.to.year === 2012) {
    caveats.push("2012 coverage is limited to county results with a stored, matching county identifier. A county profile may show additional history that Compare cannot match.");
  }
  if (fromScopeCoverage.duplicateTags || toScopeCoverage.duplicateTags) {
    caveats.push("Duplicate county results are excluded. They are not summed or selected arbitrarily.");
  }
  if (input.from.source === "seed_fallback" || input.to.source === "seed_fallback") {
    caveats.unshift(
      "The database was unavailable or not configured, so this response uses the limited built-in seed fallback and is not a national comparison release.",
    );
  }
  if (fromScopeCoverage.nonGeographicRows || toScopeCoverage.nonGeographicRows) {
    caveats.push(
      "Non-geographic result rows, including Maine State UOCAVA and Rhode Island Federal Precincts where present, remain intentionally outside county FIPS comparisons.",
    );
  }
  if (fromScopeCoverage.unresolvedRows || toScopeCoverage.unresolvedRows) {
    caveats.push("Unresolved or ambiguous reporting units are excluded instead of being forced into county FIPS rows.");
  }

  return {
    coverage: {
      canonicalRegistryRows: scopedReferences.length,
      caveats,
      from: {
        ...fromScopeCoverage,
        dataSource: input.from.source,
        unavailableRegistryRows: Math.max(scopedReferences.length - fromScopeCoverage.comparableRows, 0),
        year: input.from.year,
      },
      matchedCanonicalRows,
      missingBothRows,
      missingFromRows,
      missingToRows,
      notComparableRows,
      scope: state ?? "US",
      to: {
        ...toScopeCoverage,
        dataSource: input.to.source,
        unavailableRegistryRows: Math.max(scopedReferences.length - toScopeCoverage.comparableRows, 0),
        year: input.to.year,
      },
    },
    rows,
    summary: {
      ...summaryBase,
      matchedCount: allMatchedRows.length,
      selectedCount: rows.length,
    },
  };
}

export function sumYearCoverage(values: NationalYearDatasetCoverage[]) {
  return values.reduce(addCoverage, emptyCoverage());
}

function compactSnapshot(snapshot: NationalCountyComparisonRow["from"]) {
  return {
    confidence: snapshot.confidence,
    demCandidate: snapshot.demCandidate,
    demMarginPct: snapshot.demMarginPct,
    demMarginVotes: snapshot.demMarginVotes,
    demSharePct: snapshot.demSharePct,
    demVotes: snapshot.demVotes,
    otherVotes: snapshot.otherVotes,
    repCandidate: snapshot.repCandidate,
    repSharePct: snapshot.repSharePct,
    repVotes: snapshot.repVotes,
    sourceId: snapshot.sourceId,
    ...(snapshot.sourceLocation && { sourceLocation: snapshot.sourceLocation }),
    totalVotes: snapshot.totalVotes,
    turnout: snapshot.turnout,
    winner: snapshot.winner,
    year: snapshot.year,
  };
}

export function compactComparisonRow(row: NationalCountyComparisonRow) {
  return {
    caveat: row.caveat,
    confidence: row.confidence,
    county: row.county,
    direction: row.direction,
    fips: row.fips,
    from: compactSnapshot(row.from),
    jurisdictionTag: row.jurisdictionTag,
    marginSwingPct: row.marginSwingPct,
    state: row.state,
    to: compactSnapshot(row.to),
    totalVoteChange: row.totalVoteChange,
    totalVoteChangePct: row.totalVoteChangePct,
  };
}

export type ComparisonSource = { authority: string | null; sourceUrl: string | null };

// Keep the compact national view small. A reused source ID alone does not
// identify a document across years and states.
export function compactComparisonPage(rows: NationalCountyComparisonRow[]) {
  const sources: ComparisonSource[] = [];
  const indices = new Map<string, number>();
  function index({ sourceAuthority: authority, sourceUrl }: Pick<NationalCountyElectionSnapshot, "sourceAuthority" | "sourceUrl">) {
    const key = JSON.stringify([authority, sourceUrl]);
    const found = indices.get(key);
    if (found !== undefined) return found;
    const next = sources.length;
    sources.push({ authority, sourceUrl });
    indices.set(key, next);
    return next;
  }

  function withSources(snapshot: ReturnType<typeof compactSnapshot>, full: NationalCountyElectionSnapshot) {
    const sourceIndex = index(full);
    if (!snapshot.turnout?.sourceUrl) return { ...snapshot, sourceIndex };
    const { sourceUrl, ...turnout } = snapshot.turnout;
    return { ...snapshot, sourceIndex, turnout: {
      ...turnout, sourceIndex: index({ sourceAuthority: null, sourceUrl }),
    } };
  }
  const data = rows.map(row => {
    const compact = compactComparisonRow(row);
    return {
      ...compact,
      from: withSources(compact.from, row.from),
      to: withSources(compact.to, row.to),
    };
  });
  return { data, sources };
}

function csvCell(value: unknown) {
  if (value == null) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function nationalCountyComparisonsToCsv(rows: NationalCountyComparisonRow[]) {
  const headers = [
    "state",
    "fips",
    "jurisdiction_tag",
    "county",
    "direction",
    "from_year",
    "from_dem_candidate",
    "from_dem_votes",
    "from_rep_candidate",
    "from_rep_votes",
    "from_other_votes",
    "from_total_votes",
    "from_dem_margin_votes",
    "from_dem_margin_pct",
    "to_year",
    "to_dem_candidate",
    "to_dem_votes",
    "to_rep_candidate",
    "to_rep_votes",
    "to_other_votes",
    "to_total_votes",
    "to_dem_margin_votes",
    "to_dem_margin_pct",
    "margin_swing_pct",
    "total_vote_change",
    "total_vote_change_pct",
    "turnout_ballots_change",
    "turnout_ballots_change_pct",
    "confidence",
    "caveat",
    "from_source_id",
    "from_source_url",
    "to_source_id",
    "to_source_url",
    "from_ballots_cast",
    "from_registered_voters",
    "from_turnout_pct",
    "from_denominator_note",
    "to_ballots_cast",
    "to_registered_voters",
    "to_turnout_pct",
    "to_denominator_note",
  ];
  const lines = rows.map((row) => [
    row.state,
    row.fips,
    row.jurisdictionTag,
    row.county,
    row.direction,
    row.from.year,
    row.from.demCandidate,
    row.from.demVotes,
    row.from.repCandidate,
    row.from.repVotes,
    row.from.otherVotes,
    row.from.totalVotes,
    row.from.demMarginVotes,
    row.from.demMarginPct,
    row.to.year,
    row.to.demCandidate,
    row.to.demVotes,
    row.to.repCandidate,
    row.to.repVotes,
    row.to.otherVotes,
    row.to.totalVotes,
    row.to.demMarginVotes,
    row.to.demMarginPct,
    row.marginSwingPct,
    row.totalVoteChange,
    row.totalVoteChangePct,
    row.turnoutBallotsChange,
    row.turnoutBallotsChangePct,
    row.confidence,
    row.caveat,
    row.from.sourceId,
    row.from.sourceUrl,
    row.to.sourceId,
    row.to.sourceUrl,
    row.from.turnout?.ballotsCast,
    row.from.turnout?.registeredVoters,
    row.from.turnout?.turnoutPct,
    row.from.turnout?.denominatorNote,
    row.to.turnout?.ballotsCast,
    row.to.turnout?.registeredVoters,
    row.to.turnout?.turnoutPct,
    row.to.turnout?.denominatorNote,
  ].map(csvCell).join(","));

  return [headers.join(","), ...lines].join("\r\n");
}
