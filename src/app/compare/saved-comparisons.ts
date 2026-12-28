import { supportedPresidentialYears } from "../../lib/api-version.ts";
import { countyPins } from "../../lib/county-pins.ts";
import { usStateOptions } from "../../lib/us-states.ts";

export const storageKey = "crm:county-comparisons:v1";
export const maxSaved = 20;
export const nameLimit = 64;
export type SavedComparison = { name: string; query: string; revision: string };

function inRange(raw: string | null, min: number, max: number) {
  const value = Number(raw);
  return Number.isInteger(value) && String(value) === raw && value >= min && value <= max;
}

// A bookmark contains only Compare's public selection, never a destination URL,
// copied results or a name in the query. Reject duplicate and unknown fields.
function validView(query: string) {
  if (query.length > 1500) return false;
  const p = new URLSearchParams(query);
  const keys = ["direction", "from", "to", "sort", "order", "page", "pageSize", "state", "q", "pins", "fips", "mapMode"];
  const from = p.get("from"), to = p.get("to");
  const pins = p.get("pins");
  const years = supportedPresidentialYears.map(String);
  return p.toString() === query && [...p.keys()].every(key => keys.includes(key) && p.getAll(key).length === 1) &&
    years.includes(from ?? "") && years.includes(to ?? "") && Number(from) < Number(to) &&
    ["all", "blue_to_red", "red_to_blue", "no_flip"].includes(p.get("direction") ?? "") &&
    ["flip", "swing"].includes(p.get("mapMode") ?? "flip") &&
    ["asc", "desc"].includes(p.get("order") ?? "") &&
    ["county", "state", "direction", "swing", "fromTotal", "toTotal", "voteChange", "confidence"].includes(p.get("sort") ?? "") &&
    inRange(p.get("page"), 1, 10000) && inRange(p.get("pageSize"), 25, 100) &&
    (!p.has("state") || usStateOptions.some(([code]) => code === p.get("state"))) &&
    (!p.has("q") || (p.get("q")?.length ?? 0) <= 100) &&
    (!p.has("fips") || /^\d{5}$/.test(p.get("fips") ?? "")) &&
    (pins === null || (!!pins && countyPins(pins).join(",") === pins));
}

// Do not erase an unreadable collection on the next save.
export function readSaved(raw: string | null): SavedComparison[] | null {
  if (raw === null) return [];
  if (raw.length > 50_000) return null;
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list) || list.length > maxSaved) return null;
    const saved: SavedComparison[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object" || Object.keys(item).length !== 3) return null;
      const { name, query, revision } = item;
      if (typeof name !== "string" || !name.trim() || name !== name.trim() || name.length > nameLimit ||
          typeof query !== "string" || !validView(query) ||
          typeof revision !== "string" || !revision.trim() || revision.length > 120 ||
          saved.some(row => row.query === query || row.name.toLowerCase() === name.toLowerCase())) return null;
      saved.push({ name, query, revision });
    }
    return saved;
  } catch {
    return null;
  }
}
