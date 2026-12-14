import { listCompletenessReport, listResults, listStates } from "./api";
import { loadPresidentialDisplay } from "./election-data";
import type { CompletenessSummary, ResultRow } from "./types";

export const socialPreviewYear = 2024;
export const socialPreviewSiteUrl = "https://www.civicresultmaps.org";
export const socialPreviewImageVersion = "map-v8";
export const socialPreviewCaveat =
  "Advisory indicators mark source-reconciliation checks, not findings of fraud or misconduct.";

type PreviewMetric = {
  label: string;
  value: string;
};

export type StateSocialPreview = {
  nationalReport: CompletenessSummary[];
  mapRows: ResultRow[];
  advisoryCaveat: string;
  description: string;
  imageAlt: string;
  imagePath: string;
  metrics: PreviewMetric[];
  socialUrlPath: string;
  stateCode: string;
  stateName: string;
  title: string;
  urlPath: string;
  year: number;
};

function formatNumber(value: number) {
  return value.toLocaleString("en-US");
}

function metric(label: string, value: number): PreviewMetric {
  return { label, value: formatNumber(value) };
}

export async function buildStateSocialPreview(input: {
  state?: string;
  year?: number;
}): Promise<StateSocialPreview> {
  const stateCode = (input.state ?? "").slice(0, 2).toUpperCase();
  const year = input.year ?? socialPreviewYear;
  const [states, completenessReport, display] = await Promise.all([
    listStates(),
    listCompletenessReport({ year }),
    stateCode && stateCode !== "US" ? loadPresidentialDisplay({ state: stateCode, year }, listResults) : null,
  ]);
  const selectedState = states.find((state) => state.code === stateCode);
  const completeness = completenessReport.find((state) => state.state === stateCode);

  if (!selectedState || !display) {
    return {
      mapRows: [],
      nationalReport: completenessReport,
      advisoryCaveat: socialPreviewCaveat,
      description:
        "Explore official election result maps, source provenance, turnout context, historical baselines, and advisory review indicators.",
      imageAlt: "Civic Result Maps national election data overview",
      imagePath: `${socialPreviewSiteUrl}/api/social-card?year=${year}&v=${socialPreviewImageVersion}`,
      metrics: [
        metric("Loaded states", completenessReport.length),
        metric("Map-ready states", completenessReport.filter((state) => state.capabilities.map).length),
        metric("Source records", completenessReport.reduce((sum, state) => sum + state.sourceCount, 0)),
        metric("Advisory flags", completenessReport.reduce((sum, state) => sum + state.indicatorCount, 0)),
      ],
      socialUrlPath: `/?share=${socialPreviewImageVersion}`,
      stateCode: "US",
      stateName: "Civic Result Maps",
      title: "Civic Result Maps",
      urlPath: "/",
      year,
    };
  }

  const { results: mapRows, summary: { totalVotes, loadedJurisdictions: resultJurisdictions } } = display;
  const resultRows = mapRows.length;
  const sourceCount = completeness?.sourceCount ?? 0;
  const reviewRowCount = completeness?.reviewRowCount ?? 0;
  const turnoutRowCount = completeness?.turnoutRowCount ?? 0;
  const historicalRowCount = completeness?.historicalRowCount ?? 0;
  const indicatorCount = completeness?.indicatorCount ?? 0;
  const flaggedAreas = completeness?.flaggedAreas ?? completeness?.flaggedJurisdictions ?? 0;

  const descriptionParts = [
    `${formatNumber(resultRows)} result rows`,
    `${formatNumber(resultJurisdictions)} jurisdictions`,
    `${formatNumber(sourceCount)} source records`,
    `${formatNumber(indicatorCount)} advisory indicators`,
  ];

  return {
    mapRows,
    nationalReport: [],
    advisoryCaveat: socialPreviewCaveat,
    description: `${selectedState.name} ${year} president data: ${descriptionParts.join(", ")}. ${socialPreviewCaveat}`,
    imageAlt: `${selectedState.name} ${year} election data from Civic Result Maps`,
    imagePath: `${socialPreviewSiteUrl}/api/social-card?state=${stateCode}&year=${year}&v=${socialPreviewImageVersion}`,
    metrics: [
      metric("Total votes", totalVotes),
      metric("Result rows", resultRows),
      metric("Sources", sourceCount),
      metric("Review rows", reviewRowCount),
      metric("Turnout rows", turnoutRowCount),
      metric("Historical rows", historicalRowCount),
      metric("Advisory flags", indicatorCount),
      metric("Flagged areas", flaggedAreas),
    ],
    socialUrlPath: `/?state=${stateCode}&share=${socialPreviewImageVersion}`,
    stateCode,
    stateName: selectedState.name,
    title: `${selectedState.name} ${year} President Data`,
    urlPath: `/?state=${stateCode}`,
    year,
  };
}
