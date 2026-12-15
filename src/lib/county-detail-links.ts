import type { CountyProfile } from "./county-profile-core";
import { isValidLocalGeographyParentId, localDetailElectionDates } from "./local-geography-parent.ts";
import type { PrecinctGeometryManifestView } from "./precinct-geography";
import { guardedLocalGeographyLevel } from "./precinct-result-publication.ts";
import { workspaceNavigationHref } from "./workspace-navigation.ts";

// The workspace performs the actual per-parent delivery and result checks.
// Neither a retained artifact nor a local rehearsal establishes public access.
export async function countyDetailLinks(
  { state, fips, history }: Pick<CountyProfile, "state" | "fips" | "history">,
  manifests: PrecinctGeometryManifestView[],
  published: (manifest: PrecinctGeometryManifestView) => Promise<boolean>,
) {
  const links = await Promise.all(history.map(async ({ year, available }) => {
    const level = guardedLocalGeographyLevel(state, year) ?? "precinct";
    if (!available || !isValidLocalGeographyParentId({ state, geographyLevel: level, parentGeoid: fips })) return null;
    const matches = manifests.filter(m => m.eligible && m.state === state && m.geography.level === level
      && m.election.date === localDetailElectionDates[year]);
    const [manifest] = matches;
    if (matches.length !== 1 || manifest.geography.parentLevel !== "county"
      || manifest.election.year !== year || manifest.election.type !== "general"
      || manifest.election.office !== "president" || manifest.delivery?.format !== "parent_scoped_geojson"
      || !await published(manifest)) return null;
    const label = level === "vtd" ? "VTD" : level === "local_reporting_unit" ? "local reporting unit" : "precinct";
    return {
      year, label,
      href: workspaceNavigationHref({ state, year, tab: "map", fips }) + "#local-detail",
    };
  }));
  return links.filter(link => link !== null);
}
