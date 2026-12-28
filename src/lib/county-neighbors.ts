import neighborsArtifact from "../../data/county-neighbors.json" with { type: "json" };
import { countyByTag, stateByCode, type SeoCounty } from "./seo-geography.ts";

type CountyNeighborsArtifact = {
  source: {
    authority: string;
    title: string;
    url: string;
    documentation: string;
    vintage: number;
    grain: string;
    caveat: string;
  };
  counts: {
    counties: number;
    directedLinks: number;
    pointContacts: number;
    isolated: number;
  };
  neighbors: Record<string, (string | number)[][]>;
};

const artifact: CountyNeighborsArtifact = neighborsArtifact;

export type CountyNeighbor = {
  fips: string;
  name: string;
  state: string;
  stateName: string;
  href: string;
  stateHref: string;
  sharedMeters: number;
};

export type CountyNeighborsResult = {
  county: Pick<SeoCounty, "fips" | "displayName" | "state" | "jurisdictionTag">;
  neighbors: CountyNeighbor[];
  source: CountyNeighborsArtifact["source"];
};

function resolvedCounty(fips: string) {
  return countyByTag(`county:${fips}`);
}

function neighborRecord(fips: unknown, sharedMeters: unknown): CountyNeighbor | null {
  if (typeof fips !== "string" || !/^\d{5}$/.test(fips) ||
    typeof sharedMeters !== "number" || !Number.isFinite(sharedMeters) || sharedMeters < 0) {
    return null;
  }
  const county = resolvedCounty(fips);
  const state = stateByCode(county?.state ?? "");
  if (!county || !state) {
    return null;
  }
  return {
    fips: county.fips,
    name: county.displayName,
    state: county.state,
    stateName: state.name,
    href: `/county/${county.fips}`,
    stateHref: `/states/${state.slug}`,
    sharedMeters,
  };
}

function compareNeighbors(left: CountyNeighbor, right: CountyNeighbor) {
  return right.sharedMeters - left.sharedMeters
    || left.name.localeCompare(right.name)
    || left.state.localeCompare(right.state)
    || left.fips.localeCompare(right.fips);
}

/**
 * Resolve one county's official Census adjacency rows to the canonical county
 * registry. The raw national index stays in this server-side module; callers
 * receive only the selected county's resolved neighbors.
 */
export function getCountyNeighbors(fips: string): CountyNeighborsResult | null {
  if (!/^\d{5}$/.test(fips)) {
    return null;
  }
  const county = resolvedCounty(fips);
  if (!county) {
    return null;
  }

  const neighbors = (artifact.neighbors[county.fips] ?? [])
    .map(([neighborFips, sharedMeters]) => neighborRecord(neighborFips, sharedMeters))
    .filter((neighbor): neighbor is CountyNeighbor => neighbor !== null)
    .sort(compareNeighbors);

  return {
    county: {
      fips: county.fips,
      displayName: county.displayName,
      state: county.state,
      jurisdictionTag: county.jurisdictionTag,
    },
    neighbors,
    source: artifact.source,
  };
}

// A descriptive alias for callers that prefer the lookup terminology.
export const lookupCountyNeighbors = getCountyNeighbors;
