import {
  classifyDataConfidence,
  combineDataConfidence,
  type DataConfidence,
} from "./data-confidence.ts";
import {
  jurisdictionTagForRow,
  type CanonicalJurisdiction,
} from "./jurisdiction-tags.ts";
import { supportedPresidentialYears, type SupportedPresidentialYear } from "./api-version.ts";
import { stateNameForCode } from "./us-states.ts";
import { recordedSourceLocation } from "./source-location.ts";
import { calculateVotes, isVoteCount, type VoteCounts } from "./election-calculations.ts";
import {
  countyTurnoutEligible, historicalCountyEligible, historicalSourceId, presidentialCandidates, presidentialCounts, presidentialRows,
  countyCandidateDetailSuppressed, withheldCountyVotes,
} from "./state-year-results.ts";
import type {
  AnalysisIndicator,
  EquipmentRowSummary,
  HistoricalResultRowSummary,
  ResultRow,
  SourceSummary,
  TurnoutRowSummary,
  VoteMethodRowSummary,
} from "./types.ts";

export type CountyProfileYear = SupportedPresidentialYear;
export type CountyHistoryRange = "standard" | "all";

// The original v1 array positions are part of the default county API contract.
export function countyProfileYears(range: CountyHistoryRange) {
  return range === "all" ? supportedPresidentialYears : supportedPresidentialYears.filter(year => year >= 2016);
}

export type CountySourceReference = {
  authority: string;
  category: string;
  year: CountyProfileYear;
  confidence: string;
  id: string;
  sourceUrl: string;
  status: string;
  title: string;
};

export type CountyElectionHistory = {
  sourceLocation?: string;
  available: boolean;
  candidateDetailSuppressed?: true;
  candidateLabels: { dem: string; rep: string };
  caveats: string[];
  confidence: DataConfidence;
  demSharePct: number | null;
  demVotes: number | null;
  leader: "Democratic" | "Republican" | "Tie" | null;
  marginPct: number | null;
  marginVotes: number | null;
  otherVotes: number | null;
  repSharePct: number | null;
  repVotes: number | null;
  source: CountySourceReference | null;
  sourceLevel: string;
  totalVotes: number | null;
  year: CountyProfileYear;
};

export type CountyTurnoutContext = {
  available: boolean;
  ballotsCast: number | null;
  confidence: DataConfidence;
  denominatorNotes: string[];
  level: string;
  registeredVoters: number | null;
  rowCount: number;
  source: CountySourceReference | null;
  turnoutPct: number | null;
  warningRequired: boolean;
  year: CountyProfileYear;
};

export type CountyEquipmentContext = EquipmentRowSummary & {
  confidence: DataConfidence;
};

export type CountyVoteMethodContext = VoteMethodRowSummary & {
  confidence: DataConfidence;
  jurisdictionTag: string;
};

export type CountyProfile = {
  aliases: string[];
  advisoryIndicators: AnalysisIndicator[];
  caveats: string[];
  confidence: DataConfidence;
  displayName: string;
  equipment: CountyEquipmentContext[];
  fips: string;
  geographyLevel: string;
  geometrySource: string;
  history: CountyElectionHistory[];
  jurisdictionTag: string;
  sources: CountySourceReference[];
  state: string;
  stateName: string;
  turnout: CountyTurnoutContext;
  turnoutHistory: CountyTurnoutContext[];
  voteMethods: CountyVoteMethodContext[];
};

export type CountyProfileBuildInput = {
  county: CanonicalJurisdiction;
  currentResults: ResultRow[];
  equipmentRows: EquipmentRowSummary[];
  historicalRows: HistoricalResultRowSummary[];
  indicators: AnalysisIndicator[];
  sources: SourceSummary[];
  turnoutRows: TurnoutRowSummary[];
  voteMethodRows: VoteMethodRowSummary[];
};

function uniqueStrings(values: Array<string | null | undefined>) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value))));
}

function roundedPct(numerator: number, denominator: number) {
  return denominator > 0 ? Number(((numerator / denominator) * 100).toFixed(2)) : null;
}

function sourceReference(
  year: CountyProfileYear,
  sourceId: string | null | undefined,
  sources: SourceSummary[],
  fallback?: Partial<CountySourceReference>,
): CountySourceReference | null {
  const normalizedId = String(sourceId || "").trim();
  const matches = sources.filter(row => row.id === normalizedId && row.electionYear === year);
  const source = matches.length === 1 ? matches[0] : undefined;
  if (source) {
    return {
      year,
      authority: source.authority,
      category: source.category,
      confidence: source.confidence,
      id: source.id,
      sourceUrl: fallback?.sourceUrl || source.sourceUrl,
      status: source.status,
      title: source.title,
    };
  }
  if (!normalizedId && !fallback?.sourceUrl && !fallback?.title) {
    return null;
  }
  return {
    year,
    authority: fallback?.authority ?? "Authority unavailable",
    category: fallback?.category ?? "Election data source",
    confidence: fallback?.confidence ?? "See the state source package for provenance and caveats.",
    id: normalizedId || fallback?.id || "source-reference",
    sourceUrl: fallback?.sourceUrl ?? "",
    status: fallback?.status ?? "loaded",
    title: fallback?.title ?? (normalizedId || "Source reference"),
  };
}

function tagForRow(row: {
  jurisdictionCode: string;
  jurisdictionName: string;
  jurisdictionTag?: string | null;
  level?: string | null;
  state: string;
}) {
  return row.jurisdictionTag ?? jurisdictionTagForRow({
    jurisdictionCode: row.jurisdictionCode,
    jurisdictionName: row.jurisdictionName,
    level: row.level,
    state: row.state,
  });
}

function tagForVoteMethod(row: VoteMethodRowSummary) {
  return row.jurisdictionTag
    ?? jurisdictionTagForRow({
      jurisdictionCode: row.jurisdictionCode,
      jurisdictionName: row.jurisdictionName,
      level: row.level,
      state: row.state,
    })
    ?? jurisdictionTagForRow({
      jurisdictionCode: row.jurisdictionCode,
      jurisdictionName: row.county,
      level: "county",
      state: row.state,
    });
}

function metricCaveats(metrics: Record<string, unknown>) {
  return uniqueStrings(
    ["caveat", "note", "notes", "warning", "sourceNote", "reconciliationNote"]
      .flatMap((key) => {
        const value = metrics[key];
        if (Array.isArray(value)) return value.map(String);
        return typeof value === "string" ? [value] : [];
      }),
  );
}

function historyMath(input: VoteCounts & { candidateDetailSuppressed?: true }) {
  const outcome = calculateVotes(input);
  const leader = outcome?.leader === "dem" ? "Democratic" as const
    : outcome?.leader === "rep" ? "Republican" as const
    : outcome?.leader === "tie" ? "Tie" as const : null;
  const displayPct = (value?: number | null) => value == null ? null : Number(value.toFixed(2));
  return {
    available: outcome?.complete ?? false,
    ...(input.candidateDetailSuppressed && { candidateDetailSuppressed: true as const }),
    demSharePct: displayPct(outcome?.demSharePct),
    demVotes: outcome ? input.demVotes : null,
    leader,
    marginPct: displayPct(outcome?.marginPct),
    marginVotes: outcome?.margin ?? null,
    otherVotes: outcome?.other ?? null,
    repSharePct: displayPct(outcome?.repSharePct),
    repVotes: outcome ? input.repVotes : null,
    totalVotes: outcome?.total ?? null,
  };
}

function unavailableHistory(year: CountyProfileYear, caveat: string): CountyElectionHistory {
  return {
    available: false,
    candidateLabels: presidentialCandidates[year],
    caveats: [caveat],
    confidence: classifyDataConfidence({ available: false, caveat }),
    demSharePct: null,
    demVotes: null,
    leader: null,
    marginPct: null,
    marginVotes: null,
    otherVotes: null,
    repSharePct: null,
    repVotes: null,
    source: null,
    sourceLevel: "county",
    totalVotes: null,
    year,
  };
}

export function historyForYear(
  input: Pick<CountyProfileBuildInput, "county" | "sources" | "currentResults" | "historicalRows">,
  year: CountyProfileYear,
): CountyElectionHistory {
  const { county, sources } = input;
  if (year === 2024) {
    const rows = presidentialRows(input.currentResults, county.state, year)
      .filter(candidate => candidate.level === "county" && tagForRow(candidate) === county.jurisdictionTag);
    if (rows.length !== 1) {
      return unavailableHistory(year, `No unique 2024 presidential result is joined to ${county.jurisdictionTag}.`);
    }
    const [row] = rows;
    const suppressed = countyCandidateDetailSuppressed(row.resultStatus, Object.keys(row.votes));
    const result = historyMath(suppressed ? withheldCountyVotes(row.totalVotes) : presidentialCounts(row, year));
    const source = sourceReference(year, row.sourceId, sources);
    const caveats = uniqueStrings([
      suppressed ? "Candidate detail withheld by the source."
        : !result.available ? "The current result row does not expose both major-party vote buckets and a total." : "",
      source?.confidence,
    ]);
    const confidence = classifyDataConfidence({
      available: result.available,
      caveat: caveats[0],
      jurisdictionTag: county.jurisdictionTag,
      sourceConfidence: source?.confidence,
      sourceLevel: row.level,
      sourceStatus: source?.status,
    });

    return {
      ...result,
      candidateLabels: presidentialCandidates[year],
      caveats,
      confidence,
      source,
      sourceLevel: row.level,
      year,
    };
  }

  const tagged = input.historicalRows.filter(candidate =>
    candidate.state === county.state && candidate.electionYear === year && candidate.jurisdictionTag === county.jurisdictionTag,
  );
  const rows = tagged.filter(historicalCountyEligible);
  if (rows.length !== 1) {
    const reason = rows.length > 1
      ? "Multiple county results share this identifier; none was selected."
      : tagged.length
        ? "Only other reporting levels carry this county tag. They are not county totals."
        : "No presidential result is linked to this county identifier.";
    return unavailableHistory(year, `${year}: ${reason}`);
  }
  const [row] = rows;

  const suppressed = countyCandidateDetailSuppressed(row.metrics.resultStatus, []);
  const result = historyMath(suppressed ? withheldCountyVotes(row.totalVotes) : row);
  const metricsSourceUrl = typeof row.metrics.sourceUrl === "string"
    ? row.metrics.sourceUrl
    : typeof row.metrics.source_url === "string" ? row.metrics.source_url : "";
  const source = sourceReference(year, historicalSourceId(row), sources, {
    sourceUrl: metricsSourceUrl,
  });
  const caveats = uniqueStrings([
    ...metricCaveats(row.metrics),
    suppressed ? "Candidate detail withheld by the source."
      : !result.available ? "One or more required historical vote fields are missing." : "",
    source?.confidence,
  ]);
  const confidence = classifyDataConfidence({
    available: result.available,
    caveat: caveats[0],
    jurisdictionTag: county.jurisdictionTag,
    rowMethod: row.rowMethod,
    sourceConfidence: source?.confidence,
    sourceLevel: row.sourceLevel,
    sourceStatus: source?.status,
  });

  return {
    ...result,
    candidateLabels: presidentialCandidates[year],
    caveats,
    confidence,
    source,
    sourceLevel: row.sourceLevel,
    year,
    sourceLocation: recordedSourceLocation(row.metrics),
  };
}

function buildTurnout(input: CountyProfileBuildInput, year: CountyProfileYear): CountyTurnoutContext {
  const { county } = input;
  // A parent tag alone does not establish complete, non-overlapping local coverage.
  const rows = input.turnoutRows.filter(row =>
    row.state === county.state && row.electionYear === year &&
    countyTurnoutEligible(row) &&
    tagForRow(row) === county.jurisdictionTag,
  );
  const [row] = rows;
  if (rows.length !== 1 || !isVoteCount(row.ballotsCast)) {
    const caveat = rows.length > 1
      ? `Multiple ${year} county turnout rows match. They have not been added together.`
      : `No usable ${year} county turnout row is joined to ${county.jurisdictionTag}.`;
    return {
      available: false, ballotsCast: null, registeredVoters: null, turnoutPct: null,
      confidence: classifyDataConfidence({ available: false, caveat }),
      denominatorNotes: [caveat], level: "unavailable", rowCount: rows.length,
      source: null, warningRequired: rows.length > 0, year,
    };
  }
  const source = sourceReference(year, row.sourceId, input.sources);
  const denominator = isVoteCount(row.registeredVoters) ? row.registeredVoters : null;
  const reported = row.turnoutPct;
  const turnoutPct = denominator !== null
    ? roundedPct(row.ballotsCast, denominator)
    : reported != null && Number.isFinite(reported) && reported >= 0 ? reported : null;
  const warningRequired = row.warningRequired || !denominator || !row.denominatorNote.trim();
  const caveat = row.warningRequired
    ? "The source marks this turnout denominator as warning-required; read the denominator note before comparing rates."
    : warningRequired ? "A documented, positive turnout denominator is unavailable." : row.denominatorNote;
  return {
    available: true, ballotsCast: row.ballotsCast, registeredVoters: denominator,
    turnoutPct, year, source, warningRequired, rowCount: 1, level: row.level,
    denominatorNotes: uniqueStrings([row.denominatorNote, warningRequired ? caveat : null]),
    confidence: classifyDataConfidence({
      available: true, caveat, jurisdictionTag: county.jurisdictionTag,
      rowMethod: "reported turnout row",
      sourceConfidence: warningRequired ? `partial ${source?.confidence ?? ""}` : source?.confidence,
      sourceLevel: row.level, sourceStatus: source?.status,
    }),
  };
}

function buildVoteMethods(input: CountyProfileBuildInput): CountyVoteMethodContext[] {
  const matching = input.voteMethodRows
    .map((row) => ({ row, tag: tagForVoteMethod(row) }))
    .filter((entry): entry is { row: VoteMethodRowSummary; tag: string } =>
      entry.tag === input.county.jurisdictionTag,
    );
  const byMethod = new Map<string, VoteMethodRowSummary[]>();
  for (const { row } of matching) {
    byMethod.set(row.method, [...(byMethod.get(row.method) ?? []), row]);
  }

  return Array.from(byMethod.values())
    .map((rows) => {
      const first = rows[0];
      const reported = rows.filter((row) => row.voters !== null);
      const voters = reported.length
        ? reported.reduce((sum, row) => sum + (row.voters ?? 0), 0)
        : null;
      const denominatorRows = reported.filter((row) => row.totalVoters !== null);
      const totalVoters = denominatorRows.length === reported.length && denominatorRows.length
        ? denominatorRows.reduce((sum, row) => sum + (row.totalVoters ?? 0), 0)
        : null;
      const aggregated = rows.length > 1;
      const partial = reported.length !== rows.length;
      const available = voters !== null;
      const caveat = partial
        ? ["Only", reported.length, "of", rows.length, "tagged source rows report this vote method."].join(" ")
        : aggregated
          ? [rows.length, "tagged source rows were reproducibly summed to county context."].join(" ")
          : first.valueStatus && first.valueStatus !== "reported"
            ? first.valueStatus
            : null;
      const valueStatus = !available ? "unavailable" : partial ? "partial" : aggregated ? "derived" : first.valueStatus;
      const methodSharePct = voters !== null && totalVoters && totalVoters > 0
        ? roundedPct(voters, totalVoters)
        : rows.length === 1
          ? first.methodSharePct
          : null;
      const confidence = classifyDataConfidence({
        available,
        caveat,
        jurisdictionTag: input.county.jurisdictionTag,
        rowMethod: aggregated ? "aggregated tagged vote-method rows" : "reported vote-method row",
        sourceConfidence: valueStatus,
        sourceLevel: aggregated ? "county aggregate from local rows" : first.level,
        sourceStatus: first.sourceStatus,
      });

      return {
        ...first,
        confidence,
        county: input.county.displayName,
        id: [first.state, first.electionYear, input.county.fips, first.method].join("-"),
        jurisdictionCode: input.county.fips,
        jurisdictionName: input.county.displayName,
        jurisdictionTag: input.county.jurisdictionTag,
        level: aggregated ? "county_aggregate" : first.level,
        localUnit: aggregated ? [rows.length, "tagged source jurisdictions"].join(" ") : first.localUnit,
        methodSharePct,
        sourceField: uniqueStrings(rows.map((row) => row.sourceField)).join("; "),
        totalVoters,
        valueStatus,
        voters,
      };
    })
    .sort((left, right) => left.methodLabel.localeCompare(right.methodLabel));
}
function profileCaveats(county: CanonicalJurisdiction, history: CountyElectionHistory[]) {
  return uniqueStrings([
    county.caveat,
    county.level === "county_equivalent"
      ? "This Census county equivalent is presented under the same county:<GEOID> contract as counties."
      : "",
    county.state === "AK"
      ? "Alaska election reporting units do not have a reviewed crosswalk to the 30 current borough and census-area FIPS units, so no county-equivalent vote allocation is inferred."
      : "",
    county.state === "CT"
      ? "Connecticut uses current planning-region county-equivalent FIPS. Historical profile rows are reproducible aggregates of official town results to those regions."
      : "",
    county.state === "ME"
      ? "Maine State UOCAVA is an intentional non-geographic row and is not allocated to any county profile."
      : "",
    county.state === "RI"
      ? "Rhode Island Federal Precincts is an intentional non-geographic row and is not allocated to any county profile."
      : "",
    county.fips === "15005"
      ? "Kalawao County presidential rows use the official Hawaii precinct 13-09 assignment to county FIPS 15005. The Hawaii Office turnout table does not report a separate Kalawao denominator."
      : "",
    ...history.filter((row) => !row.available).flatMap((row) => row.caveats),
  ]);
}

export function buildCountyProfile(input: CountyProfileBuildInput, range: CountyHistoryRange = "standard"): CountyProfile {
  const years = countyProfileYears(range);
  const history = years.map((year) => historyForYear(input, year));
  const turnoutHistory = years.map(year => buildTurnout(input, year));
  const equipment = input.equipmentRows
    .filter((row) => row.state === input.county.state && row.electionYear === 2024 && tagForRow(row) === input.county.jurisdictionTag)
    .map((row) => ({
      ...row,
      confidence: classifyDataConfidence({
        available: true,
        caveat: row.uniformityNote,
        jurisdictionTag: input.county.jurisdictionTag,
        sourceConfidence: "contextual supplemental election-administration metadata",
        sourceLevel: row.sourceGranularity,
      }),
    }));
  const voteMethods = buildVoteMethods(input);
  const advisoryIndicators = input.indicators.filter((row) => tagForRow(row) === input.county.jurisdictionTag);
  const sourceRows = [
    ...history.map((row) => row.source),
    ...turnoutHistory.map(row => row.source),
    ...equipment.map((row) => sourceReference(2024, row.sourceId, input.sources, {
      category: "Election equipment context",
      sourceUrl: row.sourceUrl,
      title: row.sourceId,
    })),
    ...voteMethods.map((row) => sourceReference(2024, row.sourceId, input.sources, {
      category: "Vote-method context",
      sourceUrl: row.sourceUrl,
      status: row.sourceStatus,
      title: row.sourceId,
    })),
  ].filter((row): row is CountySourceReference => Boolean(row));
  const sources = Array.from(new Map(sourceRows.map((row) => [JSON.stringify([row.year, row.id, row.sourceUrl]), row])).values());

  const availableHistory = history.filter((row) => row.available);
  const historyConfidence = availableHistory.length === 0
    ? classifyDataConfidence({
        available: false,
        caveat: "No presidential year has a comparable canonical county row.",
      })
    : history.some((row) => !row.available)
      ? combineDataConfidence([
          ...availableHistory.map((row) => row.confidence),
          classifyDataConfidence({
            available: true,
            caveat: "At least one requested presidential year is unavailable.",
            sourceConfidence: "partial coverage",
          }),
        ])
      : combineDataConfidence(availableHistory.map((row) => row.confidence));
  return {
    aliases: uniqueStrings(input.county.aliases.filter((alias) => alias !== input.county.displayName)),
    advisoryIndicators,
    caveats: profileCaveats(input.county, history),
    confidence: historyConfidence,
    displayName: input.county.displayName,
    equipment,
    fips: input.county.fips,
    geographyLevel: input.county.level,
    geometrySource: input.county.source,
    history,
    jurisdictionTag: input.county.jurisdictionTag,
    sources,
    state: input.county.state,
    stateName: stateNameForCode(input.county.state),
    turnout: turnoutHistory.find(row => row.year === 2024)!,
    turnoutHistory,
    voteMethods,
  };
}
