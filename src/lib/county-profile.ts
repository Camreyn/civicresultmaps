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
import { buildCountyProfile, countyProfileYears, type CountyProfile } from "./county-profile-core";

export async function loadCountyProfile(fips: string): Promise<(CountyProfile & { dataRevision: string }) | null> {
  const county = findCanonicalCountyByFips(fips);
  if (!county) {
    return null;
  }

  return readPublicSnapshot(async dataRevision => ({ ...await readCountyProfile(county), dataRevision }));
}

async function readCountyProfile(county: CanonicalJurisdiction) {
  const state = county.state;
  const [
    currentResults,
    historical2016,
    historical2020,
    turnoutByYear,
    sourcesByYear,
    equipmentRows,
    voteMethodRows,
    indicators,
  ] = await Promise.all([
    listResults({ level: "county", office: "president", state, year: 2024 }),
    listAllHistoricalRows({ includeMetrics: true, state, year: 2016 }),
    listAllHistoricalRows({ includeMetrics: true, state, year: 2020 }),
    Promise.all(countyProfileYears.map(year => listAllTurnoutRows({ state, year }))),
    Promise.all(countyProfileYears.map(year => listSources({ state, year }))),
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
    sources: sourcesByYear.flat(),
    turnoutRows: turnoutByYear.flat(),
    voteMethodRows,
  });
}

export type { CountyProfile } from "./county-profile-core";
