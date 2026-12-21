import { coverageLabels } from "../../lib/result-coverage.ts";
import type {
  AdminSourceStatusSummary,
  CompletenessSummary,
  CoverageSummary,
  EquipmentRowSummary,
  HistoricalResultRowSummary,
  ImportRunSummary,
  ResultRow,
  ReviewRowSummary,
  SourceSummary,
  TurnoutRowSummary,
} from "@/lib/types";
import { reviewCoverageModes, countyLevelReviewIssue } from "./review.ts";
import { summaryWarnings } from "./format.ts";
import type { QualityBadgeStatus } from "./status.ts";

export type DataNoteSection = {
  detail: string;
  evidence: string;
  key: string;
  label: string;
  status: QualityBadgeStatus;
  why: string;
};

type StateDataNoteOverride = Partial<Pick<DataNoteSection, "detail" | "evidence" | "status" | "why">> & {
  key: DataNoteSection["key"];
};

function dataNoteStatus(hasRows: boolean, capability?: boolean, partial?: boolean): QualityBadgeStatus {
  if (hasRows && partial) {
    return "partial";
  }

  if (hasRows) {
    return "ready";
  }

  if (capability || partial) {
    return "partial";
  }

  return "missing";
}

export function adminStatusLabel(status: AdminSourceStatusSummary["status"] | undefined) {
  if (!status) {
    return "Untracked";
  }

  return {
    blocked: "Blocked",
    candidate: "Candidate",
    documented_exclusion: "Excluded",
    loaded: "Loaded",
    needs_data: "Needs data",
    partial: "Partial",
  }[status];
}

export function adminQualityStatus(status: AdminSourceStatusSummary["status"] | undefined): QualityBadgeStatus {
  if (status === "loaded") {
    return "ready";
  }

  if (status === "partial" || status === "candidate") {
    return "partial";
  }

  if (status === "blocked") {
    return "blocked";
  }

  return "missing";
}

export function adminFamilyWhy(status: AdminSourceStatusSummary | undefined, family: "audit" | "cvr" | "incidents") {
  return status?.[family]?.why ?? `${family.toUpperCase()} source status has not been registered for this state.`;
}

export function electronicQualityStatus(status: string | undefined): QualityBadgeStatus {
  if (status === "loaded") {
    return "ready";
  }

  if (status === "partial" || status === "candidate") {
    return "partial";
  }

  if (status === "blocked") {
    return "blocked";
  }

  return "missing";
}

export function electronicArtifactLabel(type: string) {
  return type
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" - ");
}

export function evidenceStatusLabel(status: string | undefined) {
  return status ? status.replaceAll("_", " ") : "missing";
}

function isMapGeometrySource(source: SourceSummary) {
  if (source.status !== "loaded") {
    return false;
  }

  const category = source.category.toLowerCase();
  const localArtifact = source.localArtifact.toLowerCase();
  const parser = source.parser.toLowerCase();
  return (
    localArtifact.endsWith(".geojson") ||
    parser.includes("geojson") ||
    (category.includes("boundar") && category.includes("count"))
  );
}

const stateDataNoteOverrides: Record<string, StateDataNoteOverride[]> = {
  AZ: [
    {
      key: "sources",
      evidence: "Arizona SOS signed statewide canvass county presidential rows are loaded from the official canvass table.",
      status: "partial",
      why: "The direct signed-canvass PDF source remains linked for verification, but the local machine-readable artifact is a county CSV transcribed from that official PDF because the PDF host still blocks scripted downloads.",
    },
    {
      key: "review",
      evidence: "Arizona native data is county-level signed canvass data only.",
      status: "missing",
      why: "Precinct/reporting-unit presidential rows and same-row down-ballot comparison fields are not in the signed canvass PDF, so review graphs remain disabled until a lower-level official export is collected.",
    },
    {
      key: "turnout",
      evidence: "Arizona signed canvass Total Eligible Registration and Total Ballots Cast rows are loaded for county turnout.",
      status: "ready",
      why: "Turnout now uses the state canvass denominator rather than the EAC fallback, while the EAC rows remain available as a national benchmark source.",
    },
  ],
  GA: [
    {
      key: "sources",
      evidence: "Georgia SOS media export JSON is loaded as the official 2024 result/review source, official SOS media exports now provide 2012/2016/2020 county historical baselines, Census county geometry is joined for maps, and EAC 2024 V2 remains the turnout denominator fallback.",
      status: "partial",
      why: "Source coverage is mixed: Georgia county and precinct presidential rows, county historical baselines, and county map geometry are loaded from official/public artifacts, while turnout denominators still come from EAC fallback data; county presidential candidate rows sum 19 votes higher than the statewide presidential contest total and 17 zero-total precinct entries are omitted from review charts.",
    },
    {
      key: "map",
      evidence: "Census county geometry is joined to the 159 Georgia county result rows.",
      status: "ready",
      why: "The map is county-level only. Precinct review rows remain source-table and graph evidence because precinct boundary overlays are not included in this package.",
    },
    {
      key: "review",
      evidence: "Georgia native review rows use official media-export precinct presidential rows paired with U.S. House comparison rows where comparable.",
      status: "partial",
      why: "U.S. House is district-based and candidate-specific, so directional screens remain low-confidence advisory context; one-sided and multi-district House rows are excluded from down-ballot dropoff calculations.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 fallback is the current denominator backbone.",
      status: "partial",
      why: "Georgia native turnout sources still need to be collected and normalized before the turnout card can be marked ready.",
    },
  ],
  FL: [
    {
      key: "sources",
      evidence: "Florida Department of State official presidential county table is loaded for county result rows; EAC 2024 V2 remains the turnout denominator fallback.",
      status: "partial",
      why: "Florida now has source-first county presidential results, but the package does not yet include a state-native turnout denominator artifact or lower-level review rows.",
    },
    {
      key: "review",
      evidence: "Florida native data is county-level presidential results only.",
      status: "missing",
      why: "Precinct/reporting-unit presidential rows and same-row down-ballot comparison fields are not loaded yet, so review graphs remain disabled until a lower-level official export is collected.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 fallback is the current registered-voter denominator source.",
      status: "partial",
      why: "Florida needs a state-native official registered-voter/ballots-cast denominator package mapped before turnout can be treated as complete in this app.",
    },
  ],
  MD: [
    {
      key: "sources",
      evidence: "Maryland State Board of Elections all-precinct CSV is loaded for official President and U.S. Senate local rows; Census county geometry is joined for maps, and EAC 2024 V2 remains the turnout denominator fallback.",
      status: "partial",
      why: "Maryland now has source-first county result rows and precinct review rows from an official statewide CSV, but turnout still uses EAC fallback data and precinct boundary overlays are not included.",
    },
    {
      key: "review",
      evidence: "Maryland native review rows support precinct-level President-versus-U.S. Senate same-party drop-off screening.",
      status: "ready",
      why: "The review screen uses 1,958 official precinct/election-district rows with Harris/Trump presidential votes paired to Alsobrooks/Hogan Senate votes at the same local reporting grain.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 jurisdiction fallback rows are loaded while a state-native denominator package is pending.",
      status: "partial",
      why: "Maryland needs official state-native registered-voter/ballots-cast denominator rows mapped before turnout can be treated as complete in this app.",
    },
  ],  MI: [
    {
      key: "review",
      evidence: "Michigan native review rows support presidential vote-share and President-versus-U.S. Senate same-party drop-off screening.",
      why: "The review graphs are local-reporting-unit screens. They do not include precinct boundary geometry, so map inspection remains county/result based.",
    },
  ],
  MN: [
    {
      key: "review",
      evidence: "Minnesota native review rows support presidential vote-share and President-versus-U.S. Senate same-party drop-off screening.",
      why: "Precinct review data is loaded, but precinct boundary overlays are not sourced yet, so graph outliers need source-row inspection.",
    },
  ],
  MS: [
    {
      key: "review",
      evidence: "Mississippi statewide recap CSV rows are loaded for county-level President-versus-U.S. Senate review.",
      status: "partial",
      why: "The current review rows are county-level advisory screening inputs, not precinct-level scatter plots. The reviewed OCR path still reports 11 import-ready Mississippi OCR counties, 61 review-required counties, and 10 missing-OCR counties before any precinct promotion.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 county/jurisdiction fallback rows are loaded while Mississippi-native turnout remains pending.",
      status: "partial",
      why: "The SOS Active Voter Count Reports page is an official denominator lead, but active-voter counts still need an official ballots-cast or voter-participation partner before replacing the EAC turnout fallback.",
    },
    {
      key: "history",
      evidence: "The SOS election-results archive exposes 2020, 2016, and 2012 election result pages, but no source-cited county presidential artifacts are committed yet.",
      status: "missing",
      why: "Historical baseline charts stay disabled until official SOS county presidential artifacts are collected from archive iframe targets, direct recap files, or the SOS request path and parsed with provenance.",
    },
  ],
  NE: [
    {
      key: "review",
      evidence: "Nebraska review rows use official county-level President-versus-U.S. Senate two-year special election canvass rows.",
      status: "partial",
      why: "The current Nebraska review screen is county context only. The source inventory did not identify a public statewide precinct/subcounty President plus U.S. Senate export or matching reporting-unit geometry/crosswalk.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 county fallback rows are loaded; the Nebraska canvass voting-statistics reconciliation reports 965,236 Total Voting versus 965,145 EAC ballots cast.",
      status: "partial",
      why: "The generated Nebraska reconciliation shows a 91-vote canvass-minus-EAC difference across 34 county rows with no registered-voter denominator delta, so EAC fallback remains active until replacement semantics are reviewed.",
    },
    {
      key: "equipment",
      evidence: "Nebraska equipment context is loaded from supplemental Verified Voting rows while official equipment records remain a request-path item.",
      status: "partial",
      why: "Use the equipment rows as jurisdiction-level administration context only; request official Nebraska SOS or county equipment records before treating them as source-native equipment provenance.",
    },
  ],
  NC: [
    {
      key: "map",
      evidence: "Census county geometry is joined to the 100 North Carolina county result rows.",
      status: "ready",
      why: "The map is county-level only. Real Precinct=Y review rows remain source-table and graph evidence because precinct boundary overlays are not included in this package.",
    },
    {
      key: "review",
      evidence: "North Carolina uses official Real Precinct=Y rows with President-versus-Governor same-party drop-off; 2024 had no U.S. Senate race.",
      why: "Certified county totals include early voting, absentee, provisional, transfer, and other non-real reporting units, but review charts filter to NCSBE Real Precinct=Y rows covering 3,923,739 of 5,699,141 presidential votes.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 fallback rows are loaded while a native denominator package is pending.",
      status: "partial",
      why: "North Carolina needs a state-native official registered-voter denominator mapped into the turnout contract before turnout can be marked ready.",
    },
  ],
  NV: [
    {
      key: "sources",
      evidence: "Nevada Secretary of State archived statewide general election results are loaded for county presidential rows.",
      status: "partial",
      why: "The live NVSOS and Silver State hosts still return Incapsula challenge pages to scripted collection, so the machine-readable artifact is transcribed from an archived capture of the official NVSOS results page.",
    },
    {
      key: "review",
      evidence: "Clark County, Washoe County, and Humboldt County official CVR precinct President-versus-U.S. Senate review rows are loaded alongside Nevada statewide county totals.",
      status: "partial",
      why: "Clark County, Washoe County, and Humboldt County now support precinct-level advisory screening, but the other 14 Nevada jurisdictions remain county-only until local exports or records-request productions are collected. County CVR totals may differ from certified county totals, so source-row inspection remains required.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 fallback is the current denominator backbone.",
      status: "partial",
      why: "Nevada native registered-voter/ballots-cast denominator rows are still pending, so turnout remains a fallback data layer.",
    },
  ],
  OH: [
    {
      key: "review",
      evidence: "Ohio native review rows support presidential vote-share and President-versus-U.S. Senate same-party drop-off screening.",
      status: "partial",
      why: "The comparison uses the Ohio Secretary of State precinct-level U.S. Senate rows from the same workbook; review graphs remain advisory screening views, not ballot-level ticket-splitting evidence.",
    },
  ],
  PA: [
    {
      key: "review",
      evidence: "Pennsylvania native review rows support presidential vote-share and President-versus-U.S. Senate same-party drop-off screening.",
      why: "Two presidential precinct groups do not have matching Senate rows and stay vote-share-only; source rows should be inspected before treating a flag as meaningful.",
    },
  ],
  VA: [
    {
      key: "sources",
      evidence: "Virginia Department of Elections presidential locality and precinct rows are loaded from the official Elections Database contest CSV, with official ENR all-contest precinct results, ENR turnout rows, and Census county-equivalent geometry joined for maps.",
      status: "partial",
      why: "Virginia now has source-first locality results, same-precinct President-versus-U.S. Senate review rows, state-native turnout denominators, and map geometry, but precinct boundary overlays and dedicated audit/recount/CVR/litigation records still need collection.",
    },
    {
      key: "map",
      evidence: "Virginia result rows are locality-level rows covering counties and independent cities.",
      status: "ready",
      why: "The map uses Census county-equivalent geometry joined to Virginia counties and independent cities. It does not include precinct boundary overlays.",
    },
    {
      key: "review",
      evidence: "Virginia official ENR precinct rows support presidential vote-share and President-versus-U.S. Senate same-party drop-off screening.",
      status: "partial",
      why: "The comparison uses the Virginia Department of Elections ENR U.S. Senate precinct rows from the same all-contest export; review graphs remain advisory screening views, not ballot-level ticket-splitting evidence.",
    },
    {
      key: "turnout",
      evidence: "Virginia Department of Elections ENR precinct turnout rows are loaded with ballots cast, total registered voters, active registered voters, and inactive registered voters.",
      status: "ready",
      why: "ENR turnout is election-level turnout by precinct, so ballots cast can exceed presidential-contest votes; use it as a turnout denominator, not as a presidential vote total.",
    },
  ],
  WA: [
    {
      key: "review",
      evidence: "Washington participating-county precinct rows aggregate to 3,918,934 presidential votes versus 3,924,243 certified county votes, a 5,309 vote gap.",
      status: "partial",
      why: "This is a participating-precinct screening package, not a fully reconciled statewide precinct dataset. Use it to find rows worth checking, not to make statewide claims.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 fallback rows are loaded while a state-native registered-voter denominator package is pending.",
      status: "partial",
      why: "Washington needs official state-native turnout denominators mapped before turnout can be treated as complete in this app.",
    },
    {
      key: "history",
      why: "Washington historical official-result rows have not been backfilled yet, so historical graphs may be unavailable or incomplete.",
    },
  ],
  WI: [
    {
      key: "review",
      evidence: "Wisconsin native review rows use WEC ward-level presidential vote-share and President-versus-U.S. Senate same-party drop-off screening.",
      why: "Ward-level review rows are available for advisory screening, but flags still need source-row inspection and local context before drawing conclusions.",
    },
    {
      key: "turnout",
      evidence: "EAC 2024 V2 local-jurisdiction fallback is used because the WEC ward results workbook does not include registered-voter denominator fields; partial local ward denominators are cataloged but not statewide coverage.",
      status: "partial",
      why: "Wisconsin turnout has registered-voter denominators from official EAC fallback data, while statewide ward-level registered-voter denominators and row-level ballot-mode inputs remain unavailable from the WEC ward workbook.",
    },
    {
      key: "audit",
      evidence: "WEC selected reporting units and statewide aggregate audit findings are loaded, including the final zero equipment error rate from the published report.",
      status: "partial",
      why: "The published WEC report does not include per-reporting-unit discrepancy outcome rows, so audit context is explanatory and not a per-unit clearance or confirmation signal.",
    },
  ],
};

function applyStateDataNoteOverrides(stateCode: string, sections: DataNoteSection[]): DataNoteSection[] {
  const overrides = stateDataNoteOverrides[stateCode.toUpperCase()] ?? [];
  if (!overrides.length) {
    return sections;
  }

  return sections.map((section) => {
    const override = overrides.find((candidate) => candidate.key === section.key);
    return override ? { ...section, ...override, key: section.key } : section;
  });
}

export function buildDataNoteSections(input: {
  adminSourceStatus: AdminSourceStatusSummary | undefined;
  completeness: CompletenessSummary | undefined;
  coverage: CoverageSummary | null;
  historicalRows: HistoricalResultRowSummary[];
  importRuns: ImportRunSummary[];
  reviewRows: ReviewRowSummary[];
  results: ResultRow[];
  sources: SourceSummary[];
  stateCode: string;
  turnoutRows: TurnoutRowSummary[];
  voteMethodCount: number;
  equipmentRows: EquipmentRowSummary[];
}): DataNoteSection[] {
  const capabilities = input.completeness?.capabilities ?? input.coverage?.capabilities;
  const latestNativeRun = input.importRuns.find((run) => run.parser.toLowerCase().includes("native"));
  const latestRun = input.importRuns[0];
  const importWarnings = [
    ...summaryWarnings(input.completeness?.latestNativeImportSummary),
    ...summaryWarnings(input.completeness?.latestImportSummary),
    ...summaryWarnings(latestNativeRun?.summary),
    ...summaryWarnings(latestRun?.summary),
  ];
  const sourceUrlGaps = input.sources.filter((source) => !source.sourceUrl.trim()).length;
  const turnoutWarningRows = input.turnoutRows.filter((row) => row.warningRequired).length;
  const reviewIsPartial =
    input.reviewRows.length > 0 && input.results.length > 0 && new Set(input.reviewRows.map((row) => row.jurisdictionCode)).size < input.results.length;
  const reviewModes = [...reviewCoverageModes(input.reviewRows)];
  const reviewModeEvidence = reviewModes.length ? `Coverage mode: ${reviewModes.join(" - ")}.` : null;
  const reviewCountyLevelIssue = countyLevelReviewIssue(input.reviewRows);
  const eacTurnoutFallback = input.turnoutRows.some((row) => row.sourceId.toLowerCase().includes("eac"));
  const verifiedVotingEquipment = input.equipmentRows.some((row) => row.sourceId.toLowerCase().includes("verified-voting"));
  const equipmentRegistryStatus = input.adminSourceStatus?.equipment?.status;
  const legacyOnly = input.completeness ? input.completeness.legacyImportCount > 0 && input.completeness.nativeImportCount === 0 : false;
  const mapGeometrySourceCount =
    input.completeness?.mapGeometrySourceCount ?? input.sources.filter(isMapGeometrySource).length;
  const hasResultRows = input.results.length > 0;
  const mapIsReady = Boolean(hasResultRows && capabilities?.map && mapGeometrySourceCount > 0);
  const mapIsPartial = Boolean(hasResultRows && (capabilities?.map || mapGeometrySourceCount > 0));

  const sections: DataNoteSection[] = [
    {
      detail: input.results.length
        ? `${input.results.length.toLocaleString()} result rows across ${(input.coverage?.loadedJurisdictions ?? input.results.length).toLocaleString()} jurisdictions.`
        : "No certified result rows are loaded for this state.",
      evidence: input.completeness?.sourceTier ? `Source tier: ${input.completeness.sourceTier.replaceAll("_", " ")}` : "Source tier not recorded.",
      key: "results",
      label: "Results",
      status: dataNoteStatus(hasResultRows, false, hasResultRows && !input.coverage?.validation.passed),
      why: input.results.length
        ? `${coverageLabels[input.coverage?.validation.status ?? "unavailable"]}. Review linked sources and validation notes.`
        : "The importer has not received a normalized official results package for this state yet.",
    },
    {
      detail: `${input.sources.length.toLocaleString()} source document record${input.sources.length === 1 ? "" : "s"}.`,
      evidence: sourceUrlGaps ? `${sourceUrlGaps.toLocaleString()} source URL${sourceUrlGaps === 1 ? "" : "s"} missing.` : "All loaded source records expose URLs.",
      key: "sources",
      label: "Sources",
      status: input.sources.length && !sourceUrlGaps ? "ready" : input.sources.length ? "partial" : "missing",
      why: input.sources.length
        ? sourceUrlGaps
          ? "Some source records were imported before direct public URLs were recorded, so they need source-link cleanup."
          : "Source records are present and link back to auditable public documents."
        : "No source manifest has been loaded for this state yet.",
    },
    {
      detail: mapIsReady
        ? `County map geometry is available from ${mapGeometrySourceCount.toLocaleString()} loaded geometry source${mapGeometrySourceCount === 1 ? "" : "s"}.`
        : !hasResultRows
          ? "Result-map geometry is unavailable until certified result rows are loaded."
          : capabilities?.map
            ? "A map capability flag exists, but no loaded geometry source is tracked."
            : "Map geometry is not available for this state.",
      evidence: input.coverage?.validation.warnings.length
        ? input.coverage.validation.warnings.join(" - ")
        : mapIsReady
          ? "No map-join warning is currently reported."
          : !hasResultRows
            ? "There are no loaded result rows to join to map boundaries."
            : "Loaded county geometry source evidence is missing.",
      key: "map",
      label: "Map",
      status: mapIsReady ? (input.coverage?.validation.passed === false ? "partial" : "ready") : mapIsPartial ? "partial" : "missing",
      why: mapIsReady
        ? "The map can be used, but any join warning means boundaries and result rows should be checked before relying on shading."
        : !hasResultRows
          ? "Collect certified result rows before treating boundary geometry or equipment geography as a result map."
          : capabilities?.map
            ? "The database map flag is not enough by itself; a loaded geometry source must be tracked before this state should appear map-ready."
            : "County boundary geometry or name matching has not been validated for this state yet.",
    },
    {
      detail: input.reviewRows.length
        ? `${input.reviewRows.length.toLocaleString()} local review rows and ${input.completeness?.countyIndicatorCount ?? input.completeness?.indicatorCount ?? 0} county advisory flags.`
        : "No local review rows are loaded.",
      evidence:
        importWarnings.find((warning) => warning.toLowerCase().includes("review")) ??
        reviewCountyLevelIssue ??
        reviewModeEvidence ??
        (legacyOnly ? "Legacy-only review bundle." : "Review import status inferred from row counts."),
      key: "review",
      label: "Review",
      status: dataNoteStatus(input.reviewRows.length > 0, capabilities?.reviewGraphs, Boolean(reviewCountyLevelIssue) || reviewIsPartial || legacyOnly),
      why: input.reviewRows.length
        ? reviewCountyLevelIssue
          ? reviewCountyLevelIssue
          : reviewIsPartial
          ? "Review rows exist, but they do not cover every loaded result jurisdiction, so charts are screening views rather than complete statewide coverage."
          : legacyOnly
            ? "Review data is loaded from a legacy bundle; use it as context until a newer source-first native parser is available."
            : "Local review rows are loaded and available for advisory screening."
        : "The app needs precinct, ward, municipality, or comparable local reporting-unit rows before it can build review charts.",
    },
    {
      detail: input.turnoutRows.length
        ? `${input.turnoutRows.length.toLocaleString()} turnout rows; ${turnoutWarningRows.toLocaleString()} denominator warning rows.`
        : "No turnout denominator rows are loaded.",
      evidence: eacTurnoutFallback ? "Rows reference EAC fallback data." : "Turnout source status inferred from row counts.",
      key: "turnout",
      label: "Turnout",
      status: dataNoteStatus(input.turnoutRows.length > 0, capabilities?.turnout, eacTurnoutFallback || turnoutWarningRows > 0),
      why: input.turnoutRows.length
        ? eacTurnoutFallback
          ? "Turnout is using EAC fallback rows because a state-native denominator source has not been fully mapped yet."
          : turnoutWarningRows
            ? "Some denominator rows need review because registered-voter counts are missing or zero."
            : "Turnout rows include ballots cast and registered-voter denominators."
        : "The importer still needs an official registered-voter denominator source before turnout charts can be considered ready.",
    },
    {
      detail: input.voteMethodCount
        ? `${input.voteMethodCount.toLocaleString()} EAC participation-method rows.`
        : "No vote-method rows are loaded.",
      evidence: "Candidate-by-method is blocked unless an official source reports candidate totals split by method.",
      key: "vote-methods",
      label: "Vote Methods",
      status: input.voteMethodCount ? "partial" : "missing",
      why: input.voteMethodCount
        ? "EAC participation rows show how voters cast ballots, but they cannot be multiplied into Harris/Trump method totals."
        : "EAC participation-method extraction has not been loaded for this state yet.",
    },
    {
      detail: input.equipmentRows.length
        ? `${input.equipmentRows.length.toLocaleString()} equipment-context rows; registry status: ${adminStatusLabel(equipmentRegistryStatus)}.`
        : "No election equipment context rows are loaded.",
      evidence: verifiedVotingEquipment
        ? "Rows reference Verified Voting Verifier equipment data across the national 2024 registry."
        : "Equipment context status inferred from row counts.",
      key: "equipment",
      label: "Equipment",
      status: input.equipmentRows.length ? "partial" : adminQualityStatus(equipmentRegistryStatus),
      why: input.equipmentRows.length
        ? `Equipment rows document administration context by jurisdiction. They are useful for clustering checks, but they are not vote or turnout rows and cannot prove causation. Still missing: ${adminFamilyWhy(input.adminSourceStatus, "audit")} ${adminFamilyWhy(input.adminSourceStatus, "cvr")} ${adminFamilyWhy(input.adminSourceStatus, "incidents")}`
        : "The app still needs a normalized equipment source, usually Verified Voting Verifier or official state/county equipment records.",
    },
    {
      detail: input.historicalRows.length
        ? `${input.historicalRows.length.toLocaleString()} historical baseline rows.`
        : "No historical baseline rows are loaded.",
      evidence: input.historicalRows.length ? "Historical rows are available for comparison charts." : "Historical backfill remains pending.",
      key: "history",
      label: "History",
      status: dataNoteStatus(input.historicalRows.length > 0, capabilities?.historicalBaseline),
      why: input.historicalRows.length
        ? "Historical context is available, but it remains context and should not be treated as evidence by itself."
        : "The historical official-result backfill has not been loaded for this state yet.",
    },
  ];

  const notes = applyStateDataNoteOverrides(input.stateCode, sections);
  const counts = input.completeness;
  if (!counts || input.coverage?.year !== 2024) return notes;
  const deferred = new Map<string, number>([
    ["review", input.reviewRows.length ? 0 : counts.reviewRowCount],
    ["turnout", input.turnoutRows.length ? 0 : counts.turnoutRowCount],
    ["history", input.historicalRows.length ? 0 : counts.historicalRowCount],
    ["equipment", input.equipmentRows.length ? 0 : counts.equipmentRowCount],
  ]);
  return notes.map(note => {
    const count = deferred.get(note.key);
    const override = stateDataNoteOverrides[input.stateCode.toUpperCase()]?.find(item => item.key === note.key);
    return count ? {
      ...note, status: "partial" as const, detail: `${count.toLocaleString()} rows available.`,
      evidence: override?.evidence ?? "The completeness report lists these rows for this state.",
      why: override?.why ?? "Details were not requested on this tab. Open Exports to inspect the rows.",
    } : note;
  });
}
