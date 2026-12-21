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
import { buildCountyProfile, countyProfileYears, type CountyHistoryRange, type CountyProfile } from "./county-profile-core";

export async function loadCountyProfile(fips: string, range: CountyHistoryRange = "standard"): Promise<(CountyProfile & { dataRevision: string }) | null> {
  const county = findCanonicalCountyByFips(fips);
  if (!county) {
    return null;
  }

  return readPublicSnapshot(async dataRevision => ({ ...await readCountyProfile(county, range), dataRevision }));
}

async function readCountyProfile(county: CanonicalJurisdiction, range: CountyHistoryRange) {
  const years = countyProfileYears(range);
  const state = county.state;
  const [
    currentResults,
    historicalByYear,
    turnoutByYear,
    sourcesByYear,
    equipmentRows,
    voteMethodRows,
    indicators,
  ] = await Promise.all([
    listResults({ level: "county", office: "president", state, year: 2024 }),
    Promise.all(years.filter(year => year !== 2024).map(year => listAllHistoricalRows({ includeMetrics: true, state, year }))),
    Promise.all(years.map(year => listAllTurnoutRows({ state, year }))),
    Promise.all(years.map(year => listSources({ state, year }))),
    listAllEquipmentRows({ state, year: 2024 }),
    listVoteMethodRows({ complete: true, state, year: 2024 }),
    listIndicators({ state, year: 2024 }),
  ]);

  return buildCountyProfile({
    county,
    currentResults,
    equipmentRows,
    historicalRows: historicalByYear.flat(),
    indicators,
    sources: sourcesByYear.flat(),
    turnoutRows: turnoutByYear.flat(),
    voteMethodRows,
  }, range);
}

export type { CountyProfile } from "./county-profile-core";
