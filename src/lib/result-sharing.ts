import { publicSourceUrl } from "./seo.ts";
import { candidateNamesForYear, countyCandidateDetailSuppressed } from "./state-year-results.ts";
import { supportedPresidentialYears } from "./api-version.ts";
import type { CountyTurnoutSnapshot } from "./national-county-comparison";
import type { CountyElectionHistory, CountyProfile, CountyTurnoutContext } from "./county-profile-core";
import { resultCountyFips } from "./county-navigation.ts";
import { workspaceNavigationHref, type WorkspaceMapMode } from "./workspace-navigation.ts";
import type { SupportedPresidentialYear } from "./api-version";
import type { ResultRow, SourceSummary } from "./types";

export type CitationSource = {
  id?: string | null;
  title?: string | null;
  authority?: string | null;
  sourceUrl?: string | null;
};

export type CitationResult = {
  jurisdiction: string;
  state: string;
  identifier: string;
  contest: string;
  year: number;
  total: number | null;
  votes?: Record<string, number | null>;
  parties?: { dem: string; rep: string };
  suppressed?: boolean;
  turnout?: CountyTurnoutSnapshot | null;
  turnoutUrl?: string | null;
  sourceLocation?: string;
  source: CitationSource;
  note?: string;
};

// Historical views can carry an administrative source list for another year.
// Do not borrow that year's documents, even if a slug has been reused.
export function resultSources(sources: SourceSummary[], state: string, year: number) {
  const index = new Map<string, SourceSummary>();
  const seen = new Set<string>();
  for (const source of sources) {
    if (source.state !== state || source.electionYear !== year || !source.id) continue;
    // Require the exact document ID recorded on the result. Never choose
    // between duplicate IDs by array order or infer a match from a suffix.
    if (seen.has(source.id)) index.delete(source.id);
    else index.set(source.id, source);
    seen.add(source.id);
  }
  return index;
}

export function citeMapRow(row: ResultRow, source?: CitationSource, note?: string): CitationResult {
  const suppressed = countyCandidateDetailSuppressed(row.resultStatus, Object.keys(row.votes));
  const year = supportedPresidentialYears.find(year => year === row.year);
  const names = year && row.office.toLowerCase() === "president" ? candidateNamesForYear(year) : undefined;
  const fips = resultCountyFips(row);
  return {
    jurisdiction: row.jurisdictionName, state: row.state, year: row.year,
    identifier: fips ? "FIPS " + fips : `${row.level.replaceAll("_", " ")} ${row.jurisdictionCode}`,
    contest: row.office.toLowerCase() === "president" ? "President" : row.office,
    total: row.totalVotes, votes: suppressed ? undefined : row.votes,
    suppressed, parties: names && Object.keys(row.votes).every(key => [names.dem, names.rep, "Other"].includes(key)) ? names : undefined,
    source: { ...source, id: source?.id || row.sourceId },
    sourceLocation: row.sourceLocation,
    note: suppressed ? "Candidate detail suppressed by the source." : note,
  };
}

export function countyTurnoutInputs(turnout?: CountyTurnoutContext): CountyTurnoutSnapshot | null {
  return turnout?.available && turnout.ballotsCast != null ? {
    ballotsCast: turnout.ballotsCast, registeredVoters: turnout.registeredVoters, turnoutPct: turnout.turnoutPct,
    denominatorNote: turnout.denominatorNotes.join(" "), warningRequired: turnout.warningRequired, level: turnout.level,
  } : null;
}

export function citeCountyYear(profile: CountyProfile, row: CountyElectionHistory): CitationResult {
  const turnout = profile.turnoutHistory.find(item => item.year === row.year);
  return {
    jurisdiction: profile.displayName, state: profile.state, identifier: "FIPS " + profile.fips,
    contest: "President", year: row.year, total: row.totalVotes, parties: row.candidateLabels,
    votes: { [row.candidateLabels.dem]: row.demVotes, [row.candidateLabels.rep]: row.repVotes, Other: row.otherVotes },
    suppressed: row.candidateDetailSuppressed, source: row.source ?? {}, sourceLocation: row.sourceLocation,
    note: row.caveats.join(" "),
    turnout: countyTurnoutInputs(turnout),
    turnoutUrl: turnout?.source?.sourceUrl,
  };
}

export function mapResultHref(row: ResultRow, year: SupportedPresidentialYear, mode: WorkspaceMapMode, method?: string) {
  const fips = resultCountyFips(row);
  const path = workspaceNavigationHref({ state: row.state, year, tab: "map", mode, fips });
  const params = new URLSearchParams(path.slice(2));
  if (!fips) params.set("unit", unitKey(row));
  if (mode === "method" && method) params.set("method", method);
  return `/?${params}`;
}

export function unitKey(row: ResultRow) {
  return `${row.level}:${row.jurisdictionCode}`;
}

export function sharedUnit(rows: ResultRow[], key: string | null) {
  if (!key) return undefined;
  const matches = rows.filter(row => !resultCountyFips(row) && unitKey(row) === key);
  return matches.length === 1 ? matches[0] : undefined;
}

const count = (n: number | null) => n == null ? "Unavailable" : n.toLocaleString("en-US");

export function formatCitation(results: CitationResult[], revision?: string) {
  const lines = results.map(row => {
    const { source } = row;
    const candidates = Object.entries(row.suppressed ? {} : row.votes ?? {}).map(([name, n]) => `${name}: ${count(n)}`);
    return [
      `${row.jurisdiction}, ${row.state} (${row.identifier}) — ${row.year} ${row.contest}`,
      [`Total votes: ${count(row.total)}`, ...candidates].join("; "),
      row.note,
      `Source: ${source.authority?.trim() || "Authority unavailable"}${source.title ? " — " + source.title : ""}`,
      `Source ID: ${source.id || "Unavailable"}`,
      `Original document: ${publicSourceUrl(source.sourceUrl) ?? "URL unavailable"}`,
      row.sourceLocation,
      publicSourceUrl(row.turnoutUrl) && `Turnout document: ${publicSourceUrl(row.turnoutUrl)}`,
    ].filter(Boolean).join("\n");
  });
  const marker = revision === "seed-data" ? " (sample data)" : "";
  return [...lines, `Civic Result Maps · Data revision: ${revision || "Unavailable"}${marker}`].join("\n\n");
}
