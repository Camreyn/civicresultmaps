import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getCanonicalJurisdictionRegistry } from "./jurisdiction-tags.ts";
import { buildNationalCountyMapFeatures, type NationalCountyFeatureCollection } from "./national-county-map.ts";

export type FloridaCountyMapShape = { geoid: string; name: string; path: string };

/** Reuse existing simplified Census county geometry, not precinct/district
 * boundaries. Exact roster/name joins fail closed; no result allocation. */
export function projectFloridaCountyMapGeometry(collection: NationalCountyFeatureCollection): FloridaCountyMapShape[] {
  const roster = getCanonicalJurisdictionRegistry().jurisdictions.filter((c) => c.state === "FL");
  const names = new Map(roster.map((c) => [c.fips, c.displayName]));
  const features = collection.features.filter((f) => f.properties.STATE === "FL");
  if (names.size !== 67 || features.length !== 67 || new Set(features.map((f) => f.properties.GEOID)).size !== 67) {
    throw new Error("Florida map requires the exact 67-county geometry roster");
  }
  function checkCoordinates(value: unknown): void {
    if (!Array.isArray(value) || !value.length) throw new Error("Invalid Florida county coordinates");
    if (typeof value[0] === "number") {
      if (value.length !== 2 || !value.every(Number.isFinite) || value[0] < -88 || value[0] > -79 || value[1] < 24 || value[1] > 32) {
        throw new Error("Non-Florida or non-finite county coordinates");
      }
    } else value.forEach(checkCoordinates);
  }
  for (const feature of features) {
    if (names.get(feature.properties.GEOID) !== feature.properties.NAME ||
        !["Polygon", "MultiPolygon"].includes(feature.geometry.type)) throw new Error("Florida county identity/geometry mismatch");
    checkCoordinates(feature.geometry.coordinates);
  }
  return buildNationalCountyMapFeatures(features).map(({ fips, path }) => {
    if (!path || /NaN|Infinity/.test(path)) throw new Error("Invalid Florida county path");
    return { geoid: fips, name: names.get(fips)!, path };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadFloridaCountyMapGeometry(): Promise<FloridaCountyMapShape[]> {
  // Literal existing public asset only: no DB, source requests or private path.
  const bytes = await readFile(join(process.cwd(), "public/data/national-counties.geojson"), "utf8");
  return projectFloridaCountyMapGeometry(JSON.parse(bytes));
}
