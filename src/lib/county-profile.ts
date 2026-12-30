import { canReusePublicReads } from "@/db/read-sql";
import voteMethodInventory from "../../data/eac-2024-vote-methods/summary.json" with { type: "json" };
import {
  listIndicators,
  listResults,
  listSources,
  listVoteMethodRows,
  readPublicSnapshot,
} from "./api";
import { createPageRevisionProbe, listAllEquipmentRows, listAllHistoricalRows, listAllTurnoutRows } from "./complete-rows";
import { findCanonicalCountyByFips } from "./county-search";
import { cachedProfile, cacheVerifiedProfile, profileCacheKey } from "./county-profile-cache";
import type { CanonicalJurisdiction } from "./jurisdiction-tags";
import { buildCountyProfile, countyProfileYears, type CountyHistoryRange, type CountyProfile } from "./county-profile-core";

export async function loadCountyProfile(fips: string, range: CountyHistoryRange = "standard"): Promise<(CountyProfile & { dataRevision: string }) | null> {
  const county = findCanonicalCountyByFips(fips);
  if (!county) {
    return null;
  }

  const start = Date.now();
  const result = await readPublicSnapshot(async dataRevision => {
    const key = dataRevision.startsWith("public:") && canReusePublicReads()
      ? profileCacheKey(dataRevision, county.fips, range) : null;
    const hit = key && await cachedProfile(key);
    if (hit) return { profile: hit, dataRevision, publish: null };
    const { profile, voteMethodCount } = await readCountyProfile(county, range);
    // The CSV reader returns [] on file failure. Don't retain a missing or
    // partial file for a state that should have vote-method evidence.
    const expected = voteMethodInventory.states.find(row => row.state === county.state)?.rows ?? 0;
    return { profile, dataRevision, publish: voteMethodCount === expected ? key : null };
  });

  // Publish only after the final uncached revision check, including on misses.
  const { profile, dataRevision, publish } = result;
  if (publish) cacheVerifiedProfile(publish, profile, start);
  return { ...profile, dataRevision };
}

async function readCountyProfile(county: CanonicalJurisdiction, range: CountyHistoryRange) {
  const years = countyProfileYears(range);
  const state = county.state;
  const probe = createPageRevisionProbe();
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
    Promise.all(years.filter(year => year !== 2024).map(year => listAllHistoricalRows({ includeMetrics: true, state, year }, probe))),
    Promise.all(years.map(year => listAllTurnoutRows({ state, year }, probe))),
    Promise.all(years.map(year => listSources({ state, year }))),
    listAllEquipmentRows({ state, year: 2024 }, probe),
    listVoteMethodRows({ complete: true, state, year: 2024 }),
    listIndicators({ state, year: 2024 }),
  ]);

  const profile = buildCountyProfile({
    county,
    currentResults,
    equipmentRows,
    historicalRows: historicalByYear.flat(),
    indicators,
    sources: sourcesByYear.flat(),
    turnoutRows: turnoutByYear.flat(),
    voteMethodRows,
  }, range);
  return { profile, voteMethodCount: voteMethodRows.length };
}

export type { CountyProfile } from "./county-profile-core";
