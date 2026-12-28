"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { VoteMethodLayer } from "@/lib/vote-method-summary";
import {
  Activity,
  BarChart3,
  BellRing,
  BookOpen,
  ChevronDown,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileCheck2,
  GitBranch,
  Github,
  HeartHandshake,
  History,
  ListChecks,
  Mail,
  MapIcon,
  MoreHorizontal,
  Megaphone,
  Search,
  Send,
  ShieldCheck,
  Server,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  type SVGProps,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { WisconsinAuditReportNote } from "./wi-audit-report-note";
import { workspaceTabSupportsHistoricalYear } from "@/lib/workspace-navigation";
const KlimekFingerprint = dynamic(() => import("./klimek-fingerprint").then(mod => mod.KlimekFingerprint));
const ShpilkinHistogram = dynamic(() => import("./shpilkin-histogram").then(mod => mod.ShpilkinHistogram));
import { WorkspaceGuidedLinks } from "./workspace-guided-links";
import { Eli5 } from "./eli5";
import type { TourStep } from "./guided-tour";
import { ResultsExplorer } from "./results-explorer";
import { WorkspaceContextBar } from "./workspace-context-bar";
import { WorkspaceLayoutBlockV2 } from "./workspace-layout-v2-blocks";
import { WorkspaceLayoutGroupsV3 } from "./workspace-layout-v3-groups";
import { coverageLabels } from "@/lib/result-coverage";
import { candidateNamesForYear } from "@/lib/state-year-results";
import type { SupportedPresidentialYear } from "@/lib/api-version";
import { equipmentClusterDiagnostics } from "@/lib/equipment-diagnostics";
import type { WorkspaceSectionId, WorkspaceTabId } from "@/lib/workspace-layout";
import {
  workspaceAccentForeground,
  workspaceViewportVisibilityAttributes,
  type WorkspaceLayoutManifestV2,
  type WorkspaceVisibilityContext,
} from "@/lib/workspace-layout-v2";
import {
  reviewViewConfigurationV2,
  workspaceCustomRowsV2 as workspaceCustomRows,
  workspaceLayoutSettingsV2 as workspaceLayoutSettings,
  workspaceProductionNodeV2,
  workspaceSectionStateV2 as workspaceSectionState,
} from "@/lib/workspace-layout-v2-runtime";
import type { WorkspaceLayoutManifestV3, WorkspaceProductionNodeV3 } from "@/lib/workspace-layout-v3";
import { workspaceLayoutSettingsV3, workspaceRuntimeGroupsV3 } from "@/lib/workspace-layout-v3-runtime";
import type {
  AnalysisIndicator,
  AdminSourceStatusSummary,
  CompletenessSummary,
  CoverageSummary,
  ElectronicIntegrityStateSummary,
  ElectronicIntegrityRequestOperationSummary,
  SourceRecordsRequestOperationSummary,
  EquipmentClusterDiagnostic,
  EquipmentRowSummary,
  HistoricalResultRowSummary,
  ImportRunSummary,
  ResultRow,
  ReviewRowSummary,
  SecurityIncidentSummary,
  SourceSummary,
  StateSummary,
  TurnoutRowSummary,
  VoteMethodRowSummary,
} from "@/lib/types";
import { useWorkspaceTour } from "./workspace/use-workspace-tour";
import {
  flagMethodologyGuides,
  reviewerChecklist,
  guidedWorkflowCards,
  glossaryEntries,
  methodologyGuides,
} from "./workspace/guides";
import {
  indicatorLabel,
  indicatorExplanation,
  indicatorScopeLabel,
  auditContextSummary,
  denominatorContextSummary,
  buildEvidenceReadinessDimensions,
  buildFlagExplanation,
  severityBucket,
  countyLevelReviewIssue,
} from "./workspace/review";
import {
  formatCapability,
  statusLabel,
  pct,
  summaryValue,
  hasNativeImport,
  hasLegacyImport,
  dateLabel,
} from "./workspace/format";
import {
  adminStatusLabel,
  adminQualityStatus,
  adminFamilyWhy,
  electronicQualityStatus,
  electronicArtifactLabel,
  evidenceStatusLabel,
  buildDataNoteSections,
} from "./workspace/data-notes";
import { staticChartDiagnostic } from "./workspace/diagnostics";
import { QualityBadge, ChartQualityNotice, ChartGate } from "./workspace/quality";
import { DataNotesPanel, SourceProvenanceList, SourceProvenanceDetails } from "./workspace/sources";
import { buildReportIssueUrl, buildRecordsResponseUrl } from "./workspace/issues";
import { useHistorySelection } from "./workspace/history-selection";
import { downloadBlob, downloadTextFile } from "./workspace/downloads";
import type { ScreeningGraphType } from "./workspace/screening";

const WorkspaceSourceCatalog = dynamic(() => import("./workspace-source-catalog").then(mod => mod.WorkspaceSourceCatalog));
const ReviewScreening = dynamic(() => import("./workspace/screening").then(mod => mod.ReviewScreening));
const HistorySummary = dynamic(() => import("./workspace/history").then(mod => mod.HistorySummary));
const HistoryCharts = dynamic(() => import("./workspace/history").then(mod => mod.HistoryCharts));
const noHistory: HistoricalResultRowSummary[] = [];

type WorkspaceTabsProps = {
  dataRevision: string;
  countyVoteRaces: import("@/lib/county-vote-races").CountyVoteRace[];
  adminSourceStatus: AdminSourceStatusSummary | undefined;
  browserRCalculationsEnabled: boolean;
  coverage: CoverageSummary | null;
  countyLabel: string;
  electronicIntegrityStatus: ElectronicIntegrityStateSummary | undefined;
  electionYear: SupportedPresidentialYear;
  historicalBroadSignalWarning?: string;
  electronicIntegrityRequests: ElectronicIntegrityRequestOperationSummary;
  sourceRecordsRequests: SourceRecordsRequestOperationSummary;
  equipmentExplorerEnabled: boolean;
  equipmentRows: EquipmentRowSummary[];
  securityIncidents: SecurityIncidentSummary[];
  historicalRows: HistoricalResultRowSummary[];
  initialFips?: string;
  initialMapMode?: import("@/lib/workspace-navigation").WorkspaceMapMode;
  initialTab?: string;
  importRuns: ImportRunSummary[];
  indicators: AnalysisIndicator[];
  indicatorsEvaluated: boolean;
  layoutManifest: WorkspaceLayoutManifestV2;
  layoutManifestDigest: string;
  layoutRevisionId: string;
  layoutManifestV3?: WorkspaceLayoutManifestV3;
  reviewRows: ReviewRowSummary[];
  results: ResultRow[];
  candidateTotals: [string, number][];
  selectedCompleteness: CompletenessSummary | undefined;
  selectedState: StateSummary | undefined;
  selectedStateCode: string;
  sources: SourceSummary[];
  states: StateSummary[];
  totalVotes: number;
  turnoutRows: TurnoutRowSummary[];
  voteMethodRows: VoteMethodRowSummary[];
  voteMethodCount: number;
  voteMethodLayers: VoteMethodLayer[];
  hasSecurityRecords: boolean;
};

type TabKey = WorkspaceTabId;

type ReviewView = "overview" | "tools" | "screening" | "indicators" | "methodology";
const tabs: Array<{ icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number }>; key: TabKey; label: string }> = [
  { icon: MapIcon, key: "map", label: "Map" },
  { icon: BarChart3, key: "review", label: "Review Center" },
  { icon: History, key: "history", label: "History" },
  { icon: Activity, key: "methods", label: "Vote Methods" },
  { icon: Server, key: "electronic", label: "Electronic Integrity" },
  { icon: ListChecks, key: "planner", label: "Source Planner" },
  { icon: FileCheck2, key: "data", label: "Data & Sources" },
  { icon: BookOpen, key: "methodology", label: "Review Guide" },
  { icon: Download, key: "exports", label: "Exports & API" },
  { icon: GitBranch, key: "imports", label: "Import Runs" },
  { icon: HeartHandshake, key: "support", label: "Support" },
  { icon: Mail, key: "contact", label: "Contact" },
];

const primaryWorkspaceTabOrder: TabKey[] = ["map", "review", "history", "methods", "data"];
const secondaryWorkspaceTabGroups: Array<{ label: string; tabKeys: TabKey[] }> = [
  {
    label: "Learn & investigate",
    tabKeys: ["methodology", "electronic", "planner"],
  },
  {
    label: "Use the data",
    tabKeys: ["exports", "imports"],
  },
  {
    label: "Help",
    tabKeys: ["support", "contact"],
  },
];

const reviewViewOptions: Array<{ key: ReviewView; label: string; summary: string }> = [
  { key: "overview", label: "Overview", summary: "Status, readiness, top flags, and next actions" },
  { key: "tools", label: "Evidence Tools", summary: "Readiness gaps and flag explainability" },
  { key: "indicators", label: "Indicators", summary: "Search, filter, and inspect advisory rows" },
  { key: "screening", label: "Screening", summary: "Charts, ticket-splitting proxy, and caveats" },
  { key: "methodology", label: "Methodology", summary: "How each advisory flag is calculated" },
];

const reviewViewBySectionId = {
  overview: "overview",
  "evidence-tools": "tools",
  screening: "screening",
  indicators: "indicators",
  methodology: "methodology",
} as const;

function buildLayoutSectionProps(
  manifest: WorkspaceLayoutManifestV2,
  tabId: WorkspaceTabId,
  sectionId: WorkspaceSectionId,
  context: WorkspaceVisibilityContext,
) {
  const state = workspaceSectionState(manifest, tabId, sectionId, context);
  const span = state.presentation?.span;
  return {
    ...workspaceViewportVisibilityAttributes(state.visibility),
    "data-layout-density": state.presentation?.density ?? "comfortable",
    "data-layout-coverage-variant": state.config?.coverageVariant,
    "data-layout-legend-position": state.config?.legendPosition,
    "data-layout-provenance-initial": state.config?.provenanceInitialState,
    "data-layout-provenance-variant": state.config?.provenanceVariant,
    "data-layout-snapshot-variant": state.config?.snapshotVariant,
    "data-layout-emphasis": state.presentation?.emphasis ?? "standard",
    "data-layout-map-composition": state.config?.mapComposition,
    "data-layout-section": `${tabId}:${sectionId}`,
    "data-layout-surface": state.presentation?.surface ?? "panel",
    hidden: !state.visible,
    style: {
      "--layout-span-desktop": span?.desktop ?? 12,
      "--layout-span-mobile": span?.mobile ?? 12,
      "--layout-span-tablet": span?.tablet ?? 12,
      order: state.order,
    } as CSSProperties,
  };
}

export function WorkspaceTabs({
  countyVoteRaces,
  adminSourceStatus,
  browserRCalculationsEnabled,
  electronicIntegrityStatus,
  electronicIntegrityRequests,
  sourceRecordsRequests,
  electionYear,
  dataRevision,
  historicalBroadSignalWarning,
  coverage,
  countyLabel,
  equipmentExplorerEnabled,
  equipmentRows,
  securityIncidents,
  historicalRows,
  initialFips,
  initialMapMode,
  initialTab,
  importRuns,
  indicators,
  indicatorsEvaluated,
  layoutManifest,
  layoutManifestDigest,
  layoutRevisionId,
  layoutManifestV3,
  reviewRows,
  results,
  candidateTotals,
  selectedCompleteness,
  selectedState,
  selectedStateCode,
  sources,
  states,
  totalVotes,
  turnoutRows,
  voteMethodRows,
  voteMethodCount,
  voteMethodLayers,
  hasSecurityRecords,
}: WorkspaceTabsProps) {
  const layoutSettings = workspaceLayoutSettings(layoutManifest);
  const layoutV3Settings = layoutManifestV3 ? workspaceLayoutSettingsV3(layoutManifestV3) : undefined;
  const layoutDesignSettings = layoutV3Settings ?? layoutSettings;
  const layoutTabs = useMemo(
    () => layoutManifest.tabs
      .filter((tab) => tab.visible)
      .map((tab) => tabs.find((item) => item.key === tab.id))
      .filter((tab): tab is (typeof tabs)[number] => Boolean(tab)),
    [layoutManifest],
  );
  const workspaceNavigation = useMemo(() => {
    const tabByKey = new Map(layoutTabs.map((tab) => [tab.key, tab] as const));
    const primary = primaryWorkspaceTabOrder
      .map((key) => tabByKey.get(key))
      .filter((tab): tab is (typeof tabs)[number] => Boolean(tab));
    const groups = secondaryWorkspaceTabGroups
      .map((group) => ({
        label: group.label,
        tabs: group.tabKeys
          .map((key) => tabByKey.get(key))
          .filter((tab): tab is (typeof tabs)[number] => Boolean(tab)),
      }))
      .filter((group) => group.tabs.length > 0);
    const assignedKeys = new Set([...primary.map((tab) => tab.key), ...groups.flatMap((group) => group.tabs.map((tab) => tab.key))]);
    const ungrouped = layoutTabs.filter((tab) => !assignedKeys.has(tab.key));

    if (ungrouped.length) {
      groups.push({ label: "More", tabs: ungrouped });
    }

    return {
      all: [...primary, ...groups.flatMap((group) => group.tabs)],
      groups,
      primary,
    };
  }, [layoutTabs]);
  const layoutReviewConfiguration = useMemo(() => reviewViewConfigurationV2(layoutManifest), [layoutManifest]);
  const layoutReviewViewOptions = useMemo(() => {
    const reviewConfiguration = layoutReviewConfiguration;
    return reviewConfiguration.viewOrder
      .map((sectionId) => reviewViewOptions.find(
        (option) => option.key === reviewViewBySectionId[sectionId as keyof typeof reviewViewBySectionId],
      ))
      .filter((option): option is (typeof reviewViewOptions)[number] => Boolean(option));
  }, [layoutReviewConfiguration]);
  const layoutDefaultReviewView = reviewViewBySectionId[
    layoutReviewConfiguration.defaultView as keyof typeof reviewViewBySectionId
  ] ?? "overview";
  const router = useRouter();
  const activeTab = initialTab && layoutTabs.some((item) => item.key === initialTab)
    ? initialTab as TabKey
    : "map";
  const activeSecondaryTab = workspaceNavigation.groups
    .flatMap((group) => group.tabs)
    .find((tab) => tab.key === activeTab);
  const [copiedElectronicDraft, setCopiedElectronicDraft] = useState(false);
  const [copiedSourceRecordsDraft, setCopiedSourceRecordsDraft] = useState(false);
  const [enabledScreeningGraphs, setEnabledScreeningGraphs] = useState<ScreeningGraphType[]>([
    "voteShareScatter",
    "dropoffHistogram",
  ]);
  const [screeningJurisdiction, setScreeningJurisdiction] = useState("");
  const [acknowledgedChartKeys, setAcknowledgedChartKeys] = useState<string[]>([]);
  const [requestGuideOpen, setRequestGuideOpen] = useState(false);
  const [isDataNotesCollapsed, setIsDataNotesCollapsed] = useState(
    () => layoutSettings.notesDefault !== "expanded",
  );
  const [reviewQuery, setReviewQuery] = useState("");
  const [reviewType, setReviewType] = useState("all");
  const [reviewView, setReviewView] = useState<ReviewView>(() => layoutDefaultReviewView);
  const previousLayoutDefaultReviewView = useRef(layoutDefaultReviewView);
  const activeLayoutTab = layoutManifest.tabs.find((tab) => tab.id === activeTab);
  const activeLayoutDensity = activeLayoutTab?.settings?.density ?? "comfortable";
  const activeNotesPosition = activeLayoutTab?.settings?.notesPosition ?? "side";
  // The inventory describes the 2024 package. It can drive availability
  // and tour links, but never substitutes for the rows in a chart or file.
  const inventory = electionYear === 2024 ? selectedCompleteness : undefined;
  const layoutVisibilityContext = useMemo(() => ({
    capabilities: booleanCapabilityFacts(coverage?.capabilities ?? selectedState?.capabilities),
    data: {
      equipment: equipmentRows.length > 0 || Boolean(inventory?.equipmentRowCount),
      historical: historicalRows.length > 0 || Boolean(inventory?.historicalRowCount),
      indicators: indicators.length > 0 || Boolean(inventory?.indicatorCount),
      results: results.length > 0,
      review: reviewRows.length > 0 || Boolean(inventory?.reviewRowCount),
      sources: sources.length > 0,
      turnout: turnoutRows.length > 0 || Boolean(inventory?.turnoutRowCount),
    },
    state: selectedStateCode,
    validation: coverage?.validation.errors.length
      ? "failed" as const
      : coverage?.validation.warnings.length
        ? "warning" as const
        : coverage?.validation.passed ? "passed" as const : "unknown" as const,
    year: electionYear,
  }), [coverage, electionYear, equipmentRows.length, historicalRows.length, indicators.length, inventory, results.length, reviewRows.length, selectedState?.capabilities, selectedStateCode, sources.length, turnoutRows.length]);
  const layoutSectionProps = (
    manifest: WorkspaceLayoutManifestV2,
    tabId: WorkspaceTabId,
    sectionId: WorkspaceSectionId,
  ) => buildLayoutSectionProps(manifest, tabId, sectionId, layoutVisibilityContext);

  const activeCustomRows = workspaceCustomRows(layoutManifest, activeTab, layoutVisibilityContext);
  const activeLayoutGroups = layoutManifestV3
    ? workspaceRuntimeGroupsV3(layoutManifestV3, activeTab, layoutVisibilityContext)
    : [];
  const mapProvenanceConfig = workspaceProductionNodeV2(layoutManifest, "map", "source-provenance")?.config;
  const dataProvenanceConfig = workspaceProductionNodeV2(layoutManifest, "data", "source-provenance")?.config;
  const workspaceNavigationContext = useMemo(() => ({
    fips: initialFips,
    mode: initialMapMode,
    state: selectedStateCode,
    tab: activeTab,
    year: electionYear,
  }), [activeTab, electionYear, initialFips, initialMapMode, selectedStateCode]);
  const rCalculationContext = useMemo(() => ({
    enabled: browserRCalculationsEnabled,
    layoutManifestDigest,
    layoutRevisionId,
    results,
  }), [
    browserRCalculationsEnabled,
    layoutManifestDigest,
    layoutRevisionId,
    results,
  ]);
  const contextGeographies = useMemo(() => {
    const geographies = new Map<string, string>();

    for (const row of results) {
      const taggedFips = row.jurisdictionTag?.match(/^county:(\d{5})$/)?.[1];
      const fips = taggedFips
        ?? (row.level === "county" && /^\d{5}$/.test(row.jurisdictionCode)
          ? row.jurisdictionCode
          : undefined);
      if (fips && !geographies.has(fips)) {
        geographies.set(fips, row.jurisdictionName);
      }
    }

    return Array.from(geographies, ([code, name]) => ({ code, name }))
      .sort((left, right) => left.name.localeCompare(right.name));
  }, [results]);

  useEffect(() => {
    const defaultChanged = previousLayoutDefaultReviewView.current !== layoutDefaultReviewView;
    previousLayoutDefaultReviewView.current = layoutDefaultReviewView;
    if (defaultChanged || !layoutReviewViewOptions.some((option) => option.key === reviewView)) {
      setReviewView(layoutDefaultReviewView);
    }
  }, [layoutDefaultReviewView, layoutReviewViewOptions, reviewView]);

  const selectTab = useCallback((requested: TabKey) => {
    const tab = layoutTabs.some((item) => item.key === requested) ? requested : "map";
    // Keep the current view until the destination's complete rows arrive.
    const url = new URL(window.location.href);
    if (!workspaceTabSupportsHistoricalYear(tab)) {
      url.searchParams.set("year", "2024");
    }
    if (tab !== "map") {
      url.searchParams.delete("mode");
      url.searchParams.delete("race");
      url.searchParams.delete("fips");
    }
    url.searchParams.set("state", selectedStateCode);
    url.searchParams.set("tab", tab);
    if (tab === activeTab) {
      window.history.replaceState(null, "", url);
      return;
    }
    router.push(`/?${url.searchParams}${url.hash}`, { scroll: false });
  }, [activeTab, layoutTabs, router, selectedStateCode]);

  const syncReviewTourStep = (step: TourStep) => {
    if (step.reviewView && layoutReviewViewOptions.some((option) => option.key === step.reviewView)) {
      setReviewView(step.reviewView as ReviewView);
    }
  };

  const stateName = selectedState?.name ?? selectedStateCode;
  const indicatorTypes = useMemo(
    () => Array.from(new Set(indicators.map((indicator) => indicator.type))).sort(),
    [indicators],
  );

  const filteredIndicators = useMemo(() => {
    const query = reviewQuery.trim().toLowerCase();
    return indicators
      .filter((indicator) => {
        const typeMatches = reviewType === "all" || indicator.type === reviewType;
        const queryMatches =
          !query ||
          indicator.jurisdictionName.toLowerCase().includes(query) ||
          indicator.label.toLowerCase().includes(query) ||
          indicator.summary.toLowerCase().includes(query);
        return typeMatches && queryMatches;
      })
      .sort(
        (left, right) =>
          right.severity - left.severity || left.jurisdictionName.localeCompare(right.jurisdictionName),
      );
  }, [indicators, reviewQuery, reviewType]);

  const countyIndicators = useMemo(() => indicators.filter((indicator) => indicator.level === "county"), [indicators]);
  const flaggedCountyCount = useMemo(
    () => new Set(countyIndicators.map((indicator) => indicator.jurisdictionCode)).size,
    [countyIndicators],
  );
  const flaggedAreaCount = useMemo(
    () => new Set(indicators.map((indicator) => `${indicator.level}:${indicator.jurisdictionCode}`)).size,
    [indicators],
  );

  const advisoryCount = (count: number) => indicatorsEvaluated ? count.toLocaleString() : "Not evaluated";
  const highestSeverity = indicators.reduce<number | null>(
    (highest, indicator) => highest === null ? indicator.severity : Math.max(highest, indicator.severity), null,
  );

  const groupedIndicatorCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const indicator of indicators) {
      counts.set(indicator.label, (counts.get(indicator.label) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [indicators]);

  const reviewJurisdictionOptions = useMemo(() => {
    const counts = new Map<string, { jurisdictionName: string; rows: number }>();

    for (const row of reviewRows) {
      const current = counts.get(row.jurisdictionCode) ?? {
        jurisdictionName: row.jurisdictionName,
        rows: 0,
      };
      current.rows += 1;
      counts.set(row.jurisdictionCode, current);
    }

    return Array.from(counts.entries())
      .map(([jurisdictionCode, entry]) => ({
        jurisdictionCode,
        jurisdictionName: entry.jurisdictionName,
        rows: entry.rows,
      }))
      .sort((a, b) => b.rows - a.rows || a.jurisdictionName.localeCompare(b.jurisdictionName));
  }, [reviewRows]);

  useEffect(() => {
    const fallback = reviewJurisdictionOptions[0]?.jurisdictionCode ?? "";
    setScreeningJurisdiction((current) =>
      current && reviewJurisdictionOptions.some((option) => option.jurisdictionCode === current) ? current : fallback,
    );
  }, [reviewJurisdictionOptions]);

  const selectedReviewRows = useMemo(
    () => reviewRows.filter((row) => row.jurisdictionCode === screeningJurisdiction),
    [reviewRows, screeningJurisdiction],
  );
  const selectedReviewJurisdiction = reviewJurisdictionOptions.find(
    (option) => option.jurisdictionCode === screeningJurisdiction,
  );
  const reviewGraphCoverageIsPartial =
    reviewRows.length > 0 && reviewJurisdictionOptions.length < Math.max(1, results.length);
  const reviewLimitation = countyLevelReviewIssue(reviewRows);
  const selectedReviewJurisdictionName = selectedReviewJurisdiction?.jurisdictionName ?? stateName;

  const acknowledgeChart = (key: string) => {
    setAcknowledgedChartKeys((current) => (current.includes(key) ? current : [...current, key]));
  };

  const candidateNames = candidateNamesForYear(electionYear);

  const historySelection = useHistorySelection(activeTab === "history" ? historicalRows : noHistory, selectedStateCode);
  const topIndicators = filteredIndicators.slice(0, 6);
  const voteMethodSummaries = useMemo(() => {
    const summaries = new Map<
      string,
      {
        label: string;
        reportedRows: number;
        totalVoters: number;
        unavailableRows: number;
        voters: number;
      }
    >();

    for (const row of voteMethodRows) {
      const current = summaries.get(row.method) ?? {
        label: row.methodLabel,
        reportedRows: 0,
        totalVoters: 0,
        unavailableRows: 0,
        voters: 0,
      };
      if (row.valueStatus === "reported" && row.voters !== null) {
        current.reportedRows += 1;
        current.voters += row.voters;
        current.totalVoters += row.totalVoters ?? 0;
      } else {
        current.unavailableRows += 1;
      }
      summaries.set(row.method, current);
    }

    return Array.from(summaries.entries())
      .map(([method, summary]) => ({
        ...summary,
        method,
        share: summary.totalVoters > 0 ? (summary.voters / summary.totalVoters) * 100 : null,
      }))
      .sort((a, b) => b.voters - a.voters);
  }, [voteMethodRows]);
  const voteMethodJurisdictions = new Set(voteMethodRows.map((row) => row.jurisdictionCode || row.jurisdictionName)).size;
  const voteMethodUnavailableRows = voteMethodRows.filter((row) => row.valueStatus !== "reported").length;
  const equipmentJurisdictions = new Set(equipmentRows.map((row) => row.jurisdictionCode || row.jurisdictionName)).size;
  const equipmentUniformityWarnings = equipmentRows.filter((row) => row.uniformityWarningRequired).length;
  const electronicArtifacts = electronicIntegrityStatus?.artifacts ?? [];
  const electronicLoadedArtifacts = electronicArtifacts.filter((artifact) => artifact.status === "loaded").length;
  const electronicRequestRequired = electronicArtifacts.filter((artifact) => artifact.requestRequired).length;
  const electronicCvrArtifact = electronicArtifacts.find((artifact) => artifact.type === "cast_vote_records");
  const electronicAuditArtifact = electronicArtifacts.find((artifact) => artifact.type === "audit_results");
  const electronicRequestArtifacts = electronicArtifacts.filter((artifact) => artifact.requestRequired);
  const electronicRequestRows = electronicIntegrityRequests.requests;
  const electronicRequestQueueCount = electronicRequestRows.length;
  const electronicDraftFiles = electronicIntegrityRequests.summary.draftFiles;
  const electronicStateDraft = electronicDraftFiles.find((draft) => draft.state === selectedStateCode);
  const electronicRequestStatusCounts = electronicRequestRows.reduce<Record<string, number>>((counts, request) => {
    counts[request.status] = (counts[request.status] ?? 0) + 1;
    return counts;
  }, {});
  const sourceRecordsRequestRows = sourceRecordsRequests.requests;
  const sourceRecordsRequestQueueCount = sourceRecordsRequestRows.length;
  const totalRecordsRequestQueueCount = electronicRequestQueueCount + sourceRecordsRequestQueueCount;

  const renderWorkspaceTabButton = (
    tab: (typeof tabs)[number],
    presentation: "menu" | "tab" = "tab",
  ) => {
    const Icon = tab.icon;
    const selected = activeTab === tab.key;
    return (
      <button
        aria-current={presentation === "menu" && selected ? "page" : undefined}
        aria-selected={presentation === "tab" ? selected : undefined}
        className="tab-button"
        data-tour={`tab-${tab.key}`}
        id={`workspace-tab-${tab.key}`}
        key={tab.key}
        onClick={() => selectTab(tab.key)}
        role={presentation === "tab" ? "tab" : undefined}
        type="button"
      >
        <Icon aria-hidden size={16} />
        <span>{tab.label}</span>
        {tab.key === "electronic" && totalRecordsRequestQueueCount > 0 && (
          <span className="tab-alert-badge" aria-label={`${totalRecordsRequestQueueCount} records requests need review`}>
            {totalRecordsRequestQueueCount}
          </span>
        )}
      </button>
    );
  };

  const sourceRecordsDraftFiles = sourceRecordsRequests.summary.draftFiles;
  const sourceRecordsStateDraft = sourceRecordsDraftFiles.find((draft) => draft.state === selectedStateCode);
  const sourceRecordsRequestStatusCounts = sourceRecordsRequestRows.reduce<Record<string, number>>((counts, request) => {
    counts[request.status] = (counts[request.status] ?? 0) + 1;
    return counts;
  }, {});

  const copyElectronicDraft = async () => {
    if (!electronicStateDraft?.emailBody) return;
    try {
      await navigator.clipboard.writeText(electronicStateDraft.emailBody);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = electronicStateDraft.emailBody;
      textarea.setAttribute("readonly", "true");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedElectronicDraft(true);
    window.setTimeout(() => setCopiedElectronicDraft(false), 2200);
  };

  const copySourceRecordsDraft = async () => {
    if (!sourceRecordsStateDraft?.emailBody) return;
    try {
      await navigator.clipboard.writeText(sourceRecordsStateDraft.emailBody);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = sourceRecordsStateDraft.emailBody;
      textarea.setAttribute("readonly", "true");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedSourceRecordsDraft(true);
    window.setTimeout(() => setCopiedSourceRecordsDraft(false), 2200);
  };
  const electronicStatusCounts = electronicArtifacts.reduce<Record<string, number>>((counts, artifact) => {
    counts[artifact.status] = (counts[artifact.status] ?? 0) + 1;
    return counts;
  }, {});
  const equipmentDiagnostics = useMemo(
    () => equipmentClusterDiagnostics({ equipmentRows, indicators, reviewRowCount: reviewRows.length }).slice(0, 8),
    [equipmentRows, indicators, reviewRows.length],
  );
  const equipmentVendorSummaries = useMemo(() => {
    const summaries = new Map<
      string,
      {
        jurisdictions: Set<string>;
        pollBooks: Set<string>;
        systems: Set<string>;
        vendor: string;
      }
    >();

    for (const row of equipmentRows) {
      const key = row.vendor || "Not recorded";
      const current =
        summaries.get(key) ??
        {
          jurisdictions: new Set<string>(),
          pollBooks: new Set<string>(),
          systems: new Set<string>(),
          vendor: key,
        };
      current.jurisdictions.add(row.jurisdictionCode || row.jurisdictionName);
      if (row.systemName) {
        current.systems.add(row.systemName);
      }
      if (row.pollBookSystem) {
        current.pollBooks.add(row.pollBookSystem);
      }
      summaries.set(key, current);
    }

    return Array.from(summaries.values())
      .map((summary) => ({
        jurisdictionCount: summary.jurisdictions.size,
        pollBookCount: summary.pollBooks.size,
        systemCount: summary.systems.size,
        vendor: summary.vendor,
      }))
      .sort((a, b) => b.jurisdictionCount - a.jurisdictionCount || a.vendor.localeCompare(b.vendor));
  }, [equipmentRows]);
  const capabilityEntries = coverage
    ? Object.entries(coverage.capabilities).filter(([key]) => key !== "notes")
    : [];
  const pendingCapabilities = capabilityEntries.filter(([, value]) => !value);
  const readyCapabilities = capabilityEntries.filter(([, value]) => value);
  const selectedImportRuns = importRuns.filter((run) => (
    run.state === selectedStateCode
    && (activeTab !== "exports" || run.electionYear === electionYear)
  ));
  const latestRun = selectedImportRuns[0];
  const sourcesWithoutUrls = sources.filter((source) => !source.sourceUrl.trim());
  const currentImportIsLegacyOnly = hasLegacyImport(selectedImportRuns) && !hasNativeImport(selectedImportRuns);
  const reviewCompletenessIssues = [
    reviewGraphCoverageIsPartial
      ? `Review charts cover ${reviewJurisdictionOptions.length.toLocaleString()} of ${results.length.toLocaleString()} loaded result jurisdictions, so this is not complete statewide chart coverage.`
      : "",
    reviewLimitation ?? "",
    currentImportIsLegacyOnly ? "This state is still using a legacy static review bundle rather than a source-first native parser." : "",
  ].filter(Boolean) as string[];
  const flagMixDiagnostic = staticChartDiagnostic({
    acknowledgementKey: `flag-mix:${selectedStateCode}:${groupedIndicatorCounts.length}:${reviewRows.length}:${results.length}` ,
    actionHref: `/?state=${selectedStateCode}&tab=planner`,
    actionLabel: "What source would improve this?",
    checked: reviewCompletenessIssues.length ? [] : ["Flag mix uses the currently loaded advisory indicators for this state."],
    issues: reviewCompletenessIssues,
    rowCount: groupedIndicatorCounts.length,
    status: groupedIndicatorCounts.length === 0 ? "blocked" : reviewCompletenessIssues.length ? "acknowledgement_required" : "ready",
    summary:
      reviewCompletenessIssues.length > 0
        ? "This flag-mix chart is based on partial or caveated review data. Read the limits before interpreting the counts."
        : "This flag-mix chart is based on the currently loaded advisory indicators for the selected state.",
    title: `${stateName} flag mix`,
  });
  const voteMethodDiagnostic = staticChartDiagnostic({
    acknowledgementKey: `vote-method:${selectedStateCode}:${voteMethodRows.length}:${voteMethodUnavailableRows}` ,
    actionHref: `/?state=${selectedStateCode}&tab=data`,
    actionLabel: "What source would improve this?",
    checked: voteMethodRows.length ? [`${voteMethodRows.length.toLocaleString()} participation-method rows are loaded.`] : [],
    issues: [
      "EAC participation-method rows describe how voters cast ballots; they do not split candidate votes by method.",
      voteMethodUnavailableRows ? `${voteMethodUnavailableRows.toLocaleString()} method rows have unavailable values.` : "",
    ].filter(Boolean) as string[],
    rowCount: voteMethodRows.length,
    status: voteMethodRows.length ? "acknowledgement_required" : "blocked",
    summary: "Vote-method charts are partial context only. Read the limits before using them beside candidate results.",
    title: `${stateName} vote-method context`,
  });
  const equipmentContextDiagnostic = staticChartDiagnostic({
    acknowledgementKey: `equipment-context:${selectedStateCode}:${equipmentRows.length}:${equipmentDiagnostics.length}` ,
    actionHref: `/?state=${selectedStateCode}&tab=data`,
    actionLabel: "What source would improve this?",
    checked: equipmentRows.length ? [`${equipmentRows.length.toLocaleString()} equipment-context rows are loaded.`] : [],
    issues: [
      "Equipment charts are administration context only; they do not prove causation for vote patterns.",
      "They may not prove every precinct inside a county used the same setup.",
      equipmentUniformityWarnings ? `${equipmentUniformityWarnings.toLocaleString()} rows carry uniformity warning notes.` : "",
    ].filter(Boolean) as string[],
    rowCount: equipmentRows.length,
    status: equipmentRows.length ? "acknowledgement_required" : "blocked",
    summary: "Equipment charts are partial context. Read the limits before comparing equipment groups to flagged jurisdictions.",
    title: `${stateName} equipment context`,
  });
  const flagMixAcknowledged = acknowledgedChartKeys.includes(flagMixDiagnostic.acknowledgementKey);
  const voteMethodAcknowledged = acknowledgedChartKeys.includes(voteMethodDiagnostic.acknowledgementKey);
  const equipmentContextAcknowledged = acknowledgedChartKeys.includes(equipmentContextDiagnostic.acknowledgementKey);
  const dataNoteSections = buildDataNoteSections({
    adminSourceStatus,
    completeness: selectedCompleteness,
    coverage,
    historicalRows,
    importRuns: selectedImportRuns,
    equipmentRows,
    results,
    reviewRows,
    sources,
    stateCode: selectedStateCode,
    turnoutRows,
    voteMethodCount,
  });
  const evidenceReadiness = useMemo(
    () =>
      buildEvidenceReadinessDimensions({
        adminSourceStatus,
        coverage,
        dataNotes: dataNoteSections,
        electronicIntegrityStatus,
        historicalRows,
        indicators,
        reviewRows,
        sourceRecordsRequestRows,
        sources,
        turnoutRows,
      }),
    [
      adminSourceStatus,
      coverage,
      dataNoteSections,
      electronicIntegrityStatus,
      historicalRows,
      indicators,
      reviewRows,
      sourceRecordsRequestRows,
      sources,
      turnoutRows,
    ],
  );
  const evidenceReadinessScorePct = Math.round(evidenceReadiness.score * 100);
  const evidenceGapPriorities = evidenceReadiness.dimensions
    .filter((dimension) => dimension.score < 1)
    .sort((a, b) => a.score - b.score)
    .slice(0, 5);
  const flagExplanations = useMemo(
    () =>
      topIndicators.slice(0, 3).map((indicator) =>
        buildFlagExplanation({
          dataNotes: dataNoteSections,
          indicator,
          reviewRows,
          sources,
        }),
      ),
    [dataNoteSections, reviewRows, sources, topIndicators],
  );
  const dataIssueUrl = buildReportIssueUrl({
    context: "Selected state workspace",
    sourceUrl: sources[0]?.sourceUrl || undefined,
    stateCode: selectedStateCode,
    stateName,
  });
  const reviewIssueUrl = buildReportIssueUrl({
    chart: "Review Center",
    context: "Review Center",
    jurisdiction: selectedReviewJurisdictionName,
    sourceUrl: sources[0]?.sourceUrl || undefined,
    stateCode: selectedStateCode,
    stateName,
  });
  const recordsResponseUrl = buildRecordsResponseUrl({
    custodian: electronicRequestRows[0]?.primaryCustodian,
    requestId: electronicRequestRows[0]?.requestId,
    stateCode: selectedStateCode,
    stateName,
  });
  const sourceRecordsResponseUrl = buildRecordsResponseUrl({
    custodian: sourceRecordsRequests.contacts[0]?.primaryCustodian,
    requestId: sourceRecordsRequestRows[0]?.requestId,
    stateCode: selectedStateCode,
    stateName,
  });
  const validationChecks = [
    {
      detail: `${coverage?.loadedJurisdictions ?? results.length} loaded jurisdictions`,
      label: "Result rows loaded",
      passed: results.length > 0,
    },
    {
      detail: `${sources.length} source document record${sources.length === 1 ? "" : "s"}`,
      label: "Source records with URLs",
      passed: sources.length > 0 && !sourcesWithoutUrls.length,
    },
    {
      detail: coverageLabels[coverage?.validation.status ?? "unavailable"],
      label: "Coverage validation",
      passed: Boolean(coverage?.validation.passed),
    },
    {
      detail: "Geometry source availability is not a map join validation.",
      label: "Map geometry source",
      passed: Boolean(coverage?.capabilities.map && selectedCompleteness?.mapGeometrySourceCount),
    },
    {
      detail: `${reviewRows.length.toLocaleString()} review rows, advisory indicators: ${advisoryCount(indicators.length)}`,
      label: "Review data",
      passed: reviewRows.length > 0,
    },
  ];

  const { GuidedTour, buildWorkspaceTourSteps, loadError } = useWorkspaceTour();
  const workspaceTourSteps = useMemo(
    () =>
      buildWorkspaceTourSteps ? buildWorkspaceTourSteps({
        visibleTabs: layoutTabs.map(tab => tab.key),
        hasCoverage: Boolean(coverage),
        hasElectronicDraft: Boolean(electronicStateDraft),
        hasElectronicRequestRows: electronicRequestRows.length > 0,
        hasSourceRecordsDraft: Boolean(sourceRecordsStateDraft),
        hasSourceRecordsRequestRows: sourceRecordsRequestRows.length > 0,
        hasHistoricalRows: layoutVisibilityContext.data.historical,
        hasImportRuns: selectedImportRuns.length > 0 || Boolean(inventory?.importRunCount),
        hasResults: results.length > 0,
        hasReviewRows: layoutVisibilityContext.data.review,
        hasSources: sources.length > 0,
        hasTurnoutRows: turnoutRows.length > 0 || Boolean(inventory?.turnoutRowCount),
        hasVoteMethodRows: voteMethodCount > 0,
        hasEquipmentRows: layoutVisibilityContext.data.equipment,
        stateName,
      }) : [],
    [
      buildWorkspaceTourSteps,
      coverage,
      electronicRequestRows.length,
      electronicStateDraft,
      sourceRecordsRequestRows.length,
      sourceRecordsStateDraft,
      inventory,
      layoutTabs,
      layoutVisibilityContext.data,
      results.length,
      selectedImportRuns.length,
      sources.length,
      stateName,
      turnoutRows.length,
      voteMethodCount,
    ],
  );
  const loadFiles = async () => (await import("./workspace/exports")).workspaceExportFiles({
    dataRevision, electionYear,
    selectedStateCode, stateName, results, indicators, indicatorsEvaluated, reviewRows, turnoutRows, historicalRows, sources,
    coverage, voteMethodRows, equipmentRows, dataNoteSections, equipmentDiagnostics, selectedCompleteness,
    selectedImportRuns, latestRun, flaggedAreaCount, flaggedCountyCount, indicatorTypes,
    dataIssueUrl, recordsResponseUrl, reviewIssueUrl, sourceRecordsResponseUrl,
    evidenceReadiness, evidenceReadinessScorePct,
  });
  const exportSlug = `${selectedStateCode.toLowerCase()}-${electionYear}-president`;
  const csvDownload = (file: keyof Awaited<ReturnType<typeof loadFiles>>["csv"]) => async () =>
    downloadTextFile(`${exportSlug}-${file}`, (await loadFiles()).csv[file](), "text/csv;charset=utf-8");
  const exportResults = csvDownload("results.csv");
  const exportIndicators = csvDownload("review-indicators.csv");
  const exportReviewRows = csvDownload("review-rows.csv");
  const exportTurnoutRows = csvDownload("turnout.csv");
  const exportHistoricalRows = csvDownload("historical-rows.csv");
  const exportSources = csvDownload("sources.csv");
  const exportCoverage = csvDownload("coverage.csv");
  const exportVoteMethods = csvDownload("vote-methods.csv");
  const exportEquipmentRows = csvDownload("equipment-context.csv");
  const exportSourceManifest = async () =>
    downloadTextFile(`${exportSlug}-source-manifest.json`, JSON.stringify((await loadFiles()).sourceManifest(), null, 2), "application/json;charset=utf-8");

  const exportImportSummary = async () =>
    downloadTextFile(`${exportSlug}-import-summary.json`, JSON.stringify((await loadFiles()).importSummary(), null, 2), "application/json;charset=utf-8");

  const exportReviewPackage = async () => {
    const zip = await (await loadFiles()).reviewPackage();
    const blob = await zip.generateAsync({ type: "blob" });
    downloadBlob(`${exportSlug}-review-package.zip`, [blob], "application/zip");
  };

  const capturedProduction = new Map<string, ReactNode[]>();
  const captureProduction = (component: string, content: ReactNode) => {
    const captured = capturedProduction.get(component);
    if (captured) {
      captured.push(content);
    } else {
      capturedProduction.set(component, [content]);
    }
    return content;
  };
  const renderCapturedProduction = (node: WorkspaceProductionNodeV3) => {
    const content = capturedProduction.get(node.component);
    return content?.length
      ? <>{content.map((item, index) => <Fragment key={`${node.id}-${index}`}>{item}</Fragment>)}</>
      : null;
  };

  return (
    <section
      aria-label={`${stateName} workspace`}
      className="workspace-tabs"
      data-layout-content-width={layoutDesignSettings.contentWidth}
      data-layout-heading-style={layoutV3Settings?.headingStyle}
      data-layout-motion={layoutV3Settings?.motion}
      data-layout-radius={layoutDesignSettings.radius}
      data-layout-shadow={layoutDesignSettings.shadow}
      data-layout-spacing={layoutDesignSettings.spacingScale}
      data-layout-theme={layoutDesignSettings.theme}
      data-layout-type-scale={layoutDesignSettings.typeScale}
      data-tour="workspace"
      style={{
        "--accent": layoutManifestV3 ? layoutDesignSettings.accentColor : undefined,
        "--background": layoutV3Settings?.backgroundColor,
        "--foreground": layoutV3Settings?.textColor,
        "--muted": layoutV3Settings?.mutedTextColor,
        "--panel": layoutV3Settings?.surfaceColor,
        "--workspace-accent": layoutDesignSettings.accentColor ?? "#35c7a3",
        "--workspace-accent-foreground": workspaceAccentForeground(layoutDesignSettings.accentColor),
      } as CSSProperties}
    >
      <WorkspaceContextBar
        races={countyVoteRaces}
        activeTab={activeTab}
        countyLabel={countyLabel}
        electionYear={electionYear}
        equipmentAvailable={layoutVisibilityContext.data.equipment}
        geographies={contextGeographies}
        initialFips={initialFips}
        initialMapMode={initialMapMode}
        securityAvailable={securityIncidents.length > 0 || hasSecurityRecords}
        selectedStateCode={selectedStateCode}
        selectedStateName={stateName}
        states={states}
        voteMethodAvailable={voteMethodCount > 0}
      />
      {activeTab === "map" && electionYear !== 2024 && (
        <div className="workspace-context-notices">
          <p className="historical-map-note">
            Historical mode shows canonical county presidential rows. {indicatorsEvaluated
              ? "Same-year advisory indicators are overlaid from loaded President-versus-comparison-contest rows."
              : "Advisory indicators are not evaluated for this state-year because same-grain comparison rows are not loaded."}{" "}
            Vote methods, equipment, and administration records remain 2024 context and are not overlaid.
          </p>
          {historicalBroadSignalWarning && (
            <p className="historical-map-note historical-map-warning" role="status">
              <strong>Broad-signal caution.</strong>{" "}
              {historicalBroadSignalWarning}
            </p>
          )}
        </div>
      )}
      <div
        className="tab-bar"
        data-layout-tab-style={layoutDesignSettings.tabStyle}
        data-tour="tab-bar"
      >
        {loadError && <span role="alert">Tour unavailable. Use Page tour to try again.</span>}
        {GuidedTour && <GuidedTour
          activeTab={activeTab}
          launcher={false}
          onSelectTab={selectTab}
          onStepChange={syncReviewTourStep}
          steps={workspaceTourSteps}
          tourId="workspace"
        />}
        <nav aria-label="Workspace sections" className="workspace-tab-list">
          <div className="workspace-primary-tabs" role="tablist">
            {workspaceNavigation.primary.map((tab) => renderWorkspaceTabButton(tab))}
          </div>
          {workspaceNavigation.groups.length > 0 && (
            <details className={`workspace-more-menu ${activeSecondaryTab ? "is-active" : ""}`}>
              <summary
                aria-label={
                  activeSecondaryTab
                    ? `More workspace sections. Current section: ${activeSecondaryTab.label}`
                    : "More workspace sections"
                }
              >
                <MoreHorizontal aria-hidden size={16} />
                <span>{activeSecondaryTab ? `More: ${activeSecondaryTab.label}` : "More"}</span>
                <ChevronDown aria-hidden className="workspace-more-chevron" size={14} />
              </summary>
              <div className="workspace-more-panel">
                {workspaceNavigation.groups.map((group) => (
                  <div className="workspace-more-group" key={group.label}>
                    <span className="workspace-more-group-label">{group.label}</span>
                    {group.tabs.map((tab) => renderWorkspaceTabButton(tab, "menu"))}
                  </div>
                ))}
              </div>
            </details>
          )}
        </nav>
        <label className="workspace-tab-select">
          <span>Workspace section</span>
          <select
            aria-label="Workspace section"
            onChange={(event) => selectTab(event.target.value as TabKey)}
            value={activeTab}
          >
            {workspaceNavigation.all.map((tab) => (
              <option key={tab.key} value={tab.key}>
                {tab.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <WorkspaceGuidedLinks
        activeTab={activeTab}
        fips={initialFips}
        mode={initialMapMode}
        state={selectedStateCode}
        visibleTabs={workspaceNavigation.all.map((tab) => tab.key)}
        year={electionYear}
      />
      <div
        className={`workspace-body ${isDataNotesCollapsed ? "notes-collapsed" : ""}`}
        data-layout-density={activeLayoutDensity}
        data-layout-notes-position={activeNotesPosition}
      >
        <main
          aria-labelledby={`workspace-tab-${activeTab}`}
          className="workspace-main"
          role="tabpanel"
        >
          {(() => {
            const legacyContent = (
              <>
          {activeTab === "map" && (
        <div className="tab-panel-content">
          <div className="content-grid">
            {captureProduction("results-map", (<div {...layoutSectionProps(layoutManifest, "map", "results-map")}>
            <ResultsExplorer
              dataRevision={dataRevision}
              countyVoteRaces={countyVoteRaces}
              countyLabel={countyLabel}
              electionYear={electionYear}
              equipmentRows={equipmentRows}
              securityIncidents={securityIncidents}
              indicators={indicators}
              indicatorsEvaluated={indicatorsEvaluated}
              initialFips={initialFips}
              initialMapMode={initialMapMode}
              results={results}
              reviewRows={reviewRows}
              selectedState={selectedStateCode}
              sources={sources}
              voteMethodLayers={voteMethodLayers}
            />
            </div>))}
            <div
              className="detail-stack"
              style={{
                order: Math.min(
                  workspaceSectionState(layoutManifest, "map", "source-provenance").order,
                  workspaceSectionState(layoutManifest, "map", "coverage-context").order,
                  workspaceSectionState(layoutManifest, "map", "state-snapshot").order,
                ),
              }}
            >
              {captureProduction("source-provenance", (<section className="panel" aria-label="Provenance" {...layoutSectionProps(layoutManifest, "map", "source-provenance")}>
                <div className="panel-header">
                  <div>
                    <h2>Source Provenance</h2>
                    <span>Authority, parser, and confidence</span>
                  </div>
                  <div className="header-actions">
                    <Eli5>
                      This is the ingredient label for the data. It says where the numbers came from, what parser read
                      them, and how confident the import record is.
                    </Eli5>
                    <QualityBadge
                      detail={sourcesWithoutUrls.length ? "Some source URLs are missing." : "Source records expose auditable URLs."}
                      status={sources.length && !sourcesWithoutUrls.length ? "ready" : sources.length ? "partial" : "missing"}
                    />
                    <FileCheck2 aria-hidden size={18} />
                  </div>
                </div>
                {mapProvenanceConfig?.provenanceVariant === "accordion" ? (
                  <SourceProvenanceDetails initiallyOpen={mapProvenanceConfig.provenanceInitialState !== "collapsed"} sources={sources} />
                ) : (
                  <SourceProvenanceList sources={sources} />
                )}
              </section>))}

              {captureProduction("coverage-context", (<section className="panel" aria-label="Coverage flags" {...layoutSectionProps(layoutManifest, "map", "coverage-context")}>
                <div className="panel-header">
                  <div>
                    <h2>Coverage</h2>
                    <span>Loaded platform capabilities</span>
                  </div>
                  <div className="header-actions">
                    <Eli5>
                      This is like a checklist for the selected state. Available means the app has that kind of data;
                      pending means the importer has not received enough rows for that feature.
                    </Eli5>
                    <QualityBadge
                      detail={pendingCapabilities.length ? `${pendingCapabilities.length} capabilities are pending.` : "All tracked capabilities are marked available."}
                      status={!coverage?.validation.passed || pendingCapabilities.length ? "partial" : "ready"}
                    />
                    <ShieldCheck aria-hidden size={18} />
                  </div>
                </div>
                <ul className="flag-list">
                  {coverage &&
                    capabilityEntries.map(([key, value]) => (
                      <li key={key}>
                        <strong>{formatCapability(key)}</strong>
                        <span className={value ? "available" : "pending"}>{statusLabel(Boolean(value))}</span>
                      </li>
                    ))}
                </ul>
              </section>))}

              {captureProduction("state-snapshot", (<section className="panel" aria-label="Statewide vote breakdown" {...layoutSectionProps(layoutManifest, "map", "state-snapshot")}>
                <div className="panel-header">
                  <div>
                    <h2>State Snapshot</h2>
                    <span>Candidate totals and vote share</span>
                  </div>
                  <div className="header-actions">
                    <Eli5>
                      This is the quick scoreboard. The bars show how the selected state's imported votes split across
                      candidates, like counting colored blocks in one big box.
                    </Eli5>
                    <QualityBadge
                      detail={coverageLabels[coverage?.validation.status ?? "unavailable"]}
                      status={coverage?.validation.passed ? "ready" : results.length ? "partial" : "missing"}
                    />
                    <Database aria-hidden size={18} />
                  </div>
                </div>
                <div className="candidate-bars">
                  {!candidateTotals.length && <p>Candidate totals unavailable.</p>}
                  {candidateTotals.map(([candidate, votes]) => (
                    <div className="candidate-bar-row" key={candidate}>
                      <div>
                        <strong>{candidate}</strong>
                        <span>
                          {votes.toLocaleString()} - {pct(votes, totalVotes)}
                        </span>
                      </div>
                      <i
                        className={
                          candidate === candidateNames.dem
                            ? "candidate-bar-harris"
                            : candidate === candidateNames.rep
                              ? "candidate-bar-trump"
                              : "candidate-bar-other"
                        }
                        style={{ width: `${Math.max(4, totalVotes ? (votes / totalVotes) * 100 : 0)}%` }}
                      />
                    </div>
                  ))}
                </div>
              </section>))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "review" && captureProduction("review-center", (
        <div className="tab-panel-content">
          <section className="panel review-center-panel" data-tour="review-panel">
            <div className="panel-header review-center-header">
              <div>
                <h2>Review Center</h2>
                <span>{indicatorsEvaluated
                  ? `${countyIndicators.length} county indicators and ${indicators.length} total advisory indicators for ${stateName}`
                  : `Advisory indicators not evaluated for ${stateName}.`}</span>
              </div>
              <div className="header-actions">
                <Eli5>
                  This section is like a smoke alarm, not a verdict. It shows patterns that deserve a closer look, such
                  as unusual vote-share or drop-off patterns, and then lists the places connected to those patterns.
                </Eli5>
                <QualityBadge
                  detail={reviewRows.length ? "Local review rows are loaded for screening." : "No local review rows are loaded."}
                  status={reviewRows.length ? (reviewGraphCoverageIsPartial ? "partial" : "ready") : "missing"}
                />
                <a className="secondary-link" data-tour="report-review-issue" href={reviewIssueUrl} rel="noreferrer" target="_blank">
                  Report Data Issue
                </a>
                <BarChart3 aria-hidden size={18} />
              </div>
            </div>
            <WisconsinAuditReportNote state={selectedStateCode} electionYear={electionYear} />
            <label className="review-view-select">
              <span>Review view</span>
              <select
                aria-label="Review Center view"
                onChange={(event) => setReviewView(event.target.value as ReviewView)}
                value={reviewView}
              >
                {layoutReviewViewOptions.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <div
              aria-label="Review Center views"
              className="review-subnav"
              data-layout-navigation={reviewViewConfigurationV2(layoutManifest).navigationStyle}
              data-tour="review-subnav"
              role="tablist"
            >
              {layoutReviewViewOptions.map((option) => (
                <button
                  aria-selected={reviewView === option.key}
                  className="review-subnav-button"
                  key={option.key}
                  onClick={() => setReviewView(option.key)}
                  role="tab"
                  type="button"
                >
                  <span>{option.label}</span>
                  <small>{option.summary}</small>
                </button>
              ))}
            </div>
            {reviewView === "overview" && (
              <section className="review-view-panel review-overview" data-tour="review-overview" aria-label="Review overview">
            <div className="review-summary-grid">
              <article>
                <span>Flagged counties</span>
                <strong>{advisoryCount(flaggedCountyCount)}</strong>
              </article>
              <article>
                <span>Flagged areas</span>
                <strong>{advisoryCount(flaggedAreaCount)}</strong>
              </article>
              <article>
                <span>Indicators</span>
                <strong>{advisoryCount(indicators.length)}</strong>
              </article>
              <article>
                <span>Highest severity</span>
                <strong>{indicatorsEvaluated ? highestSeverity?.toFixed(2) ?? "Unavailable" : "Not evaluated"}</strong>
              </article>
            </div>
                <div className="review-overview-grid">
                  <article className="review-overview-card review-readiness-card">
                    <div>
                      <span className="section-label">Review readiness</span>
                      <strong>{evidenceReadiness.label}</strong>
                      <p>Start here before interpreting advisory flags. The score measures source-backed review support, not risk or proof.</p>
                    </div>
                    <div className="readiness-score compact" data-tour="overview-readiness-score">
                      <span>Readiness</span>
                      <strong>{evidenceReadinessScorePct}%</strong>
                      <small>{evidenceReadiness.blockerCount.toLocaleString()} blocker{evidenceReadiness.blockerCount === 1 ? "" : "s"}</small>
                    </div>
                    <button className="secondary-button" onClick={() => setReviewView("tools")} type="button">
                      <ShieldCheck aria-hidden size={15} />
                      Open Evidence Tools
                    </button>
                  </article>
                  <article className="review-overview-card">
                    <div>
                      <span className="section-label">Top advisory flags</span>
                      <strong>{topIndicators.length ? "Review these first" : indicatorsEvaluated ? "No current advisory flags" : "Not evaluated"}</strong>
                    </div>
                    {topIndicators.length ? (
                      <div className="review-overview-list">
                        {topIndicators.slice(0, 3).map((indicator) => (
                          <button className="review-overview-row" key={indicator.id} onClick={() => setReviewView("indicators")} type="button">
                            <span className="indicator-pill">! {indicator.label}</span>
                            <strong>{indicator.jurisdictionName}</strong>
                            <small>{indicatorScopeLabel(indicator)} - {severityBucket(indicator.severity)}</small>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p>{indicatorsEvaluated ? "No advisory indicators crossed the current thresholds." : "Advisory indicators were not evaluated."} Check Evidence Tools for coverage gaps.</p>
                    )}
                  </article>
                  <article className="review-overview-card">
                    <div>
                      <span className="section-label">Highest-impact gaps</span>
                      <strong>{evidenceGapPriorities.length ? "Collect or verify next" : "No major readiness gaps"}</strong>
                    </div>
                    {evidenceGapPriorities.length ? (
                      <ol className="review-overview-gap-list">
                        {evidenceGapPriorities.slice(0, 4).map((gap) => (
                          <li key={gap.label}>
                            <span>{gap.label}</span>
                            <p>{gap.why}</p>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p>Current loaded evidence covers the readiness dimensions tracked by this tool. Continue source-row review before making claims.</p>
                    )}
                  </article>
                  <article className="review-overview-card">
                    <div>
                      <span className="section-label">Next best actions</span>
                      <strong>Choose a focused workspace</strong>
                    </div>
                    <div className="review-action-stack">
                      <button onClick={() => setReviewView("tools")} type="button">Evidence Tools<span>Explain readiness, source gaps, and top flags.</span></button>
                      <button onClick={() => setReviewView("indicators")} type="button">Indicators<span>Search, filter, and inspect advisory rows.</span></button>
                      <button onClick={() => setReviewView("screening")} type="button">Screening<span>Review charts, caveats, and ticket-splitting proxy.</span></button>
                      <button onClick={() => setReviewView("methodology")} type="button">Methodology<span>Check formulas, thresholds, and common explanations.</span></button>
                    </div>
                  </article>
                  <article className="review-overview-card review-flag-mix-card" data-tour="review-flag-mix">
                    <div>
                      <span className="section-label">Flag mix</span>
                      <strong>Counts by advisory indicator type</strong>
                    </div>
                    <ChartQualityNotice diagnostic={flagMixDiagnostic} />
                    <div className={`screening-chart-shell ${flagMixDiagnostic.status !== "ready" && !flagMixAcknowledged ? "is-gated" : ""}`}>
                      <div className="chart-gate-frame">
                        <div className="mini-bars compact-mini-bars">
                          {groupedIndicatorCounts.length ? (
                            groupedIndicatorCounts.map(([label, count]) => (
                              <div className="mini-bar-row" key={label}>
                                <span>{label}</span>
                                <strong>{count}</strong>
                                <i style={{ width: `${Math.max(8, (count / indicators.length) * 100)}%` }} />
                              </div>
                            ))
                          ) : (
                            <div className="empty-state compact">
                              <strong>{reviewRows.length ? "No advisory flags generated" : "Waiting on review data"}</strong>
                              <span>
                                {reviewRows.length
                                  ? reviewLimitation ?? "No loaded review rows crossed the current advisory thresholds."
                                  : "Expected path: reviewCharts.metadata.rows in the state bundle."}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                      <ChartGate
                        acknowledged={flagMixAcknowledged}
                        diagnostic={flagMixDiagnostic}
                        onAcknowledge={() => acknowledgeChart(flagMixDiagnostic.acknowledgementKey)}
                      />
                    </div>
                  </article>
                </div>
              </section>
            )}
            {reviewView === "tools" && (
              <section className="review-view-panel" data-tour="review-tools-view" aria-label="Evidence tools">
            <section className="evidence-toolkit" aria-label="Evidence review toolkit" data-tour="evidence-toolkit">
              <div className="evidence-toolkit-head">
                <div>
                  <span className="section-label">Evidence Review Toolkit</span>
                  <strong>{evidenceReadiness.label}</strong>
                  <p>
                    These tools rank whether the selected state can support responsible advisory review. They identify
                    source gaps and follow-up priorities; they do not allege wrongdoing or assign intent.
                  </p>
                </div>
                <div className="readiness-score" data-tour="evidence-readiness-score">
                  <span>Readiness</span>
                  <strong>{evidenceReadinessScorePct}%</strong>
                  <small>{evidenceReadiness.blockerCount.toLocaleString()} blocker{evidenceReadiness.blockerCount === 1 ? "" : "s"}</small>
                </div>
              </div>
              <div className="evidence-dimension-grid">
                {evidenceReadiness.dimensions.map((dimension) => (
                  <article className={`evidence-dimension ${dimension.status}`} key={dimension.label}>
                    <div>
                      <span>{dimension.label}</span>
                      <QualityBadge detail={dimension.detail} status={dimension.status} />
                    </div>
                    <strong>{Math.round(dimension.score * 100)}%</strong>
                    <p>{dimension.why}</p>
                  </article>
                ))}
              </div>
              <div className="evidence-tool-split">
                <section className="evidence-gap-panel" data-tour="evidence-gap-priorities" aria-label="Highest impact remaining evidence gaps">
                  <div>
                    <span className="section-label">Highest-impact remaining gaps</span>
                    <strong>{evidenceGapPriorities.length ? "Collect or verify these next" : "No major readiness gaps detected"}</strong>
                  </div>
                  {evidenceGapPriorities.length ? (
                    <ol>
                      {evidenceGapPriorities.map((gap) => (
                        <li key={gap.label}>
                          <span>{gap.label}</span>
                          <p>{gap.why}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p>Current loaded evidence covers the readiness dimensions tracked by this tool. Continue source-row review before making claims.</p>
                  )}
                </section>
                <section className="flag-explain-panel" data-tour="flag-explainability-panel" aria-label="Flag explainability panel">
                  <div>
                    <span className="section-label">Flag Explainability Panel</span>
                    <strong>{flagExplanations.length ? "Why the top flags exist" : indicatorsEvaluated ? "No advisory flags to explain" : "Not evaluated"}</strong>
                  </div>
                  {flagExplanations.length ? (
                    <div className="flag-explain-list">
                      {flagExplanations.map((explanation) => (
                        <article key={`${explanation.jurisdiction}-${explanation.label}`}>
                          <div>
                            <span className="indicator-pill">! {explanation.label}</span>
                            <strong>{explanation.jurisdiction}</strong>
                            <small>{explanation.scope} - {explanation.priority}</small>
                          </div>
                          <p>{explanation.summary}</p>
                          <dl>
                            <div>
                              <dt>Why it appeared</dt>
                              <dd>{explanation.whyItAppeared}</dd>
                            </div>
                            <div>
                              <dt>Formula / threshold</dt>
                              <dd>{explanation.formulaThreshold}</dd>
                            </div>
                            <div>
                              <dt>Normal explanations to check</dt>
                              <dd>{explanation.normalExplanations}</dd>
                            </div>
                            <div>
                              <dt>Source context</dt>
                              <dd>{explanation.sourceContext}</dd>
                            </div>
                            <div>
                              <dt>Denominator context</dt>
                              <dd>{explanation.denominatorContext}</dd>
                            </div>
                            <div>
                              <dt>Audit context</dt>
                              <dd>{explanation.auditContext}</dd>
                            </div>
                            <div>
                              <dt>Missing evidence</dt>
                              <dd>{explanation.missingEvidence.slice(0, 3).join(" - ")}</dd>
                            </div>
                            <div>
                              <dt>Next review action</dt>
                              <dd>{explanation.nextReviewAction}</dd>
                            </div>
                          </dl>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p>{indicatorsEvaluated ? "No advisory indicators crossed the current thresholds." : "Advisory indicators were not evaluated."} If review rows are missing, use the readiness gaps above to prioritize collection.</p>
                  )}
                </section>
              </div>
            </section>
              </section>
            )}
            {reviewView === "screening" && (
              <ReviewScreening
                reviewRows={reviewRows}
                selectedReviewRows={selectedReviewRows}
                importRuns={importRuns}
                resultCount={results.length}
                selectedStateCode={selectedStateCode}
                stateName={stateName}
                selectedReviewJurisdictionName={selectedReviewJurisdictionName}
                reviewJurisdictionOptions={reviewJurisdictionOptions}
                reviewGraphCoverageIsPartial={reviewGraphCoverageIsPartial}
                screeningJurisdiction={screeningJurisdiction}
                setScreeningJurisdiction={setScreeningJurisdiction}
                enabledScreeningGraphs={enabledScreeningGraphs}
                setEnabledScreeningGraphs={setEnabledScreeningGraphs}
                acknowledgedChartKeys={acknowledgedChartKeys}
                acknowledgeChart={acknowledgeChart}
              />
            )}
            {reviewView === "indicators" && (
              <section className="review-view-panel" data-tour="review-indicators-view" aria-label="Advisory indicators">
            <div className="review-tools">
              <label className="table-search" htmlFor="review-search">
                <Search aria-hidden size={16} />
                <input
                  autoComplete="off"
                  id="review-search"
                  onChange={(event) => setReviewQuery(event.target.value)}
                  placeholder="Filter review indicators"
                  type="search"
                  value={reviewQuery}
                />
              </label>
              <label className="sort-select-label" htmlFor="review-type">
                <ListChecks aria-hidden size={16} />
                <select
                  className="sort-select"
                  id="review-type"
                  onChange={(event) => setReviewType(event.target.value)}
                  value={reviewType}
                >
                  <option value="all">All flag types</option>
                  {indicatorTypes.map((type) => (
                    <option key={type} value={type}>
                      {indicatorLabel(type)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {indicators.length ? (
              <div className="review-layout" data-tour="review-layout">
                <div className="priority-list">
                  {topIndicators.map((indicator) => (
                    <article className="priority-card" key={indicator.id}>
                      <div>
                        <span className="indicator-pill">! {indicator.label}</span>
                        <strong>{indicator.jurisdictionName}</strong>
                        <small>{indicatorScopeLabel(indicator)}</small>
                      </div>
                      <p>{indicator.summary}</p>
                      <span className="review-explainer">{indicatorExplanation(indicator.type)}</span>
                      <small>{indicator.detail}</small>
                      <small>{auditContextSummary(indicator)}</small>
                      <small>{denominatorContextSummary(indicator)}</small>
                    </article>
                  ))}
                </div>
                <div className="table-wrap">
                  <div className="table-helper-row">
                    <Eli5>
                      This table is the list behind the warning lights. Each row names a place, the type of pattern, and
                      how strongly the imported screening data says someone should review it.
                    </Eli5>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th>Jurisdiction</th>
                        <th>Scope</th>
                        <th>Flag</th>
                        <th>Severity</th>
                        <th>Priority</th>
                        <th>Audit context</th>
                        <th>Summary</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredIndicators.map((indicator) => (
                        <tr key={indicator.id}>
                          <td>{indicator.jurisdictionName}</td>
                          <td>{indicatorScopeLabel(indicator)}</td>
                          <td>
                            <span className="indicator-pill">! {indicator.label}</span>
                          </td>
                          <td className="mono">{indicator.severity.toFixed(3)}</td>
                          <td>{severityBucket(indicator.severity)}</td>
                          <td>{auditContextSummary(indicator)}</td>
                          <td>{indicator.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="empty-state">
                <strong>{reviewRows.length ? "No advisory flags generated" : "No advisory review rows loaded yet"}</strong>
                <span>
                  {reviewRows.length
                    ? reviewLimitation ?? "Review rows are loaded, but none crossed the current advisory thresholds."
                    : "When the legacy repo exposes review chart rows for this state, the importer will populate this tab."}
                </span>
              </div>
            )}
              </section>
            )}
            {reviewView === "methodology" && (
              <section className="review-view-panel" data-tour="review-methodology-view" aria-label="Flag methodology">
            <section className="flag-methodology-guide" aria-label="Flag calculation guide" data-tour="flag-guide">
              <div className="flag-guide-header">
                <div>
                  <strong>Flag Calculation Guide</strong>
                  <span>Current advisory flag types, calculation triggers, and common checks before interpreting them.</span>
                </div>
                <nav aria-label="Flag table of contents" className="flag-guide-toc">
                  {flagMethodologyGuides.map((guide) => (
                    <a href={`#flag-guide-${guide.id}`} key={guide.id}>
                      {guide.label}
                    </a>
                  ))}
                </nav>
              </div>
              <div className="flag-guide-list">
                {flagMethodologyGuides.map((guide) => (
                  <article id={`flag-guide-${guide.id}`} key={guide.id}>
                    <div>
                      <span className="indicator-pill">! {guide.label}</span>
                    </div>
                    <dl>
                      <div>
                        <dt>Calculated from</dt>
                        <dd>{guide.calculatedFrom}</dd>
                      </div>
                      <div>
                        <dt>Threshold</dt>
                        <dd>{guide.threshold}</dd>
                      </div>
                      <div>
                        <dt>Alternative explanations</dt>
                        <dd>{guide.alternativeExplanations}</dd>
                      </div>
                      <div>
                        <dt>Validation checks</dt>
                        <dd>{guide.validation}</dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            </section>
              </section>
            )}
          </section>
        </div>
      ))}
      {activeTab === "history" && (
        <div className="tab-panel-content">
          <section className="panel layout-section-container">
            {captureProduction("historical-summary", (<div className="panel-header">
              <div>
                <h2>Historical Baselines</h2>
                <a href={`/compare?state=${encodeURIComponent(selectedStateCode)}&mapMode=swing`}>Open swing map in Compare</a>
                <span>
                  {historicalRows.length
                    ? `${historicalRows.length.toLocaleString()} rows across ${historySelection.historicalYears.length} election years`
                  : reviewRows.length || turnoutRows.length
                    ? "Selected-election rows available for distributions"
                    : "Waiting on historical, review, or turnout rows"}
                </span>
              </div>
              <div className="header-actions">
                <Eli5>
                  This section is like looking at old report cards before reading the new one. It shows whether the same
                  places changed over past presidential elections, when those old rows are available.
                </Eli5>
                <QualityBadge
                  detail={
                    historicalRows.length
                      ? "Historical context rows are loaded. Fingerprint charts remain proxy views until turnout denominators are used."
                      : "Historical baseline rows are not loaded."
                  }
                  status={historicalRows.length ? "proxy" : "missing"}
                />
                <History aria-hidden size={18} />
              </div>
            </div>))}
            {historicalRows.length ? (
              <>
                {captureProduction("historical-summary", (<div className="layout-section-stack" {...layoutSectionProps(layoutManifest, "history", "historical-summary")}>
                  <HistorySummary selection={historySelection} />
                </div>))}
                {captureProduction("historical-charts", (<div className="layout-section-stack" {...layoutSectionProps(layoutManifest, "history", "historical-charts")}>
                  <HistoryCharts
                    selection={historySelection}
                    countyLabel={countyLabel}
                    selectedStateCode={selectedStateCode}
                    stateName={stateName}
                  />
                </div>))}
              </>
            ) : (
              <>
              {captureProduction("historical-summary", (<div className="empty-panel" {...layoutSectionProps(layoutManifest, "history", "historical-summary")}>
                <strong>No historical baseline rows loaded for {stateName}</strong>
                <span>
                  The importer looks for historicalBaseline.series rows in the legacy state bundle. Current repo data
                  only exposes populated historical series for a subset of states.
                </span>
              </div>))}
              </>
            )}
            {(reviewRows.length > 0 || turnoutRows.length > 0) && historySelection.enabledHistoricalGraphs.includes("klimek") &&
              captureProduction("historical-charts", (
                <div className="layout-section-stack" {...layoutSectionProps(layoutManifest, "history", "historical-charts")}>
                  <div className="history-chart-grid shpilkin-only-grid" data-tour="history-charts">
                    <KlimekFingerprint
                      countyLabel={countyLabel}
                      electionYear={electionYear}
                      reviewRows={reviewRows}
                      stateCode={selectedStateCode}
                      stateName={stateName}
                      turnoutRows={turnoutRows}
                    />
                  </div>
                </div>
              ))}
            {(reviewRows.length > 0 || turnoutRows.length > 0) && historySelection.enabledHistoricalGraphs.includes("shpilkin") &&
              captureProduction("historical-charts", (
                <div className="layout-section-stack" {...layoutSectionProps(layoutManifest, "history", "historical-charts")}>
                  <div className="history-chart-grid shpilkin-only-grid" data-tour="history-charts">
                    <ShpilkinHistogram
                      countyLabel={countyLabel}
                      electionYear={electionYear}
                      reviewRows={reviewRows}
                      stateCode={selectedStateCode}
                      stateName={stateName}
                      turnoutRows={turnoutRows}
                    />
                  </div>
                </div>
              ))}
          </section>
        </div>
      )}

      {activeTab === "electronic" && (
        <div className="tab-panel-content">
          <section className="panel electronic-integrity-panel layout-section-container" data-tour="electronic-integrity">
            {requestGuideOpen && captureProduction("integrity-context", (
              <div
                aria-labelledby="request-guide-title"
                aria-modal="true"
                className="request-guide-backdrop"
                role="dialog"
              >
                <div className="request-guide-modal">
                  <div className="request-guide-head">
                    <div>
                      <span className="section-label">Records request guide</span>
                      <h3 id="request-guide-title">What this request does</h3>
                    </div>
                    <button
                      aria-label="Close records request guide"
                      className="icon-button"
                      onClick={() => setRequestGuideOpen(false)}
                      type="button"
                    >
                      <X aria-hidden size={18} />
                    </button>
                  </div>
                  <div className="request-guide-body">
                    <article>
                      <strong>What the request is</strong>
                      <p>
                        It is a public-records request for election-system evidence such as CVRs, ballot images,
                        tabulator logs, audit exports, logic-and-accuracy records, custody records, and reconciliation
                        files. It asks whether the evidence exists and how to obtain it; it is not an allegation.
                      </p>
                    </article>
                    <article>
                      <strong>What to expect</strong>
                      <p>
                        Some offices answer by email, some use a records portal, and some redirect the request to a
                        county, municipality, or vendor custodian. Fees, clarifying questions, delays, partial releases,
                        or denials are normal outcomes that should be tracked.
                      </p>
                    </article>
                    <article>
                      <strong>Two separate lanes</strong>
                      <p>
                        Electronic-integrity requests ask for machine-output, audit, log, custody, and related evidence.
                        Source-records requests ask for missing official results, comparison contests, turnout,
                        geometry, historical baselines, and source caveats. The app prepares both drafts; you send them
                        yourself and submit replies separately.
                      </p>
                    </article>
                    <article>
                      <strong>How it works here</strong>
                      <p>
                        The app prepares a draft from the missing evidence list for {stateName}. Review the draft,
                        verify the custodian, then use copy, email, or the lookup link to send it outside the app. The
                        site does not automatically submit requests.
                      </p>
                    </article>
                  </div>
                  <div className="request-guide-actions">
                    <button className="secondary-button" onClick={() => setRequestGuideOpen(false)} type="button">
                      Got it
                    </button>
                    {electronicStateDraft && (
                      <a className="secondary-button request-guide-primary" href={electronicStateDraft.mailtoHref}>
                        <Mail aria-hidden size={15} />
                        Open mail app
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {captureProduction("integrity-context", (<div className="layout-section-stack" {...layoutSectionProps(layoutManifest, "electronic", "integrity-context")}>
            <div className="panel-header">
              <div>
                <h2>Electronic Integrity</h2>
                <span>{electronicIntegrityStatus?.summary ?? "Evidence chain not registered for this state yet"}</span>
              </div>
              <div className="header-actions">
                <Eli5>
                  This is the checklist for checking machine-output risk responsibly. It tracks whether official results,
                  local rows, CVRs, ballot images, logs, tests, audits, and custody records are available. Missing evidence
                  means more records are needed; it does not prove electronic tampering.
                </Eli5>
                <QualityBadge
                  detail={electronicIntegrityStatus?.riskPosture ?? "No electronic-integrity package is registered."}
                  status={electronicQualityStatus(electronicIntegrityStatus?.overallStatus)}
                />
                <button className="secondary-button" data-tour="request-guide-button" onClick={() => setRequestGuideOpen(true)} type="button">
                  <BookOpen aria-hidden size={15} />
                  Request guide
                </button>
                <Server aria-hidden size={18} />
              </div>
            </div>
            {electronicRequestQueueCount > 0 && (
              <div className="request-attention-banner" data-tour="request-attention-banner" role="status">
                <span className="request-attention-mark">
                  <span aria-hidden className="request-attention-ring outer" />
                  <span aria-hidden className="request-attention-ring inner" />
                  <Megaphone aria-hidden size={28} />
                </span>
                <div>
                  <strong>
                    {electronicRequestQueueCount.toLocaleString()} {electronicRequestQueueCount === 1 ? "request" : "requests"} need review for {stateName}
                  </strong>
                  <span>
                    These drafts ask for missing electronic evidence needed to reconcile machine output against official
                    totals and audit/paper records. Review the guide before sending.
                  </span>
                </div>
                <div className="request-banner-actions">
                  <button className="secondary-button request-guide-primary" onClick={() => setRequestGuideOpen(true)} type="button">
                    <BellRing aria-hidden size={15} />
                    Read guide
                  </button>
                  {electronicStateDraft && (
                    <a className="secondary-button" href={electronicStateDraft.mailtoHref}>
                      <Send aria-hidden size={15} />
                      Open draft
                    </a>
                  )}
                </div>
              </div>
            )}
            <div className="export-summary-grid">
              <article>
                <span>Evidence rows</span>
                <strong>{electronicArtifacts.length.toLocaleString()}</strong>
              </article>
              <article>
                <span>Loaded artifacts</span>
                <strong>{electronicLoadedArtifacts.toLocaleString()}</strong>
              </article>
              <article>
                <span>Requests needed</span>
                <strong>{electronicRequestRequired.toLocaleString()}</strong>
              </article>
              <article>
                <span>CVR status</span>
                <strong>{evidenceStatusLabel(electronicCvrArtifact?.status)}</strong>
              </article>
            </div>
            <div className="planner-note">
              <strong>Use this carefully</strong>
              <span>
                These records help reconcile machine output against official totals and paper/audit evidence. They are
                triage inputs, not a finding of tampering, and ballot-mode or turnout context should not become a flag
                input unless row-level data supports it.
              </span>
            </div>
            </div>))}
            {captureProduction("source-records-request", (
              <div className="source-records-request-section" data-tour="source-records-request-draft" {...layoutSectionProps(layoutManifest, "electronic", "source-records-request")}>
                <div className="planner-note source-records-separation">
                  <strong>Separate source-records requests</strong>
                  <span>
                    This is not the electronic-integrity evidence queue. The app prepares request text and packet context
                    here; your manual step is to verify the custodian, send the email or portal request yourself, then
                    submit any reply through GitHub.
                  </span>
                </div>
                <div className="export-summary-grid">
                  <article>
                    <span>Prepared drafts</span>
                    <strong>{sourceRecordsDraftFiles.length.toLocaleString()}</strong>
                  </article>
                  <article>
                    <span>Your manual sends</span>
                    <strong>{sourceRecordsRequests.summary.manualActionRequiredRows.toLocaleString()}</strong>
                  </article>
                  <article>
                    <span>Source request rows</span>
                    <strong>{sourceRecordsRequestQueueCount.toLocaleString()}</strong>
                  </article>
                  <article>
                    <span>Status</span>
                    <strong>
                      {Object.entries(sourceRecordsRequestStatusCounts)
                        .map(([status, count]) => `${evidenceStatusLabel(status)}: ${count}`)
                        .join(" - ")}
                    </strong>
                  </article>
                </div>
                {sourceRecordsStateDraft && (
                  <div className="request-draft-panel source-records-request-panel">
                    <div>
                      <span className="section-label">Prepared draft</span>
                      <strong>Source records request</strong>
                      <span>{sourceRecordsStateDraft.routingHint} {sourceRecordsStateDraft.recipientHint}</span>
                    </div>
                    <div>
                      <span className="section-label manual-action-label">Your manual step</span>
                      <strong>Review, fill requester, send</strong>
                      <span>The site does not send this email or portal request. Use your own account, then submit replies for review.</span>
                    </div>
                    <div className="request-draft-actions">
                      <button className="secondary-button" data-tour="source-records-copy-email" onClick={copySourceRecordsDraft} type="button">
                        <Copy aria-hidden size={15} />
                        {copiedSourceRecordsDraft ? "Copied" : "Copy source request"}
                      </button>
                      <a className="secondary-button" href={sourceRecordsStateDraft.mailtoHref}>
                        <Mail aria-hidden size={15} />
                        Open mail app
                      </a>
                      <a className="secondary-button" href={sourceRecordsRequests.contacts[0]?.recipientLookupUrl} rel="noreferrer" target="_blank">
                        Find source custodian
                      </a>
                      <a className="secondary-button" data-tour="source-records-submit-response" href={sourceRecordsResponseUrl} rel="noreferrer" target="_blank">
                        <Github aria-hidden size={15} />
                        Submit source response
                      </a>
                    </div>
                  </div>
                )}
                {sourceRecordsRequestRows.length > 0 ? (
                  <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Request ID</th>
                        <th>Source gap</th>
                        <th>Status</th>
                        <th>Prepared context</th>
                        <th>Your step</th>
                        <th>Response tracking</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sourceRecordsRequestRows.map((request) => (
                        <tr key={request.requestId}>
                          <td>{request.requestId}</td>
                          <td>{request.requestLabel}</td>
                          <td>{evidenceStatusLabel(request.status)}</td>
                          <td>{request.preparedAction}</td>
                          <td>{request.manualUserAction}</td>
                          <td>{request.responseAction}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                ) : (
                  <div className="planner-note" data-layout-empty-state="source-records-request">
                    <strong>No separate source-records requests are queued</strong>
                    <span>This area will list prepared requests when the source inventory identifies a records gap.</span>
                  </div>
                )}
              </div>
            ))}
            {captureProduction("cvr-requests", (<div className="layout-section-stack" {...layoutSectionProps(layoutManifest, "electronic", "cvr-requests")}>
            {electronicIntegrityStatus ? (
              <>
                <div className="admin-source-grid" aria-label={`${stateName} electronic integrity status`}>
                  <article className={`admin-source-card ${electronicQualityStatus(electronicIntegrityStatus.overallStatus)}`}>
                    <div>
                      <span className="section-label">Overall</span>
                      <strong>{evidenceStatusLabel(electronicIntegrityStatus.overallStatus)}</strong>
                    </div>
                    <p>{electronicIntegrityStatus.riskPosture}</p>
                    <span className="pending">{electronicIntegrityStatus.nextAction}</span>
                  </article>
                  <article className={`admin-source-card ${electronicQualityStatus(electronicAuditArtifact?.status)}`}>
                    <div>
                      <span className="section-label">Audit context</span>
                      <strong>{evidenceStatusLabel(electronicAuditArtifact?.status)}</strong>
                    </div>
                    <p>{electronicAuditArtifact?.tamperDetectionUse ?? "Audit context has not been registered."}</p>
                    {electronicAuditArtifact?.sourceUrl ? (
                      <a data-action-link="source" href={electronicAuditArtifact.sourceUrl} rel="noreferrer" target="_blank">
                        Open source
                      </a>
                    ) : (
                      <span className="pending">Audit source package needed</span>
                    )}
                  </article>
                  <article className="admin-source-card partial">
                    <div>
                      <span className="section-label">Status mix</span>
                      <strong>{Object.keys(electronicStatusCounts).length.toLocaleString()} statuses</strong>
                    </div>
                    <p>
                      {Object.entries(electronicStatusCounts)
                        .map(([status, count]) => `${evidenceStatusLabel(status)}: ${count}`)
                        .join(" - ") || "No registered evidence rows."}
                    </p>
                    <span className="pending">Registry checked {electronicIntegrityStatus.electionYear}</span>
                  </article>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Evidence</th>
                        <th>Status</th>
                        <th>Grain</th>
                        <th>Reconciliation</th>
                        <th>Request</th>
                        <th>Use</th>
                      </tr>
                    </thead>
                    <tbody>
                      {electronicArtifacts.map((artifact) => (
                        <tr key={artifact.type}>
                          <td>{artifact.sourceUrl ? <a data-action-link="source" href={artifact.sourceUrl} rel="noreferrer" target="_blank">{electronicArtifactLabel(artifact.type)}</a> : electronicArtifactLabel(artifact.type)}</td>
                          <td>{evidenceStatusLabel(artifact.status)}</td>
                          <td>{artifact.granularity}</td>
                          <td>{artifact.reconciliationStatus}</td>
                          <td>{artifact.requestRequired ? "Needed" : "No"}</td>
                          <td>{artifact.tamperDetectionUse}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {electronicRequestArtifacts.length > 0 && (
                  <div className="planner-note">
                    <strong>Open records queue</strong>
                    <span>
                      {electronicRequestArtifacts.map((artifact) => electronicArtifactLabel(artifact.type)).join(" - ")}
                    </span>
                  </div>
                )}
                {electronicRequestRows.length > 0 && (
                  <>
                    <div className="planner-note">
                      <strong>Request workflow</strong>
                      <span>
                        {Object.entries(electronicRequestStatusCounts)
                          .map(([status, count]) => `${evidenceStatusLabel(status)}: ${count}`)
                          .join(" - ")}
                        {electronicStateDraft ? ` Draft: ${electronicStateDraft.emailFile}` : ""}
                      </span>
                    </div>
                    {electronicStateDraft && (
                      <div className="request-draft-panel" data-tour="request-draft-panel">
                        <div>
                          <strong>Email draft</strong>
                          <span>{electronicStateDraft.routingHint} {electronicStateDraft.recipientHint}</span>
                        </div>
                        <div className="request-draft-actions">
                          <button className="secondary-button" data-tour="request-copy-email" onClick={copyElectronicDraft} type="button">
                            <Copy aria-hidden size={15} />
                            {copiedElectronicDraft ? "Copied" : "Copy email draft"}
                          </button>
                          <a className="secondary-button" href={electronicStateDraft.mailtoHref}>
                            <Mail aria-hidden size={15} />
                            Open mail app
                          </a>
                          <a className="secondary-button" href={electronicRequestRows[0]?.recipientLookupUrl} rel="noreferrer" target="_blank">
                            Find custodian
                          </a>
                          <a className="secondary-button" data-tour="request-submit-response" href={recordsResponseUrl} rel="noreferrer" target="_blank">
                            <Github aria-hidden size={15} />
                            Submit received records
                          </a>
                        </div>
                      </div>
                    )}
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Request ID</th>
                            <th>Evidence</th>
                            <th>Status</th>
                            <th>Route</th>
                            <th>Response</th>
                          </tr>
                        </thead>
                        <tbody>
                          {electronicRequestRows.map((request) => (
                            <tr key={request.requestId}>
                              <td>{request.requestId}</td>
                              <td>{request.artifactLabel}</td>
                              <td>{evidenceStatusLabel(request.status)}</td>
                              <td>
                                {request.recipientEmail || request.recipientPortalUrl ? (
                                  <a href={request.recipientPortalUrl} rel="noreferrer" target="_blank">
                                    {request.primaryCustodian}
                                  </a>
                                ) : (
                                  request.primaryCustodian
                                )}
                              </td>
                              <td>{request.responseSummary || request.feeStatus}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className="empty-panel">
                <strong>No electronic-integrity registry row for {stateName}</strong>
                <span>Start by registering certified results, local reporting-unit results, CVR availability, audit output, and custody/log sources.</span>
              </div>
            )}
            </div>))}
          </section>
        </div>
      )}

      {activeTab === "planner" && captureProduction("source-plan", (
        <div className="tab-panel-content">
          <section className="panel" data-tour="source-planner" {...layoutSectionProps(layoutManifest, "planner", "source-plan")}>
            <div className="panel-header">
              <div>
                <h2>Source Planner</h2>
                <span>Readiness by platform capability</span>
              </div>
              <div className="header-actions">
                <Eli5>
                  This is the project checklist for one state. It says which drawers have useful data inside and which
                  drawers are still waiting for files from the data pipeline.
                </Eli5>
                <ListChecks aria-hidden size={18} />
              </div>
            </div>
            <div className="capability-grid">
              {capabilityEntries.map(([key, value]) => (
                <article className={value ? "capability-card ready" : "capability-card pending-card"} key={key}>
                  <span>{formatCapability(key)}</span>
                  <strong>{statusLabel(Boolean(value))}</strong>
                </article>
              ))}
            </div>
            <div className="planner-grid">
              <article>
                <strong>Ready now</strong>
                <ul>
                  {readyCapabilities.map(([key]) => (
                    <li key={key}>{formatCapability(key)}</li>
                  ))}
                </ul>
              </article>
              <article>
                <strong>Waiting on data</strong>
                <ul>
                  {pendingCapabilities.length ? (
                    pendingCapabilities.map(([key]) => <li key={key}>{formatCapability(key)}</li>)
                  ) : (
                    <li>All tracked capabilities are marked available.</li>
                  )}
                </ul>
              </article>
              <article>
                <strong>Latest selected-state import</strong>
                <span>
                  {inventory?.latestImportStatus
                    ? `${inventory.latestImportStatus}${inventory.latestImportAt ? " - " + dateLabel(inventory.latestImportAt) : ""}`
                    : "No import run found for this state."}
                </span>
              </article>
            </div>
            <div className="admin-source-grid" aria-label={`${stateName} administration source status`}>
              {[
                {
                  detail: adminSourceStatus?.equipment.caveat ?? "Equipment context has not been registered for this state.",
                  href: adminSourceStatus?.equipment.sourceUrl,
                  label: "Equipment",
                  status: adminSourceStatus?.equipment.status,
                },
                {
                  detail: adminFamilyWhy(adminSourceStatus, "audit"),
                  href: adminSourceStatus?.audit.sourceUrl,
                  label: "Audit",
                  status: adminSourceStatus?.audit.status,
                },
                {
                  detail: adminFamilyWhy(adminSourceStatus, "cvr"),
                  href: adminSourceStatus?.cvr.sourceUrl,
                  label: "CVR",
                  status: adminSourceStatus?.cvr.status,
                },
                {
                  detail: adminFamilyWhy(adminSourceStatus, "incidents"),
                  href: adminSourceStatus?.incidents.sourceUrl,
                  label: "Incidents",
                  status: adminSourceStatus?.incidents.status,
                },
              ].map((family) => (
                <article className={`admin-source-card ${adminQualityStatus(family.status)}`} key={family.label}>
                  <div>
                    <span className="section-label">{family.label}</span>
                    <strong>{adminStatusLabel(family.status)}</strong>
                  </div>
                  <p>{family.detail}</p>
                  {family.href ? (
                    <a data-action-link="source" href={family.href} rel="noreferrer" target="_blank">
                      Open source
                    </a>
                  ) : (
                    <span className="pending">Source package needed</span>
                  )}
                </article>
              ))}
            </div>
            <div className="planner-note">
              <strong>Follow-up for data production</strong>
              <span>
                Review rows require local reporting-unit data at reviewCharts.metadata.rows. Turnout and historical tabs
                should remain pending until those row families are available in the repo bundle.
              </span>
            </div>
          </section>
        </div>
      ))}

      {(activeTab === "data" || activeTab === "methods") && (
        <div className="tab-panel-content">
          <section
            className="panel layout-section-container"
            data-tour={activeTab === "methods" ? "vote-methods" : "data-sources"}
          >
            {activeTab === "data" && (<>
            {captureProduction("source-provenance", (<div className="panel-header" {...layoutSectionProps(layoutManifest, "data", "source-provenance")}>
              <div>
                <h2>Data & Sources</h2>
                <span>{sources.length} source document records</span>
              </div>
              <div className="header-actions">
                <Eli5>
                  This is the bibliography. If someone asks where a number came from, this section should point to the
                  official source, local artifact, parser, and confidence note.
                </Eli5>
                <QualityBadge
                  detail={sourcesWithoutUrls.length ? "Some source records need direct URLs." : "Source records are linked."}
                  status={sources.length && !sourcesWithoutUrls.length ? "ready" : sources.length ? "partial" : "missing"}
                />
                <a className="secondary-link" href={dataIssueUrl} rel="noreferrer" target="_blank">
                  Report Data Issue
                </a>
                <FileCheck2 aria-hidden size={18} />
              </div>
            </div>))}
            {captureProduction("source-provenance", (<div className="source-catalog-panel" data-tour="source-links" {...layoutSectionProps(layoutManifest, "data", "source-provenance")}>
              <WisconsinAuditReportNote state={selectedStateCode} electionYear={electionYear} />
              <WorkspaceSourceCatalog
                initiallyOpen={dataProvenanceConfig?.provenanceInitialState !== "collapsed"}
                sources={sources}
                stateName={stateName}
                variant={dataProvenanceConfig?.provenanceVariant ?? "expanded"}
              />
            </div>))}
            </>)}
            {captureProduction("vote-methods", (<div className="vote-method-panel" data-tour="vote-method-summary" {...layoutSectionProps(layoutManifest, activeTab, "vote-methods")}>
              <div className="vote-method-head">
                <div>
                  <strong>Vote Methods</strong>
                  <span>
                    {voteMethodRows.length
                      ? `${voteMethodJurisdictions.toLocaleString()} EAC jurisdictions, ${voteMethodRows.length.toLocaleString()} method rows. Compare mail, early in-person, and polling-place participation.`
                      : "No EAC vote-method rows loaded for this state."}
                  </span>
                </div>
                <div className="header-actions">
                  <Eli5>
                    These rows describe how people participated: polling place, mail, early in-person, provisional, and
                    related EAC categories. They do not split Harris or Trump votes by method.
                  </Eli5>
                  <QualityBadge
                    detail={
                      voteMethodRows.length
                        ? "Participation-method rows are loaded, but candidate-by-method remains blocked."
                        : "Vote-method rows are not loaded for this state."
                    }
                    status={voteMethodRows.length ? "partial" : "missing"}
                  />
                  <button disabled={!voteMethodRows.length} onClick={exportVoteMethods} type="button">
                    <Download aria-hidden size={15} />
                    Vote Methods CSV
                  </button>
                </div>
              </div>
              {voteMethodRows.length ? (
                <>
                  <ChartQualityNotice diagnostic={voteMethodDiagnostic} />
<div className={`screening-chart-shell ${voteMethodDiagnostic.status !== "ready" && !voteMethodAcknowledged ? "is-gated" : ""}`}>
  <div className="chart-gate-frame">
<div className="export-summary-grid vote-method-summary-grid">
                    <article>
                      <span>Jurisdictions</span>
                      <strong>{voteMethodJurisdictions.toLocaleString()}</strong>
                    </article>
                    <article>
                      <span>Method rows</span>
                      <strong>{voteMethodRows.length.toLocaleString()}</strong>
                    </article>
                    <article>
                      <span>Unavailable fields</span>
                      <strong>{voteMethodUnavailableRows.toLocaleString()}</strong>
                    </article>
                    <article>
                      <span>Layer</span>
                      <strong>Map ready</strong>
                    </article>
                  </div>
  </div>
  <ChartGate
    acknowledged={voteMethodAcknowledged}
    diagnostic={voteMethodDiagnostic}
    onAcknowledge={() => acknowledgeChart(voteMethodDiagnostic.acknowledgementKey)}
  />
</div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Method</th>
                          <th>Voters</th>
                          <th>Share</th>
                          <th>Reported rows</th>
                          <th>Unavailable</th>
                        </tr>
                      </thead>
                      <tbody>
                        {voteMethodSummaries.map((summary) => (
                          <tr key={summary.method}>
                            <td>{summary.label}</td>
                            <td className="mono">{summary.voters.toLocaleString()}</td>
                            <td className="mono">{summary.share === null ? "N/A" : `${summary.share.toFixed(2)}%`}</td>
                            <td className="mono">{summary.reportedRows.toLocaleString()}</td>
                            <td className="mono">{summary.unavailableRows.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="empty-panel">
                  <strong>No vote-method rows loaded for {stateName}</strong>
                  <span>Current normalized EAC method coverage is available for MI, MN, OH, PA, and WI.</span>
                </div>
              )}
            </div>))}
            {captureProduction("vote-methods", (<div className="vote-method-caveat" data-tour="candidate-method-note" {...layoutSectionProps(layoutManifest, activeTab, "vote-methods")}>
              <div>
                <strong>Candidate by Method</strong>
                <span>
                  Not derived here. Candidate-by-method requires an official source that reports candidate totals split
                  by ballot method; EAC participation-method rows cannot be multiplied across candidate totals.
                </span>
              </div>
              <span className="pending">Source required</span>
            </div>))}
            {activeTab === "data" && (<>
            {captureProduction("equipment-context", (<div className="vote-method-panel" data-tour="equipment-context" {...layoutSectionProps(layoutManifest, "data", "equipment-context")}>
              <div className="vote-method-head">
                <div>
                  <strong>Equipment Context</strong>
                  <span>
                    {equipmentRows.length
                      ? `${equipmentJurisdictions.toLocaleString()} jurisdictions, ${equipmentRows.length.toLocaleString()} equipment rows`
                      : "No normalized equipment context rows loaded for this state."}
                  </span>
                </div>
                <div className="header-actions">
                  {equipmentExplorerEnabled && (
                    <a className="equipment-catalog-link" href="/equipment">Component catalog</a>
                  )}
                  <Eli5>
                    These rows describe election administration context like vendor, system, paper record, tabulation,
                    and poll-book fields by source jurisdiction. They do not prove why a vote pattern happened or that
                    every precinct used the same setup.
                  </Eli5>
                  <QualityBadge
                    detail={
                      equipmentRows.length
                        ? "Jurisdiction-level equipment context is loaded; use as clustering context only."
                        : "Equipment context is not loaded for this state."
                    }
                    status={equipmentRows.length ? "partial" : "missing"}
                  />
                  <button disabled={!equipmentRows.length} onClick={exportEquipmentRows} type="button">
                    <Download aria-hidden size={15} />
                    Equipment CSV
                  </button>
                </div>
              </div>
              {equipmentRows.length ? (
                <>
                  <ChartQualityNotice diagnostic={equipmentContextDiagnostic} />
<div className={`screening-chart-shell ${equipmentContextDiagnostic.status !== "ready" && !equipmentContextAcknowledged ? "is-gated" : ""}`}>
  <div className="chart-gate-frame">
<div className="export-summary-grid vote-method-summary-grid">
                    <article>
                      <span>Jurisdictions</span>
                      <strong>{equipmentJurisdictions.toLocaleString()}</strong>
                    </article>
                    <article>
                      <span>Vendor groups</span>
                      <strong>{equipmentVendorSummaries.length.toLocaleString()}</strong>
                    </article>
                    <article>
                      <span>Cluster checks</span>
                      <strong>{equipmentDiagnostics.length.toLocaleString()}</strong>
                    </article>
                    <article>
                      <span>Uniformity notes</span>
                      <strong>{equipmentUniformityWarnings.toLocaleString()}</strong>
                    </article>
                    <article>
                      <span>Source</span>
                      <strong>Verifier</strong>
                    </article>
                  </div>
  </div>
  <ChartGate
    acknowledged={equipmentContextAcknowledged}
    diagnostic={equipmentContextDiagnostic}
    onAcknowledge={() => acknowledgeChart(equipmentContextDiagnostic.acknowledgementKey)}
  />
</div>
                  <div className="vote-method-caveat">
                    <div>
                      <strong>Equipment Cluster Diagnostic</strong>
                      <span>
                        This checks whether currently flagged jurisdictions cluster by vendor/system group inside the
                        selected state. It is review context only, not evidence of cause, does not prove a county is
                        internally uniform, and it does not control for demographics, geography, or contest coverage.
                      </span>
                    </div>
                    <span className="pending">Context only</span>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Vendor</th>
                          <th>Systems</th>
                          <th>Jurisdictions</th>
                          <th>Poll-book types</th>
                        </tr>
                      </thead>
                      <tbody>
                        {equipmentVendorSummaries.map((summary) => (
                          <tr key={summary.vendor}>
                            <td>{summary.vendor}</td>
                            <td className="mono">{summary.systemCount.toLocaleString()}</td>
                            <td className="mono">{summary.jurisdictionCount.toLocaleString()}</td>
                            <td className="mono">{summary.pollBookCount.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Group</th>
                          <th>Flagged</th>
                          <th>Rate</th>
                          <th>Jurisdictions</th>
                          <th>Lift</th>
                          <th>Status</th>
                          <th>Caveat</th>
                        </tr>
                      </thead>
                      <tbody>
                        {equipmentDiagnostics.map((diagnostic: EquipmentClusterDiagnostic) => (
                          <tr key={diagnostic.groupKey}>
                            <td>
                              <strong>{diagnostic.vendor}</strong>
                              <span>{diagnostic.systemName}</span>
                            </td>
                            <td className="mono">{diagnostic.flaggedJurisdictions.toLocaleString()}</td>
                            <td className="mono">{`${(diagnostic.flaggedRate * 100).toFixed(1)}%`}</td>
                            <td className="mono">{diagnostic.jurisdictionCount.toLocaleString()}</td>
                            <td className="mono">{diagnostic.lift === null ? "N/A" : `${diagnostic.lift.toFixed(2)}x`}</td>
                            <td>
                              <span className={`quality-badge ${diagnostic.status === "ready" ? "partial" : "blocked"}`}>
                                {diagnostic.status === "ready" ? "Exploratory" : "Limited"}
                              </span>
                            </td>
                            <td>
                              {diagnostic.summary}
                              <span>{` Controls: ${diagnostic.controls.join(" - ")}.`}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="empty-panel">
                  <strong>No equipment context loaded for {stateName}</strong>
                  <span>Use the admin source status endpoint to confirm whether the Verifier source is loaded or blocked for this state.</span>
                </div>
              )}
            </div>))}
            </>)}
          </section>
        </div>
      )}

      {activeTab === "methodology" && (
        <div className="tab-panel-content methodology-grid">
          <section className="panel text-panel layout-section-container" data-tour="methodology">
            {captureProduction("introduction", (<div className="panel-header" {...layoutSectionProps(layoutManifest, "methodology", "introduction")}>
              <div>
                <h2>Review Guide</h2>
                <span>How to review this release responsibly</span>
              </div>
              <div className="header-actions">
                <Eli5>
                  This is the rulebook. It explains what the app is allowed to claim, what the warnings mean, and what
                  should not be overinterpreted.
                </Eli5>
                <BookOpen aria-hidden size={18} />
              </div>
            </div>))}
            {captureProduction("responsible-review", (<div className="responsible-review-panel" data-tour="reviewer-checklist" {...layoutSectionProps(layoutManifest, "methodology", "responsible-review")}>
              <article>
                <span className="section-label">How to Review Responsibly</span>
                <strong>Use this site to find records worth checking, not to make claims by itself.</strong>
                <p>
                  Advisory flags and screening charts are triage prompts. Before sharing a finding, compare it against
                  official source documents, state caveats, normal local explanations, and the exact row family used by
                  the chart.
                </p>
              </article>
              <article>
                <span className="section-label">Reviewer Checklist</span>
                <ul className="reviewer-checklist">
                  {reviewerChecklist.map((entry) => (
                    <li key={entry.item}>
                      <span aria-hidden>{"->"}</span>
                      {entry.item}
                    </li>
                  ))}
                </ul>
              </article>
            </div>))}
            {captureProduction("guided-workflows", (<div className="guided-workflow-panel" data-tour="guided-workflows" {...layoutSectionProps(layoutManifest, "methodology", "guided-workflows")}>
              <div>
                <span className="section-label">Guided Workflows</span>
                <strong>Common reviewer paths</strong>
              </div>
              <div className="guided-workflow-grid">
                {guidedWorkflowCards.map((workflow) => (
                  <article data-tour={workflow.key} key={workflow.key}>
                    <strong>{workflow.label}</strong>
                    <p>{workflow.body}</p>
                  </article>
                ))}
              </div>
            </div>))}
            {captureProduction("glossary", (<div className="glossary-panel" {...layoutSectionProps(layoutManifest, "methodology", "glossary")}>
              <div>
                <span className="section-label">Glossary</span>
                <strong>Terms used across charts, tables, and source notes</strong>
              </div>
              <dl>
                {glossaryEntries.map((entry) => (
                  <div key={entry.term}>
                    <dt>{entry.term}</dt>
                    <dd>{entry.definition}</dd>
                  </div>
                ))}
              </dl>
            </div>))}
            {captureProduction("introduction", (<div className="method-list" {...layoutSectionProps(layoutManifest, "methodology", "introduction")}>
              {methodologyGuides.map((guide) => {
                return (
                  <details className="methodology-card" key={guide.id}>
                    <summary>
                      <span>
                        <strong>{guide.title}</strong>
                        <small>{guide.summary}</small>
                      </span>
                    </summary>
                    <div className="methodology-card-body">
                      <div>
                        <span className="section-label">Guide</span>
                        <ol>
                          {guide.guide.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ol>
                      </div>
                      <div className="methodology-caveat">
                        <strong>Read this carefully</strong>
                        <p>{guide.caveat}</p>
                      </div>
                      <div className="methodology-sources">
                        <span className="section-label">Official References</span>
                        <ul>
                          {guide.links.map((link) => (
                            <li key={`${guide.id}-${link.href}-${link.label}`}>
                              <a href={link.href} rel="noreferrer" target="_blank">
                                {link.label}
                              </a>
                              <span>{link.detail}</span>
                            </li>
                          ))}
                        </ul>
                        <p>
                          Use Data & Sources for {stateName} official canvass files, local artifacts, parser notes, and
                          selected-state provenance.
                        </p>
                      </div>
                    </div>
                  </details>
                );
              })}
            </div>))}
            {captureProduction("responsible-review", (<div className="validation-list" {...layoutSectionProps(layoutManifest, "methodology", "responsible-review")}>
              {validationChecks.map((check) => (
                <article className={check.passed ? "validation-pass" : "validation-warn"} key={check.label}>
                  {check.passed ? <CheckCircle2 aria-hidden size={17} /> : <TriangleAlert aria-hidden size={17} />}
                  <div>
                    <strong>{check.label}</strong>
                    <span>{check.detail}</span>
                  </div>
                </article>
              ))}
            </div>))}
          </section>
        </div>
      )}

      {activeTab === "exports" && (
        <div className="tab-panel-content">
          <section className="panel layout-section-container" data-tour="exports">
            {captureProduction("review-packet", (<div className="panel-header">
              <div>
                <h2>Exports & API</h2>
                <span>Download selected state data or use public read endpoints</span>
              </div>
              <div className="header-actions">
                <Eli5>
                  This is the takeout counter. You can download the same data shown on screen or use API links so another
                  tool can ask for the data directly.
                </Eli5>
                <Database aria-hidden size={18} />
              </div>
            </div>))}
            {captureProduction("downloads", (<div className="export-grid" style={{ order: Math.min(workspaceSectionState(layoutManifest, "exports", "downloads").order, workspaceSectionState(layoutManifest, "exports", "review-packet").order) }}>
              <button onClick={exportResults} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Results CSV
              </button>
              <button onClick={exportIndicators} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Review CSV
              </button>
              <button disabled={!reviewRows.length} onClick={exportReviewRows} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Review Rows CSV
              </button>
              <button disabled={!turnoutRows.length} onClick={exportTurnoutRows} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Turnout CSV
              </button>
              <button disabled={!historicalRows.length} onClick={exportHistoricalRows} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Historical Rows CSV
              </button>
              <button onClick={exportSources} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Sources CSV
              </button>
              <button onClick={exportCoverage} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Coverage CSV
              </button>
              <button disabled={!voteMethodRows.length} onClick={exportVoteMethods} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Vote Methods CSV
              </button>
              <button disabled={!equipmentRows.length} onClick={exportEquipmentRows} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Equipment CSV
              </button>
              <button onClick={exportSourceManifest} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Source Manifest JSON
              </button>
              <button onClick={exportImportSummary} type="button" {...layoutSectionProps(layoutManifest, "exports", "downloads")}>
                <Download aria-hidden size={16} />
                Import Summary JSON
              </button>
              {!reviewRows.length && (
                <p className="export-availability-note" role="status">
                  No {electionYear} review rows are loaded for {stateName}. Review Rows CSV is unavailable; use Results CSV for election totals when results are available.
                </p>
              )}
            </div>))}
            {captureProduction("review-packet", (<div className="export-grid">
              <button data-tour="export-review-packet" onClick={exportReviewPackage} type="button" {...layoutSectionProps(layoutManifest, "exports", "review-packet")}>
                <Download aria-hidden size={16} />
                Review Packet ZIP (All Files ZIP)
              </button>
              <p className="export-availability-note">
                Data revision: <code>{dataRevision}</code>{dataRevision === "seed-data" ? " · Sample data" : ""}.
                Compare this ID with a citation before checking a result.
              </p>
            </div>))}
            {captureProduction("review-packet", (<div className="export-summary-grid" {...layoutSectionProps(layoutManifest, "exports", "review-packet")}>
              <article>
                <span>Rows</span>
                <strong>{results.length}</strong>
              </article>
              <article>
                <span>Indicators</span>
                <strong>{advisoryCount(indicators.length)}</strong>
              </article>
              <article>
                <span>Sources</span>
                <strong>{sources.length}</strong>
              </article>
              <article>
                <span>Turnout rows</span>
                <strong>{turnoutRows.length.toLocaleString()}</strong>
              </article>
              <article>
                <span>Equipment rows</span>
                <strong>{equipmentRows.length.toLocaleString()}</strong>
              </article>
              <article>
                <span>Security incident rows</span>
                <strong>{securityIncidents.length.toLocaleString()}</strong>
              </article>
              <article>
                <span>Total votes</span>
                <strong>{totalVotes.toLocaleString()}</strong>
              </article>
            </div>))}
            {captureProduction("api-links", (<ul className="api-list" {...layoutSectionProps(layoutManifest, "exports", "api-links")}>
              <li className="api-helper">
                <Eli5>
                  Each API row is like a vending-machine button. Change the state code or limit in the URL, and the app
                  returns that slice of data as JSON.
                </Eli5>
              </li>
              <li className="api-helper">
                Review and historical row APIs omit large per-row metrics by default to keep public browsing fast. Add
                <code>includeMetrics=true</code> when you need the full calculation metadata.
              </li>
              <li>
                <strong>Results</strong>
                <code>/api/results?state={selectedStateCode}&amp;year={electionYear}&amp;level=county</code>
              </li>
              <li>
                <strong>Indicators</strong>
                <code>/api/indicators?state={selectedStateCode}&amp;year={electionYear}</code>
              </li>
              <li>
                <strong>Raw review rows</strong>
                <code>/api/review-rows?state={selectedStateCode}&amp;year={electionYear}&amp;limit=500&amp;includeMetrics=true</code>
              </li>
              <li>
                <strong>Turnout</strong>
                <code>/api/turnout?state={selectedStateCode}&amp;year={electionYear}&amp;limit=500</code>
              </li>
              <li>
                <strong>Vote methods</strong>
                <code>/api/vote-methods?state={selectedStateCode}&amp;year={electionYear}&amp;limit=500</code>
              </li>
              <li>
                <strong>Equipment context</strong>
                <code>/api/equipment?state={selectedStateCode}&amp;year={electionYear}&amp;limit=500</code>
              </li>
              <li>
                <strong>Security incidents</strong>
                <code>/api/security-incidents?state={selectedStateCode}&amp;year={electionYear}&amp;limit=500</code>
              </li>
              <li>
                <strong>Admin source statuses</strong>
                <code>/api/admin-sources?state={selectedStateCode}&amp;year={electionYear}</code>
              </li>
              <li>
                <strong>Historical baselines</strong>
                <code>/api/historical-baselines?state={selectedStateCode}&amp;limit=500&amp;includeMetrics=true</code>
              </li>
              <li>
                <strong>Sources</strong>
                <code>/api/sources?state={selectedStateCode}&amp;year={electionYear}</code>
              </li>
              <li>
                <strong>Coverage</strong>
                <code>/api/coverage?state={selectedStateCode}&amp;year={electionYear}</code>
              </li>
              <li>
                <strong>Completeness</strong>
                <code>/api/completeness?year={electionYear}</code>
              </li>
            </ul>))}
          </section>
        </div>
      )}

      {activeTab === "imports" && captureProduction("import-history", (
        <div className="tab-panel-content">
          <section className="panel" data-tour="import-runs" {...layoutSectionProps(layoutManifest, "imports", "import-history")}>
            <div className="panel-header">
              <div>
                <h2>Import Runs</h2>
                <span>Latest ETL promotion records</span>
              </div>
              <div className="header-actions">
                <Eli5>
                  This is the delivery log. Each entry says when the importer carried data from the source bundle into
                  the database and whether that trip finished cleanly.
                </Eli5>
                {importRuns.length ? <GitBranch aria-hidden size={18} /> : <Activity aria-hidden size={18} />}
              </div>
            </div>
            <ul className="source-list">
              {importRuns.map((run) => (
                <li key={run.id}>
                  <strong>
                    {run.state} {run.electionYear}
                  </strong>
                  <span>
                    {run.parser} - {dateLabel(run.startedAt)}
                  </span>
                  <span className="mono">{run.status}</span>
                  {Object.keys(run.summary).length > 0 && (
                    <span>
                      {Object.entries(run.summary)
                        .slice(0, 5)
                        .map(([key, value]) => `${key}: ${summaryValue(value)}`)
                        .filter(Boolean)
                        .join(" - ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      ))}

      {activeTab === "support" && captureProduction("support-actions", (
        <div className="tab-panel-content support-grid">
          <section className="panel support-panel" {...layoutSectionProps(layoutManifest, "support", "support-actions")}>
            <div className="panel-header">
              <div>
                <h2>Support Civic Result Maps</h2>
                <span>Help cover server costs and continued development</span>
              </div>
              <HeartHandshake aria-hidden size={18} />
            </div>
            <div className="support-card" data-tour="support-card">
              <div className="support-copy">
                <span className="section-label">Project funding</span>
                <strong>Keep the maps, APIs, and data pipeline online.</strong>
                <p>
                  Civic Result Maps is maintained as an independent public data project. Contributions help pay for
                  hosting, database capacity, source collection, validation work, and ongoing development.
                </p>
              </div>
              <div className="support-summary-grid">
                <article>
                  <Server aria-hidden size={18} />
                  <strong>Server costs</strong>
                  <span>Hosting, database usage, API traffic, and build infrastructure.</span>
                </article>
                <article>
                  <GitBranch aria-hidden size={18} />
                  <strong>Development</strong>
                  <span>ETL tooling, source audits, coverage checks, and interface improvements.</span>
                </article>
              </div>
              <a className="support-button" href="https://ko-fi.com/civicresultmaps" rel="noreferrer" target="_blank">
                <HeartHandshake aria-hidden size={16} />
                Support on Ko-fi
              </a>
            </div>
          </section>
        </div>
      ))}

      {activeTab === "contact" && captureProduction("contact-options", (
        <div className="tab-panel-content contact-grid">
          <section className="panel contact-panel" {...layoutSectionProps(layoutManifest, "contact", "contact-options")}>
            <div className="panel-header">
              <div>
                <h2>Contact</h2>
                <span>Civic Result Maps project contact</span>
              </div>
              <Mail aria-hidden size={18} />
            </div>
            <div className="contact-card">
              <div>
                <span className="section-label">Project lead</span>
                <strong>Camreyn</strong>
              </div>
              <div>
                <span className="section-label">Email</span>
                <a href="mailto:camreyn@protonmail.com">camreyn@protonmail.com</a>
              </div>
              <a className="contact-button" href="mailto:camreyn@protonmail.com">
                <Mail aria-hidden size={16} />
                Email Camreyn
              </a>
            </div>
          </section>
        </div>
      ))}
              </>
            );
            const productionNodes = activeLayoutGroups.flatMap((group) => group.rows.flatMap(
              (row) => row.columns.flatMap((column) => column.items.filter(
                (node): node is WorkspaceProductionNodeV3 => node.kind === "production",
              )),
            ));
            const rendererComplete = Boolean(layoutManifestV3)
              && productionNodes.every((node) => capturedProduction.has(node.component));
            if (layoutManifestV3 && rendererComplete) {
              return (
                <WorkspaceLayoutGroupsV3
                  groups={activeLayoutGroups}
                  navigationContext={workspaceNavigationContext}
                  rCalculationContext={rCalculationContext}
                  renderProduction={renderCapturedProduction}
                />
              );
            }
            return (
              <>
                {legacyContent}
          {activeCustomRows.length > 0 && (
            <div aria-label="Custom workspace sections" className="workspace-custom-grid">
              {activeCustomRows.map((row) => (
                <div
                  className="workspace-custom-row"
                  data-align={row.align ?? "stretch"}
                  data-gap={row.gap ?? "medium"}
                  key={row.rowId}
                >
                  {row.columns.map((column) => (
                    <div
                      className="workspace-custom-column"
                      key={column.columnId}
                      style={{
                        "--layout-span-desktop": column.span.desktop,
                        "--layout-span-mobile": column.span.mobile,
                        "--layout-span-tablet": column.span.tablet,
                      } as CSSProperties}
                    >
                      {column.items.map((block) => (
                        <WorkspaceLayoutBlockV2
                          item={block}
                          key={block.id}
                          navigationContext={workspaceNavigationContext}
                          rCalculationContext={rCalculationContext}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
              </>
            );
          })()}
        </main>
        <DataNotesPanel
          dataIssueUrl={dataIssueUrl}
          isCollapsed={isDataNotesCollapsed}
          notes={dataNoteSections}
          onToggle={() => setIsDataNotesCollapsed((value) => !value)}
          stateCode={selectedStateCode}
          stateName={stateName}
        />
      </div>
    </section>
  );
}
function booleanCapabilityFacts(value: StateSummary["capabilities"] | undefined) {
  if (!value) return undefined;
  return {
    certifiedResults: value.certifiedResults,
    historicalBaseline: value.historicalBaseline,
    map: value.map,
    reviewGraphs: value.reviewGraphs,
    sourcePlanner: value.sourcePlanner,
    turnout: value.turnout,
  } satisfies Record<string, boolean>;
}
