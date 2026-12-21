import { hasReportedMargin, resultWinnerLabel } from "../../lib/result-row-summary.ts";
import type { SupportedPresidentialYear } from "@/lib/api-version";
import { candidateNamesForYear } from "../../lib/state-year-results.ts";
import { rowsToCsv } from "../../lib/csv.ts";
import type {
  AnalysisIndicator,
  CompletenessSummary,
  CoverageSummary,
  EquipmentClusterDiagnostic,
  EquipmentRowSummary,
  HistoricalResultRowSummary,
  ImportRunSummary,
  ResultRow,
  ReviewRowSummary,
  SourceSummary,
  TurnoutRowSummary,
  VoteMethodRowSummary,
} from "@/lib/types";
import type { DataNoteSection } from "./data-notes.ts";
import { qualityBadgeLabel } from "./status.ts";

type ExportPacketManifest = {
  dataRevision: string;
  coverageStatus: CoverageSummary["validation"]["status"];
  rowCounts: Record<string, number>;
  caveats: DataNoteSection[];
  generatedAt: string;
  indicatorSummary: {
    evaluated: boolean;
    flaggedAreas: number | null;
    flaggedCountyCount: number | null;
    indicatorCount: number | null;
    indicatorTypes: string[];
  };
  issueLinks: {
    dataIssue: string;
    recordsResponse: string;
    reviewIssue: string;
    sourceRecordsResponse: string;
  };
  missingDataChecklist: DataNoteSection[];
  readinessSummary: {
    blockerCount: number;
    label: string;
    scorePct: number;
  };
  state: string;
  stateName: string;
  year: number;
};

export type ExportInput = {
  dataRevision: string;
  electionYear?: SupportedPresidentialYear;
  selectedStateCode: string;
  stateName: string;
  results: ResultRow[];
  indicators: AnalysisIndicator[];
  indicatorsEvaluated: boolean;
  reviewRows: ReviewRowSummary[];
  turnoutRows: TurnoutRowSummary[];
  historicalRows: HistoricalResultRowSummary[];
  sources: SourceSummary[];
  coverage: CoverageSummary | null;
  voteMethodRows: VoteMethodRowSummary[];
  equipmentRows: EquipmentRowSummary[];
  dataNoteSections: DataNoteSection[];
  equipmentDiagnostics: EquipmentClusterDiagnostic[];
  selectedCompleteness?: CompletenessSummary;
  selectedImportRuns: ImportRunSummary[];
  latestRun?: ImportRunSummary;
  flaggedAreaCount: number;
  flaggedCountyCount: number;
  indicatorTypes: string[];
  dataIssueUrl: string;
  recordsResponseUrl: string;
  reviewIssueUrl: string;
  sourceRecordsResponseUrl: string;
  evidenceReadiness: { blockerCount: number; label: string };
  evidenceReadinessScorePct: number;
};

function csvContent(headers: string[], rows: unknown[][]) {
  return rowsToCsv(headers, rows);
}

function jsonContent(value: unknown) {
  return JSON.stringify(value, null, 2);
}

// Each file is evaluated on demand. Individual downloads and ZIP members use the same builders.
export function workspaceExportFiles({
  dataRevision, electionYear = 2024, selectedStateCode, stateName, results, indicators, indicatorsEvaluated, reviewRows, turnoutRows, historicalRows, sources,
  coverage, voteMethodRows, equipmentRows, dataNoteSections, equipmentDiagnostics, selectedCompleteness,
  selectedImportRuns, latestRun, flaggedAreaCount, flaggedCountyCount, indicatorTypes,
  dataIssueUrl, recordsResponseUrl, reviewIssueUrl, sourceRecordsResponseUrl,
  evidenceReadiness, evidenceReadinessScorePct,
}: ExportInput) {
  const candidates = candidateNamesForYear(electionYear);
  const generatedAt = new Date().toISOString();
  const csv = {
    "results.csv": () => csvContent(
      ["jurisdiction", "winner", candidates.dem.toLowerCase(), candidates.rep.toLowerCase(), "other", "total", "margin_votes", "margin_pct", "source"],
      results.map((row) => {
        const suppressed = row.resultStatus === "candidate_detail_suppressed";
        // Include named third-party/write-in rows, but never infer missing votes
        // or turn an official suppressed-total placeholder into "Other".
        const others = Object.entries(row.votes).filter(([name]) => name !== candidates.dem && name !== candidates.rep);
        const showMargin = hasReportedMargin(row);
        return [
          row.jurisdictionName,
          resultWinnerLabel(row) || "Winner unavailable",
          suppressed ? "" : row.votes[candidates.dem] ?? "",
          suppressed ? "" : row.votes[candidates.rep] ?? "",
          suppressed || !others.length ? "" : others.reduce((sum, [, votes]) => sum + votes, 0),
          row.totalVotes,
          showMargin ? row.marginVotes : "",
          showMargin ? row.marginPct : "",
          row.sourceId,
        ];
      }),
    ),
    "review-indicators.csv": () => csvContent(
      ["jurisdiction", "label", "type", "severity", "summary", "detail"],
      indicators.map((indicator) => [
        indicator.jurisdictionName,
        indicator.label,
        indicator.type,
        indicator.severity,
        indicator.summary,
        indicator.detail,
      ]),
    ),
    "review-rows.csv": () => csvContent(
      [
        "jurisdiction",
        "jurisdiction_tag",
        "local_unit",
        "level",
        "dem_candidate",
        "rep_candidate",
        "dem_votes",
        "rep_votes",
        "total_votes",
        "dem_share",
        "rep_share",
        "dem_dropoff",
        "rep_dropoff",
        "source",
      ],
      reviewRows.map((row) => [
        row.jurisdictionName,
        row.jurisdictionTag ?? "",
        row.localUnit,
        row.level,
        row.demCandidate ?? "",
        row.repCandidate ?? "",
        row.demVotes ?? row.harrisVotes ?? "",
        row.repVotes ?? row.trumpVotes ?? "",
        row.totalVotes ?? "",
        row.demShare ?? row.harrisShare ?? "",
        row.repShare ?? row.trumpShare ?? "",
        row.demDropoff ?? "",
        row.repDropoff ?? "",
        row.sourceId,
      ]),
    ),
    "turnout.csv": () => csvContent(
      [
        "jurisdiction",
        "level",
        "ballots_cast",
        "registered_voters",
        "turnout_pct",
        "denominator_note",
        "warning_required",
        "source",
      ],
      turnoutRows.map((row) => [
        row.jurisdictionName,
        row.level,
        row.ballotsCast,
        row.registeredVoters ?? "",
        row.turnoutPct ?? "",
        row.denominatorNote,
        row.warningRequired ? "true" : "false",
        row.sourceId,
      ]),
    ),
    "historical-rows.csv": () => csvContent(
      [
        "year",
        "jurisdiction",
        "local_unit",
        "source_level",
        "dem_votes",
        "rep_votes",
        "other_votes",
        "total_votes",
        "source",
      ],
      historicalRows.filter(row => electionYear === 2024 || row.electionYear === electionYear).map((row) => [
        row.electionYear,
        row.jurisdictionName,
        row.localUnit,
        row.sourceLevel,
        row.demVotes ?? "",
        row.repVotes ?? "",
        row.otherVotes ?? "",
        row.totalVotes ?? "",
        row.sourceId,
      ]),
    ),
    "sources.csv": () => csvContent(
      ["category", "title", "authority", "source_url", "local_artifact", "parser", "timestamp_basis", "confidence", "status", "source_id", "state", "year"],
      sources.map((source) => [
        source.category,
        source.title,
        source.authority,
        source.sourceUrl,
        source.localArtifact,
        source.parser,
        source.timestampBasis,
        source.confidence,
        source.status,
        source.id,
        source.state,
        source.electionYear,
      ]),
    ),
    "coverage.csv": () => csvContent(
      ["state", "expected_jurisdictions", "loaded_jurisdictions", "result_rows", "sources", "validation", "warnings"],
      [
        [
          selectedStateCode,
          coverage?.expectedJurisdictions ?? "",
          coverage?.loadedJurisdictions ?? results.length,
          coverage?.resultRows ?? results.length,
          coverage?.sourceCount ?? sources.length,
          coverage?.validation.status ?? "unavailable",
          coverage ? [...coverage.validation.errors, ...coverage.validation.warnings].join(" - ") : "",
        ],
      ],
    ),
    "vote-methods.csv": () => csvContent(
      [
        "jurisdiction",
        "county",
        "method",
        "method_label",
        "voters",
        "method_share_pct",
        "total_voters",
        "value_status",
        "source_field",
      ],
      voteMethodRows.map((row) => [
        row.jurisdictionName,
        row.county,
        row.method,
        row.methodLabel,
        row.voters ?? "",
        row.methodSharePct ?? "",
        row.totalVoters ?? "",
        row.valueStatus,
        row.sourceField,
      ]),
    ),
    "equipment-context.csv": () => csvContent(
      [
        "jurisdiction",
        "level",
        "vendor",
        "system_name",
        "equipment_type",
        "usage",
        "paper_record",
        "standard_system",
        "accessible_system",
        "absentee_system",
        "poll_book_system",
        "tabulation",
        "registered_voters",
        "precincts",
        "polling_places",
        "source_granularity",
        "uniformity_warning_required",
        "uniformity_note",
        "configuration_signals",
        "source",
        "source_url",
      ],
      equipmentRows.map((row) => [
        row.jurisdictionName,
        row.level,
        row.vendor,
        row.systemName,
        row.equipmentType,
        row.usage,
        row.paperRecord,
        row.standardSystem,
        row.accessibleSystem,
        row.absenteeSystem,
        row.pollBookSystem,
        row.tabulation,
        row.registeredVoters ?? "",
        row.precincts ?? "",
        row.pollingPlaces ?? "",
        row.sourceGranularity,
        row.uniformityWarningRequired ? "true" : "false",
        row.uniformityNote,
        row.configurationSignals.join(" - "),
        row.sourceId,
        row.sourceUrl,
      ]),
    ),
  };

  const sourceManifest = () => ({
    dataNotes: dataNoteSections,
    equipmentDiagnostics,
    generatedAt,
    dataRevision,
    sources,
    state: selectedStateCode,
    stateName,
    year: electionYear,
  });
  const importSummary = () => ({
    dataRevision,
    generatedAt,
    completeness: selectedCompleteness ?? null,
    coverage,
    dataNotes: dataNoteSections,
    equipmentDiagnostics,
    latestRun: latestRun ?? null,
    selectedImportRuns,
    state: selectedStateCode,
    stateName,
    year: electionYear,
  });

  const reviewPackage = async () => {
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    const reviewPacketManifest: ExportPacketManifest = {
      coverageStatus: coverage?.validation.status ?? "unavailable",
      rowCounts: { results: results.length, review: reviewRows.length, turnout: turnoutRows.length,
        historical: historicalRows.length, equipment: equipmentRows.length, methods: voteMethodRows.length },
      caveats: dataNoteSections,
      generatedAt,
      dataRevision,
      indicatorSummary: {
        evaluated: indicatorsEvaluated,
        flaggedAreas: indicatorsEvaluated ? flaggedAreaCount : null,
        flaggedCountyCount: indicatorsEvaluated ? flaggedCountyCount : null,
        indicatorCount: indicatorsEvaluated ? indicators.length : null,
        indicatorTypes,
      },
      issueLinks: {
        dataIssue: dataIssueUrl,
        recordsResponse: recordsResponseUrl,
        reviewIssue: reviewIssueUrl,
        sourceRecordsResponse: sourceRecordsResponseUrl,
      },
      missingDataChecklist: dataNoteSections.filter((note) => note.status !== "ready"),
      readinessSummary: {
        blockerCount: evidenceReadiness.blockerCount,
        label: evidenceReadiness.label,
        scorePct: evidenceReadinessScorePct,
      },
      state: selectedStateCode,
      stateName,
      year: electionYear,
    };

    const verification = [
      `Data revision: ${dataRevision}`,
      `Packet generated: ${generatedAt}`,
      ...(dataRevision === "seed-data" ? ["Sample data only. This is not a public database release."] : []),
      "Compare the revision, state, year and contest with the citation. Live links can show later data.",
      "Find the jurisdiction in results.csv. Match its source ID to sources.csv or source-manifest.json.",
      "Check the candidate counts and total against the original document at the same reporting level.",
      "Blank counts are unavailable, not zero. Historical rows can cover other elections; check their year and source separately.",
    ];
    const reviewPacketMarkdown = [
      `# ${stateName} (${selectedStateCode}) ${electionYear} Review Packet`,
      "",
      "Advisory flags and screening charts are review prompts only. This package does not assert fraud, tampering, misconduct, intent, or causation.",
      "",
      "## Verify a result",
      ...verification,
      "",
      "## Readiness Summary",
      `- Status: ${reviewPacketManifest.readinessSummary.label}`,
      `- Score: ${reviewPacketManifest.readinessSummary.scorePct}%`,
      `- Blockers: ${reviewPacketManifest.readinessSummary.blockerCount}`,
      "",
      "## Indicator Summary",
      `- Advisory indicators: ${reviewPacketManifest.indicatorSummary.indicatorCount ?? "Not evaluated"}`,
      `- Flagged counties: ${reviewPacketManifest.indicatorSummary.flaggedCountyCount ?? "Not evaluated"}`,
      `- Flagged areas: ${reviewPacketManifest.indicatorSummary.flaggedAreas ?? "Not evaluated"}`,
      `- Indicator types: ${indicatorsEvaluated ? indicatorTypes.join(", ") || "none" : "Not evaluated"}`,
      "",
      "## Missing Data Checklist",
      ...(reviewPacketManifest.missingDataChecklist.length
        ? reviewPacketManifest.missingDataChecklist.map((note) => `- ${note.label}: ${qualityBadgeLabel(note.status)} - ${note.why}`)
        : ["- No tracked readiness gaps in the current dashboard payload."]),
      "",
      "## Caveats",
      ...dataNoteSections.map((note) => `- ${note.label}: ${note.detail} ${note.why}`),
      "",
      "## Issue Links",
      `- Data issue: ${dataIssueUrl}`,
      `- Review issue: ${reviewIssueUrl}`,
      `- Records response: ${recordsResponseUrl}`,
      `- Source records response: ${sourceRecordsResponseUrl}`,
      "",
    ].join("\n");

    const readme = [
      `Civic Result Maps review package for ${stateName} (${selectedStateCode}), ${electionYear} President`,
      "",
      "Use these normalized files with the source manifest, caveats, readiness summary, indicator summary, missing-data checklist, and issue links.",
      "Advisory flags and screening charts are triage prompts, not proof by themselves.",
      "",
      ...verification,
      "",
      "Included files:",
      "- results.csv",
      "- review-indicators.csv",
      "- review-rows.csv",
      "- turnout.csv",
      "- vote-methods.csv",
      "- equipment-context.csv",
      "- historical-rows.csv",
      "- sources.csv",
      "- coverage.csv",
      "- source-manifest.json",
      "- import-summary.json",
      "- review-packet-manifest.json",
      "- caveats.json",
      "- readiness-summary.json",
      "- indicator-summary.json",
      "- missing-data-checklist.json",
      "- issue-links.json",
      "- SUMMARY.md",
      "",
    ].join("\n");
    zip.file("README.txt", readme);
    zip.file("SUMMARY.md", reviewPacketMarkdown);
    for (const [name, build] of Object.entries(csv)) zip.file(name, build());
    zip.file("source-manifest.json", jsonContent(sourceManifest()));
    zip.file("import-summary.json", jsonContent(importSummary()));
    zip.file("review-packet-manifest.json", jsonContent(reviewPacketManifest));
    zip.file("caveats.json", jsonContent(reviewPacketManifest.caveats));
    zip.file("readiness-summary.json", jsonContent(reviewPacketManifest.readinessSummary));
    zip.file("indicator-summary.json", jsonContent(reviewPacketManifest.indicatorSummary));
    zip.file("missing-data-checklist.json", jsonContent(reviewPacketManifest.missingDataChecklist));
    zip.file("issue-links.json", jsonContent(reviewPacketManifest.issueLinks));
    return zip;
  };
  return { csv, sourceManifest, importSummary, reviewPackage };
}
