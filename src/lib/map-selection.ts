import { resultCountyFips } from "./county-navigation.ts";
import { normalizeName } from "./map-name.ts";
import type { ResultRow } from "./types";

export type MapSelection = { name: string; tag?: string | null };

export function activeMapSelection<T>(
  pinned: T | null,
  preview: T | null,
  fallback: T | null = null,
): T | null {
  return pinned ?? preview ?? fallback;
}

// A unique county ID wins over the display label. Do not fall through to a
// similarly named county if the boundary identifies a different geography.
export function mapResultIndex(rows: ResultRow[]) {
  const byCounty = new Map<string, ResultRow | undefined>();
  const byName = new Map<string, ResultRow | undefined>();
  for (const row of rows) {
    const name = normalizeName(row.jurisdictionName);
    byName.set(name, byName.has(name) ? undefined : row);
    const fips = resultCountyFips(row);
    if (fips) {
      const tag = `county:${fips}`;
      byCounty.set(tag, byCounty.has(tag) ? undefined : row);
    }
  }
  return ({ name, tag }: MapSelection) => {
    if (tag && byCounty.size) return byCounty.get(tag);
    const row = byName.get(normalizeName(name));
    const fips = resultCountyFips(row);
    return fips ? byCounty.get(`county:${fips}`) : row;
  };
}

export function boundaryKeyIndex(key: string, index: number, count: number) {
  if (count < 1) return null;
  switch (key) {
    case "Home": return 0;
    case "End": return count - 1;
    case "ArrowUp":
    case "ArrowLeft": return (index + count - 1) % count;
    case "ArrowDown":
    case "ArrowRight": return (index + 1) % count;
    default: return null;
  }
}
