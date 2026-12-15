import type { ReviewRowSummary } from "./types";
import { isComparableDownBallotRow } from "./analysis-indicators.ts";

// Keep the same exclusions as the indicator calculator, including one-sided
// races and rows covering multiple House districts, even after compaction.
export function hasComparableGaps(row: ReviewRowSummary) {
  if (row.demDropoff == null || row.repDropoff == null ||
      !Number.isFinite(row.demDropoff) || !Number.isFinite(row.repDropoff) ||
      row.metrics.comparisonExcluded === true || row.metrics.coverageMode === "mixed") return false;
  return isComparableDownBallotRow({
    ...row.metrics, county: row.jurisdictionName, localUnit: row.localUnit, sourceId: row.sourceId,
    demDropoff: row.demDropoff, repDropoff: row.repDropoff,
  });
}

/**
 * Keep the workspace's browser payload small without changing the public API.
 * Imported review metrics also contain complete normalized source rows, whose
 * values are already present in the top-level review fields.
 */
export function compactWorkspaceReviewRows(
  rows: ReviewRowSummary[],
  tab: string,
): ReviewRowSummary[] {
  return rows.map((row) => {
    const metrics: Record<string, unknown> = {};
    for (const key of ["coverageMode", "comparisonContest"]) {
      if (typeof row.metrics[key] === "string") {
        metrics[key] = row.metrics[key];
      }
    }

    // A compact label alone cannot reproduce a candidate-presence exclusion.
    if (Number.isFinite(row.demDropoff) && Number.isFinite(row.repDropoff) && !hasComparableGaps(row)) {
      metrics.comparisonExcluded = true;
    }

    // Historical charts need the source-backed participation proxy as well.
    // Retain it intact so its calculation and provenance stay unchanged.
    if (tab === "history" && row.metrics.presidentialParticipationProxy != null) {
      metrics.presidentialParticipationProxy = row.metrics.presidentialParticipationProxy;
    }

    return { ...row, metrics };
  });
}
