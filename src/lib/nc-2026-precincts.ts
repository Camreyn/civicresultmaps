import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { precinctReviewEnabled } from "./nc-2026-precinct-access.ts";
export { precinctAccess } from "./nc-2026-precinct-access.ts";

export const ncPrecinctRevision = "0e4e3eab2c2a5527d7196a3a18340e205b7dbb85379401353dd4c38b69f47230";
const folder = path.join(process.cwd(), ".etl", "county-review", "nc-site-county-edition");
type Vector = [number, number, number, number, number];
type Choice = { choice: string; party: string; values: Vector };
type PublishedContest = {
  title: string; voteFor: number; choices: Record<string, Choice>;
  units: Record<string, Record<string, Vector>>; notes: string[];
};
type CountyShard = {
  geoid: string; name: string; submitted: string; source: string; detailSource: string;
  units: Record<string, "Y" | "N">; contests: Record<string, PublishedContest>;
  viewBox: string; paths: Record<string, string>;
};
type Index = { counties: Array<{ geoid: string; name: string; sha256: string }> };
export type PrecinctQuery = { county?: string; contest?: string; unit?: string };

// Both the index and each county shard are content-bound. Never read a request-selected path.
// Only the independently reviewed local edition may be read; it is not part of the app build.
async function verified<T>(filename: string, sha256: string): Promise<T | null> {
  const bytes = await readFile(path.join(folder, filename)).catch((error: NodeJS.ErrnoException) => {
    // The private edition is intentionally absent in a normal checkout.
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!bytes) return null;
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw new Error("Precinct edition integrity check failed");
  return JSON.parse(bytes.toString("utf8")) as T;
}

export async function loadPrecinctView(q: PrecinctQuery) {
  if (!precinctReviewEnabled()) return null;
  if ((q.county !== undefined && !/^37\d{3}$/.test(q.county)) ||
      (q.contest !== undefined && (!q.county || !/^\d{1,12}$/.test(q.contest))) ||
      (q.unit !== undefined && (!q.contest || !q.unit || q.unit.length > 120))) return null;
  const index = await verified<Index>("index.json", ncPrecinctRevision);
  if (!index) return null;
  const entry = q.county === undefined ? index.counties[0] : index.counties.find(c => c.geoid === q.county);
  if (!entry) return null;
  const shard = await verified<CountyShard>(entry.geoid + ".json", entry.sha256);
  if (!shard || shard.geoid !== entry.geoid) return null;
  const contests = Object.entries(shard.contests).map(([id, c]) => ({ id, title: c.title }))
    .sort((a, b) => a.title.localeCompare(b.title, "en-US"));
  const id = q.contest ?? contests.find(c => c.title === "US SENATE")?.id ?? contests[0]?.id;
  if (!id || !Object.hasOwn(shard.contests, id)) return null;
  const contest = shard.contests[id];
  const units = Object.keys(contest.units).sort().map(u => ({
    id: u, kind: shard.units[u], map: shard.units[u] === "Y" && Object.hasOwn(shard.paths, u),
  }));
  const unit = q.unit === undefined ? null : units.find(u => u.id === q.unit);
  if (unit === undefined) return null;
  const rows = unit ? Object.entries(contest.units[unit.id]).map(([ordinal, values]) => ({
    ...contest.choices[ordinal], ordinal: Number(ordinal), values,
  })) : Object.entries(contest.choices).map(([ordinal, c]) => ({ ...c, ordinal: Number(ordinal) }));
  const notes = [...contest.notes];
  if (unit?.kind === "N") notes.push("This administrative unit is reported separately; no votes are allocated to precinct shapes.");
  if (entry.geoid === "37089" && unit?.id === "CV") notes.push("Carolina Village is a satellite reporting location within Hendersonville 2. It has no separate map shape; its votes are not added to Hendersonville 2.");
  if (entry.geoid === "37035" && !unit) notes.push("The separate Catawba canvass lists an additional unfilled Hickory school board office. Neither NCSBE product supplies candidate results for that office.");
  return {
    revision: ncPrecinctRevision, election: "2026-11-03", edition: "2026-11-21", stateCertified: false,
    counties: index.counties.map(({geoid,name}) => ({geoid,name})),
    county: {geoid: entry.geoid,name: shard.name,submitted: shard.submitted,source: shard.source,detailSource: shard.detailSource},
    contests, contest: {id,title: contest.title,voteFor: contest.voteFor,notes}, units, unit, rows,
    map: {viewBox: shard.viewBox,paths: units.filter(u => u.map).map(u => ({id:u.id,d:shard.paths[u.id]}))},
  };
}
