import {
  listAdminSourceStatuses, listCompletenessReport, listElectronicIntegrityArtifacts, listElectronicIntegrityRequests,
  getVoteMethodSummary, listImportRuns, listIndicators, listResults, listSecurityIncidents, listSourceRecordsRequests,
  listSources, listStates, listVoteMethodRows, readPublicSnapshot,
} from "./api";
import type { SupportedPresidentialYear } from "./api-version";
import { createPageRevisionProbe, listAllEquipmentRows, listAllHistoricalRows, listAllReviewRows, listAllTurnoutRows } from "./complete-rows";
import { loadElectionOverview } from "./election-data";
import { PublicPageError } from "./public-data-pagination";
import { matchesWorkspaceCounts } from "./result-coverage";
import type { WorkspaceTabId } from "./workspace-layout";

export function workspaceDataPlan(tab: WorkspaceTabId, year: SupportedPresidentialYear) {
  const current = year === 2024;
  return {
    races: tab === "map",
    review: ["map", "review", "methodology", "exports"].includes(tab),
    history: ["history", "data", "exports"].includes(tab),
    methods: (current || tab === "exports") && ["methods", "exports"].includes(tab),
    equipment: (current || tab === "exports") && ["map", "electronic", "data", "exports"].includes(tab),
    security: (current || tab === "exports") && ["map", "data", "exports"].includes(tab),
    imports: ["review", "data", "exports", "imports"].includes(tab),
  };
}

// One revision covers the display, its evidence and every requested family.
// Exports use the selected year; other administrative context describes 2024.
export function loadWorkspaceData(state: string, year: SupportedPresidentialYear, tab: WorkspaceTabId) {
  const plan = workspaceDataPlan(tab, year);
  const scope = { state, year };
  const context = { state, year: tab === "exports" ? year : 2024 };
  const needsReviewRows = plan.review || tab === "history";
  const identity = { includeReportingUnitIdentity: tab === "history" };
  return readPublicSnapshot(async revision => {
    const probe = createPageRevisionProbe();
    const [
      overview, completenessReport, importRuns, indicators, reviewRows, turnoutRows, history,
      voteMethodRows, equipmentRows, securityIncidents, adminSourceStatuses, electronicIntegrityArtifacts,
      electronicIntegrityRequests, sourceRecordsRequests, methodSummary,
    ] = await Promise.all([
      loadElectionOverview(scope, { listResults, listStates, listSources }, plan.races),
      listCompletenessReport({ year: context.year }),
      plan.imports ? listImportRuns() : [],
      plan.review ? listIndicators(scope) : [],
      needsReviewRows ? listAllReviewRows({ ...scope, ...identity, includeMetrics: true }, probe) : [],
      plan.history ? listAllTurnoutRows({ ...scope, ...identity }, probe) : [],
      plan.history ? listAllHistoricalRows({ state }, probe) : [],
      plan.methods ? listVoteMethodRows({ ...scope, complete: true }) : [],
      plan.equipment ? listAllEquipmentRows(scope, probe) : [],
      plan.security ? listSecurityIncidents({ ...scope, complete: true }) : [],
      listAdminSourceStatuses(context),
      listElectronicIntegrityArtifacts(context),
      listElectronicIntegrityRequests(context),
      listSourceRecordsRequests(context),
      year === 2024 && !plan.methods ? getVoteMethodSummary(state, year) : null,
    ]);
    const selectedCompleteness = completenessReport.find(summary => summary.state === state);
    if (revision !== "seed-data" && year === 2024 && overview.selected && !matchesWorkspaceCounts(selectedCompleteness, {
      ...(needsReviewRows && { reviewRowCount: reviewRows.length }),
      ...(plan.history && { turnoutRowCount: turnoutRows.length, historicalRowCount: history.length }),
      ...(plan.equipment && { equipmentRowCount: equipmentRows.length }),
    })) throw new PublicPageError("incomplete_workspace_rows", 503);
    return {
      ...overview,
      sources: !overview.sources.length && year !== 2024 && tab !== "exports"
        ? await listSources(context) : overview.sources,
      revision, selectedCompleteness, importRuns, indicators, reviewRows, turnoutRows,
      // Only the selected state needs the detailed import reports in Data Notes.
      completenessReport: completenessReport.map(({ latestImportSummary, latestNativeImportSummary, ...summary }) => summary),
      historicalRows: plan.history ? history : overview.display.historicalRows,
      voteMethodCount: methodSummary?.rowCount ?? voteMethodRows.length,
      voteMethodLayers: tab === "map" ? methodSummary?.layers ?? [] : [],
      voteMethodRows, equipmentRows, securityIncidents, adminSourceStatuses, electronicIntegrityArtifacts,
      electronicIntegrityRequests, sourceRecordsRequests,
    };
  });
}
