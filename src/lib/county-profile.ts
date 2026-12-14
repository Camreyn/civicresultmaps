import {
  listIndicators,
  listResults,
  listSources,
  listVoteMethodRows,
  readPublicSnapshot,
} from "./api";
import { listAllEquipmentRows, listAllHistoricalRows, listAllTurnoutRows } from "./complete-rows";
import { findCanonicalCountyByFips } from "./county-search";
import type { CanonicalJurisdiction } from "./jurisdiction-tags";
import { buildCountyProfile, type CountyProfile } from "./county-profile-core";

export async function loadCountyProfile(fips: string): Promise<CountyProfile | null> {
  const county = findCanonicalCountyByFips(fips);
  if (!county) {
    return null;
  }

  return readPublicSnapshot(() => readCountyProfile(county));
}

async function readCountyProfile(county: CanonicalJurisdiction) {
  const state = county.state;
  const [
    currentResults,
    historical2016,
    historical2020,
    turnoutRows,
    sources2016,
    sources2020,
    sources2024,
    equipmentRows,
    voteMethodRows,
    indicators,
  ] = await Promise.all([
    listResults({ level: "county", office: "president", state, year: 2024 }),
    listAllHistoricalRows({ includeMetrics: true, state, year: 2016 }),
    listAllHistoricalRows({ includeMetrics: true, state, year: 2020 }),
    listAllTurnoutRows({ state, year: 2024 }),
    listSources({ state, year: 2016 }),
    listSources({ state, year: 2020 }),
    listSources({ state, year: 2024 }),
    listAllEquipmentRows({ state, year: 2024 }),
    listVoteMethodRows({ complete: true, state, year: 2024 }),
    listIndicators({ state, year: 2024 }),
  ]);

  return buildCountyProfile({
    county,
    currentResults,
    equipmentRows,
    historicalRows: [...historical2016, ...historical2020],
    indicators,
    sources: Array.from(new Map(
      [...sources2016, ...sources2020, ...sources2024].map((source) => [source.id, source]),
    ).values()),
    turnoutRows,
    voteMethodRows,
  });
}

export type { CountyProfile } from "./county-profile-core";
