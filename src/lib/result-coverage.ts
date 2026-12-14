import type { CapabilitySummary, CompletenessSummary, CoverageStatus, CoverageSummary, ResultRow, SourceSummary } from "./types";
import { summarizeDisplay } from "./election-calculations.ts";

type FamilyCounts = Pick<CompletenessSummary, "reviewRowCount" | "turnoutRowCount" | "historicalRowCount" | "equipmentRowCount">;

// Compare only requested 2024 families and the all-years historical extract.
export function matchesWorkspaceCounts(expected: FamilyCounts | undefined, read: Partial<FamilyCounts>) {
  if (!expected) return false;
  return (Object.keys(read) as (keyof FamilyCounts)[]).every(key => read[key] === expected[key]);
}

export const coverageLabels: Record<CoverageStatus, string> = {
  verified: "Verified", partial: "Partial", unverified: "Unverified", unavailable: "Unavailable", sample: "Sample data",
};

export type ImportValidation = {
  passed: boolean;
  errors: string[];
  warnings: string[];
  metrics: Record<string, unknown>;
};

function positiveCount(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function assessCoverage(input: {
  state: string; year: number; results: ResultRow[]; statewideRows: ResultRow[];
  summary?: ReturnType<typeof summarizeDisplay>;
  sources: SourceSummary[]; report: ImportValidation | null; capabilities: CapabilitySummary;
}): CoverageSummary {
  const { state, year, results, statewideRows, sources, report, capabilities } = input;
  const expectedJurisdictions = positiveCount(report?.metrics.expectedJurisdictions);
  const { loadedJurisdictions, totalVotes, candidateTotals } = input.summary ?? summarizeDisplay(results, statewideRows);
  const errors = [...(report?.errors ?? [])];
  const warnings = [...(report?.warnings ?? [])];
  const expectedVotes = positiveCount(report?.metrics.nativeResultTotalVotes);
  const expectedRows = positiveCount(report?.metrics.expectedResultRows);
  const nativeRows = positiveCount(report?.metrics.nativeResultRows);
  const loadedSources = new Set(sources.filter(s => s.status === "loaded" && s.sourceUrl.trim()).map(s => s.id));
  if (!results.length) {
    warnings.push("No presidential results are available for this selection.");
  } else {
    if (report && !report.passed) errors.push("Import validation failed.");
    if (expectedJurisdictions !== null && expectedJurisdictions !== loadedJurisdictions) {
      errors.push(`Loaded ${loadedJurisdictions} of ${expectedJurisdictions} expected jurisdictions.`);
    }
    if (loadedJurisdictions !== results.length) errors.push("Multiple results share a jurisdiction.");
    // Native packages may contain several grains. Never compare candidate or
    // county counts directly with the number of rows in the entire package.
    if (expectedRows && nativeRows && expectedRows !== nativeRows) errors.push("Native result count does not reconcile.");
    if (expectedVotes && totalVotes !== expectedVotes) {
      errors.push("Displayed presidential vote total does not reconcile with the import.");
    }
    if (statewideRows.some(row => !loadedSources.has(row.sourceId))) errors.push("A result lacks a linked, loaded source.");
    if (!candidateTotals.length) errors.push("Candidate counts are incomplete or ambiguous.");
    if (!expectedJurisdictions || !expectedVotes || !capabilities.certifiedResults) {
      warnings.push("Insufficient matching import evidence to verify presidential coverage.");
    }
  }
  const status: CoverageStatus = !results.length ? "unavailable" : errors.length ? "partial"
    : report?.passed && expectedJurisdictions && expectedVotes && capabilities.certifiedResults ? "verified" : "unverified";
  return {
    state, year, expectedJurisdictions, loadedJurisdictions, resultRows: results.length,
    sourceCount: sources.length, validation: { status, passed: status === "verified", warnings, errors },
    capabilities: { ...capabilities, certifiedResults: status === "verified" },
  };
}
