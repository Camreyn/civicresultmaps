import registry from "../../../../data/precinct-geometry-manifests.json";
import { readPublicSnapshot } from "@/lib/api";
import { countyReadiness, type CoverageSelection, type ReadinessCounty } from "@/lib/county-readiness";
import { countyDetailCoverage, publicationForRequest } from "@/lib/county-detail-links";
import { isPrecinctGeometryManifestPublished } from "@/lib/data-access";
import { listPrecinctGeometryManifestViews } from "@/lib/precinct-geography";
import { nationalComparisonYears } from "@/lib/national-county-comparison";
import { listCanonicalCountyReferences, loadNationalYearDataset } from "@/lib/national-county-comparison-data";

async function mapLinks(state: string, counties: ReadinessCounty[]) {
  const published = publicationForRequest(isPrecinctGeometryManifestPublished);
  const links = new Map<string, Awaited<ReturnType<typeof countyDetailCoverage>>>();
  try {
    const layers = listPrecinctGeometryManifestViews(registry, { state });
    await Promise.all(counties.map(async ({ ref, cells }) => {
      const history = cells.map(({ year, comparable }) => ({ year, available: comparable }));
      links.set(ref.fips, await countyDetailCoverage({ ...ref, history }, layers, published));
    }));
  } catch {
    // An unverifiable registry must not hide results or imply map access.
    links.clear();
  }
  return links;
}

export async function loadCoverage(selection: CoverageSelection, requestedPage: number) {
  const { state, from, to } = selection;
  return readPublicSnapshot(async revision => {
    // National summaries need only the chosen pair. Four-year drilldowns are
    // bounded to one state, never a complete profile read per county.
    const years = state ? nationalComparisonYears : [from, to];
    const datasets = await Promise.all(years.map(year => loadNationalYearDataset(year, state)));
    const report = countyReadiness(listCanonicalCountyReferences(), datasets, selection);
    const pageSize = 25;
    const pages = Math.max(1, Math.ceil(report.counties.length / pageSize));
    const page = Math.min(requestedPage, pages);
    const counties = report.counties.slice((page - 1) * pageSize, page * pageSize);
    const links = state ? await mapLinks(state, counties) : null;
    return { ...report, counties, page, pages, links, revision, years };
  });
}

export type CountyReport = Awaited<ReturnType<typeof loadCoverage>>;
