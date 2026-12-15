import { publicSourceUrl } from "./seo.ts";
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
  const suppressed = row.resultStatus === "candidate_detail_suppressed";
  const fips = resultCountyFips(row);
  return {
    jurisdiction: row.jurisdictionName, state: row.state, year: row.year,
    identifier: fips ? "FIPS " + fips : `${row.level.replaceAll("_", " ")} ${row.jurisdictionCode}`,
    contest: row.office.toLowerCase() === "president" ? "President" : row.office,
    total: row.totalVotes, votes: suppressed ? undefined : row.votes,
    source: { ...source, id: source?.id || row.sourceId },
    note: suppressed ? "Candidate detail suppressed by the source." : note,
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
    const candidates = Object.entries(row.votes ?? {}).map(([name, n]) => `${name}: ${count(n)}`);
    return [
      `${row.jurisdiction}, ${row.state} (${row.identifier}) — ${row.year} ${row.contest}`,
      [`Total votes: ${count(row.total)}`, ...candidates].join("; "),
      row.note,
      `Source: ${source.authority?.trim() || "Authority unavailable"}${source.title ? " — " + source.title : ""}`,
      `Source ID: ${source.id || "Unavailable"}`,
      `Original document: ${publicSourceUrl(source.sourceUrl) ?? "URL unavailable"}`,
    ].filter(Boolean).join("\n");
  });
  const marker = revision === "seed-data" ? " (sample data)" : "";
  return [...lines, `Civic Result Maps · Data revision: ${revision || "Unavailable"}${marker}`].join("\n\n");
}
