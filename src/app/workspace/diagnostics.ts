import type { ImportRunSummary, ReviewRowSummary } from "@/lib/types";
import { countyLevelReviewIssue } from "./review.ts";
import { hasNativeImport, hasLegacyImport, normalizePct } from "./format.ts";

type ChartQualityStatus = "ready" | "acknowledgement_required" | "blocked";

export type GraphReadinessStatus = "ready" | "partial" | "proxy" | "blocked";
export type ChartQualityDiagnostic = {
  acknowledgementKey: string;
  actionHref?: string;
  actionLabel?: string;
  checked: string[];
  issues: string[];
  readiness: GraphReadinessStatus;
  rowCount: number;
  status: ChartQualityStatus;
  summary: string;
  title: string;
};

export function linearRegression(points: Array<{ x: number; y: number }>) {
  if (points.length < 2) {
    return null;
  }

  const count = points.length;
  const sumX = points.reduce((sum, point) => sum + point.x, 0);
  const sumY = points.reduce((sum, point) => sum + point.y, 0);
  const sumXY = points.reduce((sum, point) => sum + point.x * point.y, 0);
  const sumXX = points.reduce((sum, point) => sum + point.x * point.x, 0);
  const denominator = count * sumXX - sumX * sumX;

  if (denominator === 0) {
    return null;
  }

  const slope = (count * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / count;
  return { intercept, slope };
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function percentDelta(storedShare: number | null, votes: number | null, totalVotes: number | null) {
  if (
    storedShare === null ||
    votes === null ||
    totalVotes === null ||
    !Number.isFinite(storedShare) ||
    !Number.isFinite(votes) ||
    !Number.isFinite(totalVotes) ||
    totalVotes <= 0
  ) {
    return null;
  }

  return Math.abs(storedShare - (votes / totalVotes) * 100);
}

export function chartStatusLabel(status: ChartQualityStatus) {
  if (status === "ready") {
    return "Ready";
  }

  if (status === "blocked") {
    return "Blocked";
  }

  return "Partial";
}


function graphReadinessFromChartStatus(status: ChartQualityStatus): GraphReadinessStatus {
  if (status === "ready") {
    return "ready";
  }

  if (status === "blocked") {
    return "blocked";
  }

  return "partial";
}

export function staticChartDiagnostic(input: {
  acknowledgementKey: string;
  actionHref?: string;
  actionLabel?: string;
  checked?: string[];
  issues: string[];
  readiness?: GraphReadinessStatus;
  rowCount: number;
  status?: ChartQualityStatus;
  summary: string;
  title: string;
}): ChartQualityDiagnostic {
  const status = input.status ?? (input.rowCount <= 0 ? "blocked" : input.issues.length ? "acknowledgement_required" : "ready");
  return {
    acknowledgementKey: input.acknowledgementKey,
    actionHref: input.actionHref,
    actionLabel: input.actionLabel,
    checked: input.checked ?? [],
    issues: input.issues,
    readiness: input.readiness ?? graphReadinessFromChartStatus(status),
    rowCount: input.rowCount,
    status,
    summary: input.summary,
    title: input.title,
  };
}

export function buildVoteShareScatterDiagnostic(input: {
  importRuns: ImportRunSummary[];
  jurisdictionName: string;
  resultJurisdictions: number;
  reviewJurisdictions: number;
  rows: ReviewRowSummary[];
  scatterRows: ReviewRowSummary[];
  stateCode: string;
}): ChartQualityDiagnostic {
  const checked: string[] = [];
  const issues: string[] = [];
  const sourceIds = new Set(input.rows.map((row) => row.sourceId).filter(Boolean));
  const shareMismatchRows = input.rows.filter((row) => {
    const harrisDelta = percentDelta(row.harrisShare, row.harrisVotes, row.totalVotes);
    const trumpDelta = percentDelta(row.trumpShare, row.trumpVotes, row.totalVotes);
    return (harrisDelta !== null && harrisDelta > 0.15) || (trumpDelta !== null && trumpDelta > 0.15);
  });
  const missingInputRows = input.rows.filter(
    (row) =>
      row.harrisVotes === null ||
      row.trumpVotes === null ||
      row.totalVotes === null ||
      row.harrisShare === null ||
      row.trumpShare === null,
  );
  const nonPositiveRows = input.rows.filter(
    (row) => (row.harrisVotes ?? 0) <= 0 || (row.trumpVotes ?? 0) <= 0 || (row.totalVotes ?? 0) <= 0,
  );

  if (input.scatterRows.length > 0) {
    checked.push(`${input.scatterRows.length.toLocaleString()} rows have both candidate vote counts and vote shares.`);
  }

  if (shareMismatchRows.length === 0) {
    checked.push("Stored Harris and Trump shares match candidate votes divided by total row votes within 0.15 percentage points.");
  } else {
    issues.push(
      `${shareMismatchRows.length.toLocaleString()} rows have stored vote shares that do not match the loaded vote totals.`,
    );
  }

  if (missingInputRows.length > 0) {
    issues.push(`${missingInputRows.length.toLocaleString()} rows are missing candidate votes, total votes, or stored shares.`);
  }

  if (nonPositiveRows.length > 0) {
    issues.push(`${nonPositiveRows.length.toLocaleString()} rows have zero or non-positive candidate/total vote values and are omitted.`);
  }

  const countyIssue = countyLevelReviewIssue(input.rows);
  if (countyIssue) {
    issues.push(countyIssue);
  }

  if (input.resultJurisdictions > 0 && input.reviewJurisdictions < input.resultJurisdictions) {
    issues.push(
      `Review rows exist for ${input.reviewJurisdictions.toLocaleString()} of ${input.resultJurisdictions.toLocaleString()} loaded result jurisdictions, so this is not statewide coverage.`,
    );
  } else if (input.resultJurisdictions > 0) {
    checked.push("Every loaded result jurisdiction has at least one review row.");
  }

  if (sourceIds.size === 0 || sourceIds.has("database")) {
    issues.push("One or more rows do not expose a linked source document id.");
  } else {
    checked.push(`Rows reference ${sourceIds.size.toLocaleString()} source document id${sourceIds.size === 1 ? "" : "s"}.`);
  }

  if (hasLegacyImport(input.importRuns) && !hasNativeImport(input.importRuns)) {
    issues.push("This state is still using the legacy static review bundle, not a newer source-first native parser.");
  } else if (hasNativeImport(input.importRuns)) {
    checked.push("A native/source-first import run is present for this state.");
  }

  let status: ChartQualityStatus = "ready";
  if (input.scatterRows.length === 0) {
    status = "blocked";
    issues.unshift("No rows are currently drawable for this scatterplot.");
  } else if (issues.length > 0 || input.scatterRows.length < 10) {
    status = "acknowledgement_required";
    if (input.scatterRows.length > 0 && input.scatterRows.length < 10) {
      issues.push("Fewer than 10 drawable rows are available, so the trend line is fragile.");
    }
  }

  return {
    acknowledgementKey: `scatter:${input.stateCode}:${input.jurisdictionName}:${input.rows.length}:${input.scatterRows.length}`,
    actionHref: `/?state=${input.stateCode}&tab=data`,
    actionLabel: "What source would improve this?",
    checked,
    issues,
    readiness: graphReadinessFromChartStatus(status),
    rowCount: input.scatterRows.length,
    status,
    summary:
      status === "ready"
        ? "This plot passed the app's row-level arithmetic and coverage checks. It is still a screening view, not evidence by itself."
        : "This plot has data-quality limits for the selected state or jurisdiction. Read the specific missing items before using it.",
    title: `${input.jurisdictionName} vote-share scatter`,
  };
}

export function buildDropoffDiagnostic(input: {
  importRuns: ImportRunSummary[];
  jurisdictionName: string;
  resultJurisdictions: number;
  reviewJurisdictions: number;
  rows: ReviewRowSummary[];
  stateCode: string;
}): ChartQualityDiagnostic {
  const checked: string[] = [];
  const issues: string[] = [];
  const drawableRows = input.rows.filter(
    (row) =>
      row.demDropoff !== null &&
      row.repDropoff !== null &&
      Number.isFinite(row.demDropoff) &&
      Number.isFinite(row.repDropoff),
  );
  const missingRows = input.rows.length - drawableRows.length;
  const sourceIds = new Set(input.rows.map((row) => row.sourceId).filter(Boolean));

  if (drawableRows.length > 0) {
    checked.push(`${drawableRows.length.toLocaleString()} rows have both DEM and REP comparison drop-off values.`);
  }

  if (missingRows > 0) {
    issues.push(`${missingRows.toLocaleString()} rows are missing one or both comparison-contest drop-off values.`);
  }

  const countyIssue = countyLevelReviewIssue(input.rows);
  if (countyIssue) {
    issues.push(countyIssue);
  }

  if (input.resultJurisdictions > 0 && input.reviewJurisdictions < input.resultJurisdictions) {
    issues.push(
      `Review rows exist for ${input.reviewJurisdictions.toLocaleString()} of ${input.resultJurisdictions.toLocaleString()} loaded result jurisdictions, so this is not statewide coverage.`,
    );
  } else if (input.resultJurisdictions > 0) {
    checked.push("Every loaded result jurisdiction has at least one review row.");
  }

  if (sourceIds.size === 0 || sourceIds.has("database")) {
    issues.push("One or more rows do not expose a linked source document id.");
  } else {
    checked.push(`Rows reference ${sourceIds.size.toLocaleString()} source document id${sourceIds.size === 1 ? "" : "s"}.`);
  }

  if (hasLegacyImport(input.importRuns) && !hasNativeImport(input.importRuns)) {
    issues.push("This state is still using the legacy static review bundle, not a newer source-first native parser.");
  } else if (hasNativeImport(input.importRuns)) {
    checked.push("A native/source-first import run is present for this state.");
  }

  let status: ChartQualityStatus = "ready";
  if (drawableRows.length === 0) {
    status = "blocked";
    issues.unshift("No rows are currently drawable for this histogram.");
  } else if (issues.length > 0 || drawableRows.length < 10) {
    status = "acknowledgement_required";
    if (drawableRows.length > 0 && drawableRows.length < 10) {
      issues.push("Fewer than 10 drawable rows are available, so the distribution is fragile.");
    }
  }

  return {
    acknowledgementKey: `dropoff:${input.stateCode}:${input.jurisdictionName}:${drawableRows.length}`,
    actionHref: `/?state=${input.stateCode}&tab=planner`,
    actionLabel: "What source would improve this?",
    checked,
    issues,
    readiness: graphReadinessFromChartStatus(status),
    rowCount: drawableRows.length,
    status,
    summary:
      status === "ready"
        ? "This histogram passed the app's row availability and coverage checks. It is still a screening view, not evidence by itself."
        : "This histogram has data-quality limits for the selected state or jurisdiction. Read the specific missing items before using it.",
    title: `${input.jurisdictionName} drop-off histogram`,
  };
}

export function dropoffHistogram(selectedReviewRows: ReviewRowSummary[]) {
  const dropoffBucketSize = 5;
  const dropoffBuckets = Array.from({ length: 13 }, (_, index) => {
    const low = -30 + index * dropoffBucketSize;
    return {
      dem: 0,
      high: low + dropoffBucketSize,
      label: `${low}% to ${low + dropoffBucketSize}%`,
      low,
      rep: 0,
    };
  });

  for (const row of selectedReviewRows) {
    const demDropoff = normalizePct(row.demDropoff);
    const repDropoff = normalizePct(row.repDropoff);

    for (const [key, value] of [
      ["dem", demDropoff],
      ["rep", repDropoff],
    ] as const) {
      if (value === null) {
        continue;
      }

      const bucketIndex = clamp(Math.floor((clamp(value, -30, 30) + 30) / dropoffBucketSize), 0, dropoffBuckets.length - 1);
      dropoffBuckets[bucketIndex][key] += 1;
    }
  }

  const maxDropoffBucket = Math.max(1, ...dropoffBuckets.flatMap((bucket) => [bucket.dem, bucket.rep]));
  return { dropoffBuckets, maxDropoffBucket };
}
