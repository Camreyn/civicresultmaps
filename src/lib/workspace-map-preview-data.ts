import { cache } from "react";
import { listResults, readPublicSnapshot } from "./api";
import { listAllHistoricalRows, listAllReviewRows } from "./complete-rows";
import type { SupportedPresidentialYear } from "./api-version";
import { buildCountyVoteRaces } from "./county-vote-races";
import { buildWorkspaceMapPreview } from "./workspace-map-preview";
import type { SeoSearchParams } from "./seo-query-policy";

export const loadPreviewRaces = cache(async (state: string, year: SupportedPresidentialYear, comparisons = true) => readPublicSnapshot(async () => {
  const [results, history, reviews] = await Promise.all([
    listResults({ state, year, level: "county" }),
    year === 2024 ? [] : listAllHistoricalRows({ state, year, includeVerification: true }),
    comparisons ? listAllReviewRows({ state, year, includeMetrics: true }) : [],
  ]);
  return buildCountyVoteRaces(state, year, results, history, reviews);
}));

export function workspaceMapPreview(params: SeoSearchParams, strictMode = false) {
  return buildWorkspaceMapPreview(params, loadPreviewRaces, strictMode);
}
