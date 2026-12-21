import { isSupportedPresidentialYear } from "./api-version";
import { listAllHistoricalRows } from "./complete-rows";
import { currentDataSource, loadCoverageEvidence, listResults, listSources, listStates } from "./data-access";
import { summarizeDisplay } from "./election-calculations";
import { assessCoverage } from "./result-coverage";
import { getCoverage } from "./seed-data";
import { historicalCountyRowsToResults, selectPresidentialDisplay } from "./state-year-results";

export type ElectionScope = { state: string; year: number };

// Keep the map's optional office picker separate from the presidential totals.
// The raw API still accepts its own explicit office and reporting level.
export async function loadPresidentialDisplay(
  scope: ElectionScope, read = listResults, includeRaces = false,
) {
  const { state, year } = scope;
  if (isSupportedPresidentialYear(year) && year !== 2024) {
    const [historicalRows, offices] = await Promise.all([
      listAllHistoricalRows({ ...scope, includeVerification: true }),
      includeRaces ? read({ ...scope, level: "county" }) : [],
    ]);
    const results = historicalCountyRowsToResults(historicalRows, year);
    return {
      historicalRows, results, statewideRows: results, summary: summarizeDisplay(results, results),
      raceResults: offices.filter(row => row.office.trim().toLowerCase() !== "president"),
    };
  }
  const rows = await read({
    ...scope, includeCountyRaces: includeRaces,
    level: "county",
  });
  const display = selectPresidentialDisplay(rows, state, year);
  return {
    ...display, summary: summarizeDisplay(display.results, display.statewideRows),
    historicalRows: [], raceResults: includeRaces ? rows.filter(row => row.level === "county") : [],
  };
}

// The API caches its final coverage envelope; the workspace supplies its
// revision-keyed readers instead. Neither path re-fetches results or sources.
export async function loadElectionOverview(
  scope: ElectionScope, readers = { listResults, listStates, listSources }, includeRaces = false,
) {
  const sample = currentDataSource() === "seed-fallback";
  const [states, sources, display, evidence] = await Promise.all([
    readers.listStates(),
    readers.listSources(scope),
    loadPresidentialDisplay(scope, readers.listResults, includeRaces),
    sample ? null : loadCoverageEvidence(scope),
  ]);
  const selected = states.find(state => state.code === scope.state);
  const coverage = !selected ? null : evidence
    ? assessCoverage({ ...scope, ...display, sources, ...evidence })
    : getCoverage(scope.state, scope.year);
  return { states, selected, sources, display, coverage };
}

export async function getCoverageSummary(scope: ElectionScope) {
  return (await loadElectionOverview(scope)).coverage;
}
