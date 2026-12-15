import { hasComparableGaps } from "../../lib/workspace-review-payload.ts";
import type {
  AnalysisIndicator,
  AdminSourceStatusSummary,
  CoverageSummary,
  ElectronicIntegrityStateSummary,
  SourceRecordsRequestSummary,
  HistoricalResultRowSummary,
  ReviewRowSummary,
  SourceSummary,
  TurnoutRowSummary,
} from "@/lib/types";
import { normalizePct } from "./format.ts";
import type { DataNoteSection } from "./data-notes.ts";
import type { QualityBadgeStatus } from "./status.ts";

type EvidenceReviewDimension = {
  detail: string;
  label: string;
  score: number;
  status: QualityBadgeStatus;
  why: string;
};
type FlagExplanation = {
  auditContext: string;
  denominatorContext: string;
  formulaThreshold: string;
  jurisdiction: string;
  label: string;
  missingEvidence: string[];
  nextReviewAction: string;
  normalExplanations: string;
  priority: string;
  scope: string;
  sourceContext: string;
  summary: string;
  whyItAppeared: string;
};

export function indicatorLabel(type: string) {
  return type.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function indicatorExplanation(type: string) {
  if (type.includes("margin")) {
    return "Margin-related indicators compare the size of the local winner margin against the imported review metrics.";
  }

  if (type.includes("turnout")) {
    return "Turnout indicators should be read against the state source denominator and any local reporting notes.";
  }

  if (type.includes("vote") || type.includes("share")) {
    return "Vote-share indicators highlight unusual candidate-share or total-vote patterns for human review.";
  }

  if (type.includes("missing")) {
    return "Missing-data indicators mean a required input was absent or could not be reconciled in the imported bundle.";
  }

  return "This advisory indicator marks a pattern from the imported review data that deserves human review.";
}


export function indicatorScopeLabel(indicator: AnalysisIndicator) {
  if (indicator.level === "city") {
    return "Major city";
  }
  if (indicator.level === "rest_of_county") {
    return "Rest of county";
  }
  return indicator.level === "county" ? "County" : indicator.level;
}

export function auditContextSummary(indicator: AnalysisIndicator) {
  const audit = indicator.metrics.auditContext as
    | {
        aggregateAuditResults?: {
          finalEquipmentErrorRate?: string;
          locallyReportedPotentialEquipmentIssueErrors?: number;
          perUnitOutcomeStatus?: string;
          percentageCorrection?: {
            fiveErrors: { reportedPercent: string; recalculatedDisplay: string };
          };
        } | null;
        auditedBallots?: number;
        caveat?: string;
        matchedSelectionRows?: number;
        sourceUrl?: string;
        statewideFinding?: string;
        topEquipment?: string[];
      }
    | undefined
    | null;

  if (!audit) {
    return "No audit context loaded for this indicator.";
  }

  const equipment = audit.topEquipment?.length ? ` Equipment: ${audit.topEquipment.join(" - ")}.` : "";
  const aggregate = audit.aggregateAuditResults
    ? ` Statewide WEC audit context: final equipment error rate ${audit.aggregateAuditResults.finalEquipmentErrorRate ?? "not reported"}; ${audit.aggregateAuditResults.locallyReportedPotentialEquipmentIssueErrors ?? 0} reported potential equipment-issue errors were reviewed as partially or completely human-factor issues.`
    : "";
  const correction = audit.aggregateAuditResults?.percentageCorrection?.fiveErrors;
  const correctionNote = correction
    ? ` Report percentage correction: WEC printed ${correction.reportedPercent} for the five cases, which is incorrect; recalculating from its stated counts gives ${correction.recalculatedDisplay}. This is not a newly discovered candidate-vote error.`
    : "";
  const caveat = audit.caveat ? ` ${audit.caveat}` : " WEC report gives statewide findings, not per-unit discrepancy outcomes.";
  const scope = audit.matchedSelectionRows
    ? `${audit.matchedSelectionRows.toLocaleString()} WEC audit selection row${audit.matchedSelectionRows === 1 ? "" : "s"}; ${(audit.auditedBallots ?? 0).toLocaleString()} audited ballots.${equipment}`
    : "No WEC audit selected reporting units matched this review scope.";
  return `${scope}${aggregate}${correctionNote}${caveat}`;
}

export function denominatorContextSummary(indicator: AnalysisIndicator) {
  const denominator = indicator.metrics.denominatorContext as
    | {
        ballotModeContext?: string;
        defaultTurnoutDenominator?: string;
        missingDenominator?: string;
      }
    | undefined
    | null;

  if (!denominator) {
    return "No denominator caveat loaded.";
  }

  return `${denominator.defaultTurnoutDenominator ?? "Turnout denominator not recorded"}. ${denominator.missingDenominator ?? ""}`.trim();
}

function readinessStatus(score: number): QualityBadgeStatus {
  if (score >= 0.9) return "ready";
  if (score >= 0.5) return "partial";
  if (score > 0) return "proxy";
  return "missing";
}

function readinessGateLabel(score: number, blockerCount: number) {
  if (blockerCount > 0 && score < 0.5) return "Blocked for responsible flag review";
  if (score >= 0.8 && blockerCount === 0) return "Strong review support";
  if (score >= 0.55) return "Partial review support";
  if (score > 0) return "Weak review support";
  return "Waiting on source data";
}

function scoreFromNote(note: DataNoteSection | undefined) {
  if (!note) return 0;
  if (note.status === "ready") return 1;
  if (note.status === "partial") return 0.55;
  if (note.status === "proxy") return 0.35;
  return 0;
}

export function buildEvidenceReadinessDimensions(input: {
  adminSourceStatus: AdminSourceStatusSummary | undefined;
  coverage: CoverageSummary | null;
  dataNotes: DataNoteSection[];
  electronicIntegrityStatus: ElectronicIntegrityStateSummary | undefined;
  historicalRows: HistoricalResultRowSummary[];
  indicators: AnalysisIndicator[];
  reviewRows: ReviewRowSummary[];
  sourceRecordsRequestRows: SourceRecordsRequestSummary[];
  sources: SourceSummary[];
  turnoutRows: TurnoutRowSummary[];
}) {
  const noteByKey = new Map(input.dataNotes.map((note) => [note.key, note]));
  const comparisonRows = input.reviewRows.filter(usableComparison).length;
  const sourceUrlGaps = input.sources.filter((source) => !source.sourceUrl.trim()).length;
  const loadedElectronicArtifacts = input.electronicIntegrityStatus?.artifacts.filter((artifact) => artifact.status === "loaded").length ?? 0;
  const requestRows = input.sourceRecordsRequestRows.length;
  const adminFamiliesLoaded = [
    input.adminSourceStatus?.audit?.status,
    input.adminSourceStatus?.cvr?.status,
    input.adminSourceStatus?.incidents?.status,
    input.adminSourceStatus?.equipment?.status,
  ].filter((status) => status === "loaded" || status === "partial").length;
  const dimensions: EvidenceReviewDimension[] = [
    {
      detail: noteByKey.get("results")?.detail ?? "Certified result rows are not loaded.",
      label: "Certified results",
      score: scoreFromNote(noteByKey.get("results")),
      status: noteByKey.get("results")?.status ?? "missing",
      why: noteByKey.get("results")?.why ?? "Official results are the baseline for every review tool.",
    },
    {
      detail: `${input.sources.length.toLocaleString()} source record${input.sources.length === 1 ? "" : "s"}; ${sourceUrlGaps.toLocaleString()} missing URL${sourceUrlGaps === 1 ? "" : "s"}.`,
      label: "Source provenance",
      score: input.sources.length ? (sourceUrlGaps ? 0.55 : 1) : 0,
      status: input.sources.length ? (sourceUrlGaps ? "partial" : "ready") : "missing",
      why: "Every advisory signal should trace back to public source records before it is escalated.",
    },
    {
      detail: noteByKey.get("review")?.detail ?? "No review rows are loaded.",
      label: "Local review rows",
      score: scoreFromNote(noteByKey.get("review")),
      status: noteByKey.get("review")?.status ?? "missing",
      why: noteByKey.get("review")?.why ?? "Flags need same-state local reporting-unit rows, not just statewide totals.",
    },
    {
      detail: comparisonRows
        ? `${comparisonRows.toLocaleString()} of ${input.reviewRows.length.toLocaleString()} review rows identify a comparison contest and have both same-row gap values.`
        : "No review rows identify a comparison contest with both same-row gap values.",
      label: "Comparison contest",
      score: comparisonRows ? (comparisonRows === input.reviewRows.length ? 1 : 0.65) : 0,
      status: comparisonRows ? (comparisonRows === input.reviewRows.length ? "ready" : "partial") : "missing",
      why: "President-versus-Senate/Governor/House comparisons make drop-off flags more interpretable than vote-share alone.",
    },
    {
      detail: noteByKey.get("turnout")?.detail ?? "No turnout denominator rows are loaded.",
      label: "Turnout denominator",
      score: scoreFromNote(noteByKey.get("turnout")),
      status: noteByKey.get("turnout")?.status ?? "missing",
      why: noteByKey.get("turnout")?.why ?? "Turnout denominators help separate accounting questions from candidate-level patterns.",
    },
    {
      detail: noteByKey.get("map")?.detail ?? "Map geometry is not loaded.",
      label: "Geometry and joins",
      score: scoreFromNote(noteByKey.get("map")),
      status: noteByKey.get("map")?.status ?? "missing",
      why: noteByKey.get("map")?.why ?? "Maps need validated geometry joins before geographic clusters should be interpreted.",
    },
    {
      detail: noteByKey.get("history")?.detail ?? "No historical baseline rows are loaded.",
      label: "Historical baselines",
      score: scoreFromNote(noteByKey.get("history")),
      status: noteByKey.get("history")?.status ?? "missing",
      why: noteByKey.get("history")?.why ?? "Historical rows provide context, not proof, for unusual 2024 movement.",
    },
    {
      detail: `${loadedElectronicArtifacts.toLocaleString()} electronic evidence artifact${loadedElectronicArtifacts === 1 ? "" : "s"} loaded; ${adminFamiliesLoaded.toLocaleString()} admin context famil${adminFamiliesLoaded === 1 ? "y" : "ies"} loaded or partial.`,
      label: "Audit, CVR, equipment context",
      score: Math.min(1, (loadedElectronicArtifacts + adminFamiliesLoaded) / 5),
      status: readinessStatus(Math.min(1, (loadedElectronicArtifacts + adminFamiliesLoaded) / 5)),
      why: "CVRs, audits, recounts, incidents, and equipment records are follow-up evidence families, not automatic confirmation or clearance.",
    },
    {
      detail: requestRows ? `${requestRows.toLocaleString()} prepared source-record request${requestRows === 1 ? "" : "s"} remain in the queue.` : "No prepared source-record requests are queued for this state.",
      label: "Remaining records queue",
      score: requestRows ? 0.35 : 1,
      status: requestRows ? "proxy" : "ready",
      why: requestRows ? "Open source-record requests identify evidence still needed before stronger review conclusions are responsible." : "No source-record request rows are currently queued for this state.",
    },
  ];
  const totalScore = dimensions.reduce((sum, dimension) => sum + dimension.score, 0) / dimensions.length;
  const blockerCount = dimensions.filter((dimension) => dimension.status === "missing" || dimension.status === "blocked").length;
  return { blockerCount, dimensions, label: readinessGateLabel(totalScore, blockerCount), score: totalScore };
}

function flagFormulaThreshold(type: string) {
  if (type === "vote_share_pattern") {
    return "Pearson correlation between local candidate vote count and vote share; current threshold is absolute r >= 0.35 with at least 8 local rows.";
  }

  if (type.includes("down_ballot_outlier")) {
    return "Local rows are counted when same-party presidential-versus-comparison difference is at least 15 percent and the candidate has at least 100 votes.";
  }

  if (type.includes("down_ballot")) {
    return "Average same-party presidential-versus-comparison-contest gap across imported local rows; current threshold is 6 percent.";
  }

  return "See the Review Guide for the current advisory calculation and threshold for this flag type.";
}

function flagNormalExplanations(type: string) {
  if (type.includes("down_ballot")) {
    return "Split-ticket voting, comparison-contest strength, incumbency, undervotes, uncontested races, district boundaries, and missing same-grain rows can create ordinary gaps.";
  }

  if (type === "vote_share_pattern") {
    return "Population density, campus or military populations, urban/rural geography, vote method mix, reporting-unit size, and source grouping can produce vote-share structure.";
  }

  return "Check geography, demographics, source row definitions, vote method, turnout denominator timing, recount or canvass notes, and missing source families before escalating.";
}
export function buildFlagExplanation(input: {
  dataNotes: DataNoteSection[];
  indicator: AnalysisIndicator;
  reviewRows: ReviewRowSummary[];
  sources: SourceSummary[];
}): FlagExplanation {
  const relatedRows = input.reviewRows.filter((row) => row.jurisdictionCode === input.indicator.jurisdictionCode);
  const relatedSourceIds = [...new Set(relatedRows.map((row) => row.sourceId).filter(Boolean))];
  const relatedSources = relatedSourceIds
    .map((sourceId) => input.sources.find((candidate) => candidate.id === sourceId))
    .filter((source): source is SourceSummary => Boolean(source));
  const comparisonRows = relatedRows.filter(usableComparison).length;
  const missingEvidence = input.dataNotes
    .filter((note) => note.status !== "ready")
    .slice(0, 4)
    .map((note) => `${note.label}: ${note.why}`);
  if (relatedRows.length && relatedSources.length === 0) {
    missingEvidence.unshift("Related review rows cite source IDs that are not present in the selected state's source list.");
  }
  if (!relatedRows.length) {
    missingEvidence.unshift("Related review rows were not found for this indicator's jurisdiction in the current state payload.");
  }
  if (!comparisonRows) {
    missingEvidence.unshift("Same-grain comparison contest values are missing for this jurisdiction, so read this as vote-share or source-coverage review only.");
  }
  return {
    auditContext: auditContextSummary(input.indicator),
    denominatorContext: denominatorContextSummary(input.indicator),
    formulaThreshold: flagFormulaThreshold(input.indicator.type),
    jurisdiction: input.indicator.jurisdictionName,
    label: input.indicator.label,
    missingEvidence,
    nextReviewAction: missingEvidence[0] ?? "Open the linked source record, confirm the row family, and compare against official context before sharing this advisory prompt.",
    normalExplanations: flagNormalExplanations(input.indicator.type),
    priority: severityBucket(input.indicator.severity),
    scope: indicatorScopeLabel(input.indicator),
    sourceContext: relatedSources.length
      ? relatedSources.map((source) => `${source.authority}: ${source.title}. ${source.sourceUrl || "No direct URL recorded."}`).join(" - ")
      : relatedSourceIds.length
        ? `Source IDs ${relatedSourceIds.join(" - ")} are not present in the selected state's source list.`
        : "No related review-row source ID is available for this indicator.",
    summary: `${input.indicator.summary} ${indicatorExplanation(input.indicator.type)}`,
    whyItAppeared: input.indicator.detail || input.indicator.summary,
  };
}
export function severityBucket(severity: number) {
  if (severity >= 0.85) {
    return "High review priority";
  }

  if (severity >= 0.55) {
    return "Medium review priority";
  }

  return "Low review priority";
}

export function reviewCoverageModes(rows: ReviewRowSummary[]) {
  return new Set(
    rows
      .map((row) => (typeof row.metrics.coverageMode === "string" ? row.metrics.coverageMode : ""))
      .filter(Boolean),
  );
}

function comparisonContestFromCoverageMode(value: unknown) {
  if (typeof value !== "string") {
    return "";
  }

  const normalized = value.toLowerCase();
  if (normalized.includes("senate")) {
    return "United States Senator";
  }

  if (normalized.includes("attorneygeneral")) {
    return "Attorney General";
  }

  if (normalized.includes("governor")) {
    return "Governor";
  }

  if (normalized.includes("representative") || normalized.includes("house")) {
    return "United States Representative";
  }

  return "";
}

function comparisonContestLabel(row: ReviewRowSummary) {
  const label = typeof row.metrics.comparisonContest === "string" ? row.metrics.comparisonContest.trim() : "";
  if (/^(unknown|unavailable|n\/a|mixed|multiple comparison contests)$/i.test(label)) return "";
  return label || comparisonContestFromCoverageMode(row.metrics.coverageMode);
}

function reviewComparisonContests(rows: ReviewRowSummary[]) {
  return new Set(rows.map(comparisonContestLabel).filter(Boolean));
}

export function formatSignedPct(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return "n/a";
  }

  return (value > 0 ? "+" : "") + value.toFixed(1) + "%";
}

function usableComparison(row: ReviewRowSummary) {
  return hasComparableGaps(row) && Boolean(comparisonContestLabel(row));
}

export function buildTicketSplitSummary(rows: ReviewRowSummary[]) {
  const thresholdPct = 5;
  const groups = new Map<string, {
    contest: string; level: string; year: number; count: number; dem: number; rep: number;
  }>();
  let rowCount = 0, demAheadRows = 0, repAheadRows = 0, materialRows = 0;
  for (const row of rows) {
    if (!usableComparison(row)) continue;
    const dem = normalizePct(row.demDropoff);
    const rep = normalizePct(row.repDropoff);
    if (dem === null || rep === null) continue;
    const contest = comparisonContestLabel(row);
    const level = row.level || "unknown";
    const key = JSON.stringify([row.state, row.electionYear, level, contest]);
    const group = groups.get(key) ?? { contest, level, year: row.electionYear, count: 0, dem: 0, rep: 0 };
    group.count++;
    group.dem += dem;
    group.rep += rep;
    groups.set(key, group);
    rowCount++;
    if (dem > 0) demAheadRows++;
    if (rep > 0) repAheadRows++;
    if (Math.abs(dem) >= thresholdPct || Math.abs(rep) >= thresholdPct) materialRows++;
  }
  const breakdown = Array.from(groups, ([key, group]) => ({
    key, contest: group.contest, level: group.level, year: group.year, count: group.count,
    averageDemDropoff: group.dem / group.count, averageRepDropoff: group.rep / group.count,
  }));
  const single = breakdown.length === 1 ? breakdown[0] : null;
  return {
    averageDemDropoff: single?.averageDemDropoff ?? null,
    averageRepDropoff: single?.averageRepDropoff ?? null,
    comparisonContests: [...new Set(breakdown.map(group => group.contest))],
    breakdown, demAheadRows, materialRows, repAheadRows, rowCount, thresholdPct,
  };
}

function comparableReviewUnitName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(County|Parish|Borough)\b/gi, "")
    .replace(/[^a-z0-9]+/gi, "")
    .toUpperCase();
}

function reviewRowLooksCountyLevel(row: ReviewRowSummary) {
  return row.localUnit === row.jurisdictionName || comparableReviewUnitName(row.localUnit) === comparableReviewUnitName(row.jurisdictionName);
}

export function countyLevelReviewIssue(rows: ReviewRowSummary[]) {
  const modes = reviewCoverageModes(rows);
  const contests = reviewComparisonContests(rows);
  const hasCountyComparison = [...modes].some((mode) => mode.toLowerCase().includes("presidentvs"));
  const allRowsLookCountyLevel = rows.length > 0 && rows.every(reviewRowLooksCountyLevel);
  const rowsByJurisdiction = new Map<string, number>();

  for (const row of rows) {
    rowsByJurisdiction.set(row.jurisdictionCode, (rowsByJurisdiction.get(row.jurisdictionCode) ?? 0) + 1);
  }

  const maxRowsPerJurisdiction = Math.max(0, ...rowsByJurisdiction.values());

  if (!allRowsLookCountyLevel || (!hasCountyComparison && maxRowsPerJurisdiction > 1)) {
    return null;
  }

  const contestLabel = contests.size ? ` against ${[...contests].join(" - ")}` : "";
  return `These rows are county-level presidential comparison rows${contestLabel}, not precinct, ward, or municipal reporting-unit rows. Advisory flag generation requires multiple local rows inside a county, so this state should be read as county context only.`;
}
