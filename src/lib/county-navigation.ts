import { countyGeoidMatchesState } from "./local-geography-parent.ts";
import { countyPins } from "./county-pins.ts";
import type { ResultRow } from "./types";
import { workspaceNavigationContextFromSearchParams, workspaceNavigationHref, type WorkspaceMapMode } from "./workspace-navigation.ts";

export function resultCountyFips(row?: ResultRow) {
  if (!row || row.level !== "county") return undefined;
  // A local reporting unit can share its parent's tag. Never use its name,
  // or reinterpret an explicit non-county tag as a county code.
  const fips = row.jurisdictionTag != null
    ? /^county:(\d{5})$/.exec(row.jurisdictionTag)?.[1]
    : row.jurisdictionCode;
  return fips && /^\d{5}$/.test(fips) && countyGeoidMatchesState(row.state, fips) ? fips : undefined;
}

export function mapProfileHref(fips: string, year: number, mode: WorkspaceMapMode, race?: string) {
  const params = new URLSearchParams({ origin: "map", year: String(year), mode });
  if (mode === "votes-3d" && race) params.set("race", race);
  return `/county/${fips}?${params}`;
}

type ProfileQuery = Record<string, string | string[] | undefined>;

// Rebuild only known application routes. A bookmarked profile never needs a
// referrer, session storage or an arbitrary return URL to restore its view.
export function profileReturnLink(state: string, fips: string, query: ProfileQuery) {
  const params = new URLSearchParams();
  if (query.origin === "compare") {
    const pins = countyPins(typeof query.pins === "string" ? query.pins : undefined);
    if (pins.length) params.set("pins", pins.join(","));
    for (const key of ["direction", "from", "mapMode", "order", "page", "pageSize", "sort", "to", "q"]) {
      const value = query[key];
      if (typeof value === "string" && value.length <= 100) params.set(key, value);
    }
    // Keep national views national. Never combine a county with another state's filter.
    if (query.state === state) params.set("state", state);
    params.set("fips", fips);
    return { href: `/compare?${params}`, label: "Back to comparison" };
  }
  if (query.origin !== "map") return null;
  for (const key of ["year", "mode", "race"]) {
    const value = query[key];
    if (typeof value === "string" && value.length <= 240) params.set(key, value);
  }
  const context = workspaceNavigationContextFromSearchParams(params, { state, tab: "map", year: 2024 });
  return {
    href: workspaceNavigationHref({ ...context, fips }),
    label: `Back to ${context.year} ${context.mode === "votes-3d" ? "3D " : ""}map`,
  };
}
