import type { CountyProfile } from "./county-profile-core";
import { isValidLocalGeographyParentId, localDetailElectionDates } from "./local-geography-parent.ts";
import type { PrecinctGeometryManifestView } from "./precinct-geography";
import { guardedLocalGeographyLevel } from "./precinct-result-publication.ts";
import { workspaceNavigationHref } from "./workspace-navigation.ts";

// The workspace performs the actual per-parent delivery and result checks.
// Neither a retained artifact nor a local rehearsal establishes public access.
export async function countyDetailCoverage(
  { state, fips, history }: Pick<CountyProfile, "state" | "fips"> & {
    history: Array<Pick<CountyProfile["history"][number], "year" | "available">>;
  },
  manifests: PrecinctGeometryManifestView[],
  published: (manifest: PrecinctGeometryManifestView) => Promise<boolean>,
) {
  return Promise.all(history.map(async ({ year, available }) => {
    const unavailable = (reason: string) => ({ year, href: null, reason });
    if (!available) return unavailable("No comparable county result for this election.");
    const level = guardedLocalGeographyLevel(state, year);
    if (!level) return unavailable("No reviewed local map for this election.");
    if (!isValidLocalGeographyParentId({ state, geographyLevel: level, parentGeoid: fips })) {
      return unavailable("Local results do not use this county as a reporting parent.");
    }
    const matches = manifests.filter(m => m.eligible && m.state === state && m.geography.level === level
      && m.election.date === localDetailElectionDates[year]);
    const [manifest] = matches;
    if (matches.length > 1) return unavailable("More than one local layer matches this election.");
    if (!manifest || manifest.geography.parentLevel !== "county"
      || manifest.election.year !== year || manifest.election.type !== "general"
      || manifest.election.office !== "president" || manifest.delivery?.format !== "parent_scoped_geojson") {
      return unavailable("No matching reviewed county layer for this election.");
    }
    try {
      if (!await published(manifest)) return unavailable("The matching layer is not published.");
    } catch {
      return unavailable("Publication could not be verified.");
    }
    return {
      year,
      label: level === "vtd" ? "VTD" : level === "local_reporting_unit" ? "local reporting unit" : "precinct",
      boundaryVintage: manifest.geography.boundaryVintage,
      href: workspaceNavigationHref({ state, year, tab: "map", fips }) + "#local-detail",
    };
  }));
}

// Many county links may use one release. Keep this cache local to the
// current snapshot, including failed checks (never fall back to a prior year).
export function publicationForRequest(check: Parameters<typeof countyDetailCoverage>[2]) {
  const pending = new Map<string, Promise<boolean>>();
  return (layer: PrecinctGeometryManifestView) => {
    const result = pending.get(layer.id) ?? check(layer);
    pending.set(layer.id, result);
    return result;
  };
}
