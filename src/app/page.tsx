import type { Metadata } from "next";
import { MapPin } from "lucide-react";
import { GlobalCountySearch } from "./global-county-search";
import { NationalOverview } from "./national-overview";
import { PageTools } from "./page-tools";
import { StateRail } from "./state-rail";
import { StateSwitcher } from "./state-switcher";
import { WorkspaceTabs } from "./workspace-tabs";
import { WorkspaceStateAnalytics } from "./workspace-state-analytics";
import { equipmentCatalogMetadata } from "@/lib/equipment-catalog";
import { isEquipmentExplorerEnabled } from "@/lib/equipment-explorer-config";
import {
  toWorkspaceLayoutManifestV3,
  workspaceLayoutManifestAnyToV2,
} from "@/lib/workspace-layout-v3";
import { resolveVisibleWorkspaceTabV2 } from "@/lib/workspace-layout-v2-runtime";
import { resolveWorkspaceLayout } from "@/lib/workspace-layout-runtime";
import { loadWorkspaceData } from "@/lib/workspace-data";
import { PublicPageError } from "@/lib/public-data-pagination";
import { summarizeIndicatorEvaluation } from "@/lib/analysis-indicators";
import {
  isSupportedPresidentialYear,
  type SupportedPresidentialYear,
} from "@/lib/api-version";
import { buildStateSocialPreview } from "@/lib/social-preview";
import { workspaceMapPreview } from "@/lib/workspace-map-preview-data";
import { homeTitle, homeDescription, pageMetadata, siteOrigin } from "@/lib/seo";
import { appSeoPolicy, appQueryPath, type SeoSearchParams } from "@/lib/seo-query-policy";
import { loadSeoAvailability } from "@/lib/seo-data";
import { stateByCode, countyByTag } from "@/lib/seo-geography";
import { listSecurityIncidentStateSummaries } from "@/lib/security-incidents";
import { workspaceTabSupportsHistoricalYear, workspaceMapModes, type WorkspaceMapMode } from "@/lib/workspace-navigation";
import { buildCountyVoteRaces } from "@/lib/county-vote-races";
import { compactWorkspaceReviewRows } from "@/lib/workspace-review-payload";

const mapModes = new Set<string>(workspaceMapModes);
const securityIncidentStateSummaries = listSecurityIncidentStateSummaries(2024);

type HomeProps = {
  searchParams?: Promise<SeoSearchParams>;
};

function parseYear(value?: string): SupportedPresidentialYear {
  const parsed = Number(value);
  return isSupportedPresidentialYear(parsed) ? parsed : 2024;
}


export async function generateMetadata({ searchParams }: HomeProps): Promise<Metadata> {
  const params = (await searchParams) ?? {};
  const year = parseYear(typeof params.year === "string" ? params.year : undefined);
  const state = typeof params.state === "string" ? stateByCode(params.state) : undefined;
  const map = await workspaceMapPreview(params);
  const preview = map ?? await buildStateSocialPreview({ state: state?.code, year });
  const image = new URL(preview.imagePath, siteOrigin);
  let policy = appSeoPolicy(params);
  if (policy.semantic && state) {
    const county = typeof params.fips === "string" ? countyByTag(`county:${params.fips}`) : undefined;
    // Metadata must not break the existing explorer if its optional SEO read fails.
    const availability = await loadSeoAvailability(state.code).catch(() => []);
    const rows = availability.filter((row) => !county || (row.level === "county" && row.jurisdictionTag === county.jurisdictionTag));
    if (!rows.length || rows.some((row) => !row.sourceLinked)) {
      policy = { path: appQueryPath(params), index: false, semantic: false };
    }
  }
  return pageMetadata({
    title: state || map ? preview.title : homeTitle,
    description: state || map ? preview.description : homeDescription,
    path: policy.path,
    socialPath: map?.sharePath,
    index: policy.index,
    // Excluded application views need no canonical; do not echo arbitrary query values into social URLs.
    canonical: policy.index,
    image: { path: image.pathname + image.search, alt: preview.imageAlt },
  });
}

export default async function Home({ searchParams }: HomeProps) {
  const rawParams = (await searchParams) ?? {};
  const params = Object.fromEntries(Object.entries(rawParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])) as Record<string, string | undefined>;
  const layoutResolution = await resolveWorkspaceLayout();
  const layoutManifestV3 = toWorkspaceLayoutManifestV3(layoutResolution.envelope.manifest);
  const layoutManifest = workspaceLayoutManifestAnyToV2(layoutResolution.envelope.manifest);
  const selectedState = (params?.state ?? "WA").slice(0, 2).toUpperCase();
  const activeTab = resolveVisibleWorkspaceTabV2(layoutManifest, params?.tab);
  const requestedYear = parseYear(params?.year);
  const selectedYear = workspaceTabSupportsHistoricalYear(activeTab) ? requestedYear : 2024;
  const workspaceSummaryYear = activeTab === "exports" ? selectedYear : 2024;
  const requestedMapMode = mapModes.has(params?.mode ?? "")
    ? params?.mode as WorkspaceMapMode
    : undefined;
  const initialMapMode = selectedYear === 2024
    || requestedMapMode === "winner" || requestedMapMode === "margin" || requestedMapMode === "volume" || requestedMapMode === "votes-3d"
    ? requestedMapMode
    : undefined;
  const initialFips = /^\d{5}$/.test(params?.fips ?? "") ? params?.fips : undefined;

  const loaded = await loadWorkspaceData(selectedState, selectedYear, activeTab).catch(error => {
    if (error instanceof PublicPageError) return error;
    throw error;
  });
  if (loaded instanceof PublicPageError) {
    return (
      <main className="app-shell">
        <section className="panel" role="alert">
          <h1>Results unavailable</h1>
          <p>{loaded.code === "incomplete_workspace_rows"
            ? "Row counts do not match the completeness report."
            : "The data changed or could not be read completely."} Reload before reviewing or downloading results.</p>
          <a href={`/?state=${encodeURIComponent(selectedState)}&year=${selectedYear}&tab=${activeTab}`}>Retry</a>
        </section>
      </main>
    );
  }
  const {
    revision, states, selected, selectedCompleteness, completenessReport, display: resultBundle, sources, coverage,
    importRuns, indicators, reviewRows, turnoutRows, historicalRows, voteMethodRows, voteMethodCount, voteMethodLayers, equipmentRows,
    securityIncidents, adminSourceStatuses, electronicIntegrityArtifacts, electronicIntegrityRequests, sourceRecordsRequests,
  } = loaded;
  const { results, summary: { totalVotes, candidateTotals } } = resultBundle;
  const availableResultFips = new Set(results.flatMap((row) => {
    const taggedFips = row.jurisdictionTag?.match(/^county:(\d{5})$/)?.[1];
    const codeFips = row.level === "county" && /^\d{5}$/.test(row.jurisdictionCode)
      ? row.jurisdictionCode
      : undefined;
    const fips = taggedFips ?? codeFips;
    return fips ? [fips] : [];
  }));
  const validatedInitialFips = initialFips && availableResultFips.has(initialFips)
    ? initialFips
    : undefined;
  const resultLevelLabel =
    results[0]?.level === "city" || results[0]?.level === "city_town" || results[0]?.level === "town"
      ? "Municipality"
      : results[0]?.level === "state"
        ? "Statewide"
        : undefined;
  const selectedStateCode = selected?.code ?? selectedState;
  const indicatorsEvaluated = Boolean(coverage?.capabilities.reviewGraphs || indicators.length || reviewRows.length);
  const indicatorEvaluation = summarizeIndicatorEvaluation(
    reviewRows.map((row) => ({ jurisdictionName: row.jurisdictionName })),
    indicators,
  );
  const displayCoverage = coverage;
  const equipmentExplorerEnabled = isEquipmentExplorerEnabled({
    catalogChannel: equipmentCatalogMetadata.channel,
    productionReady: equipmentCatalogMetadata.productionReady,
  });

  return (
    <main className="app-shell">
      {selected && layoutResolution.source !== "draft" && (
        <WorkspaceStateAnalytics
          state={selected.code}
          year={selectedYear}
          selection={params?.state === undefined ? "default" : "explicit"}
        />
      )}
      {layoutResolution.source === "draft" && (
        <aside className="layout-preview-banner" role="status">
          <span><strong>Draft layout preview</strong> Revision {layoutResolution.envelope.revisionId.slice(0, 8)} is visible only in this authenticated browser.</span>
          <form action="/admin/layout/preview/exit" method="post">
            <button type="submit">Exit preview</button>
          </form>
        </aside>
      )}
      <PageTools tourId="workspace" />

      <div className="workspace">
        <StateRail loadedCount={states.length} selectedState={selectedStateCode}>
          <StateSwitcher
            completenessReport={completenessReport}
            navigationContext={{
              fips: validatedInitialFips,
              mode: initialMapMode,
              state: selectedStateCode,
              tab: activeTab,
              year: selectedYear,
            }}
            securityIncidentStates={securityIncidentStateSummaries}
            selectedState={selectedStateCode}
            states={states}
          />
        </StateRail>

        <section className="main-panel">
          <WorkspaceTabs
            key={[selectedStateCode, selectedYear, activeTab, initialMapMode, validatedInitialFips].join(":")}
            candidateTotals={candidateTotals}
            countyVoteRaces={activeTab === "map" ? buildCountyVoteRaces(
              selectedStateCode, selectedYear, resultBundle.raceResults, resultBundle.historicalRows, reviewRows,
            ) : []}
            adminSourceStatus={adminSourceStatuses.states[0]}
            browserRCalculationsEnabled={process.env.WORKSPACE_R_CALCULATIONS_ENABLED === "true"}
            coverage={displayCoverage}
            countyLabel={resultLevelLabel ?? selected?.countyLabel ?? "County"}
            electionYear={selectedYear}
            electronicIntegrityStatus={electronicIntegrityArtifacts.states[0]}
            electronicIntegrityRequests={electronicIntegrityRequests}
            equipmentExplorerEnabled={equipmentExplorerEnabled}
            equipmentRows={equipmentRows}
            historicalRows={historicalRows}
            historicalBroadSignalWarning={indicatorEvaluation.broadSignalWarning ?? undefined}
            importRuns={importRuns}
            indicators={indicators}
            indicatorsEvaluated={indicatorsEvaluated}
            layoutManifest={layoutManifest}
            layoutManifestDigest={layoutResolution.envelope.manifestDigest}
            layoutRevisionId={layoutResolution.envelope.revisionId}
            layoutManifestV3={layoutResolution.runtimeV3Enabled ? layoutManifestV3 : undefined}
            initialFips={validatedInitialFips}
            initialMapMode={initialMapMode}
            initialTab={activeTab}
            reviewRows={compactWorkspaceReviewRows(reviewRows, activeTab)}
            results={results}
            selectedCompleteness={selectedCompleteness}
            selectedState={selected}
            selectedStateCode={selectedStateCode}
            sourceRecordsRequests={sourceRecordsRequests}
            sources={sources}
            states={states}
            totalVotes={totalVotes}
            turnoutRows={turnoutRows}
            voteMethodRows={voteMethodRows}
            voteMethodCount={voteMethodCount}
            voteMethodLayers={voteMethodLayers}
            hasSecurityRecords={selectedYear === 2024 && securityIncidentStateSummaries.some(item => item.state === selectedStateCode)}
            securityIncidents={securityIncidents}
          />

          <section aria-label="Additional workspace tools" className="workspace-supporting-tools">
            <section aria-labelledby="county-profile-jump-title" className="workspace-county-jump">
              <div className="workspace-county-jump-copy">
                <span aria-hidden className="workspace-county-jump-icon"><MapPin size={18} /></span>
                <div>
                  <div className="workspace-county-jump-heading">
                    <p className="section-label">County profiles</p>
                    <span>Separate page</span>
                  </div>
                  <h2 id="county-profile-jump-title">Open a county profile</h2>
                  <p>Search nationwide by county name or five-digit FIPS. This opens a separate county history page and does not filter the state map.</p>
                </div>
              </div>
              <GlobalCountySearch
                className="workspace-county-search"
                defaultState={selectedStateCode}
                key={"county-profile-search-" + selectedStateCode}
                label="County or FIPS"
                placeholder="Enter county name, alias, or five-digit FIPS"
              />
            </section>

            <NationalOverview report={completenessReport} year={workspaceSummaryYear} />
          </section>
        </section>
      </div>
    </main>
  );
}
