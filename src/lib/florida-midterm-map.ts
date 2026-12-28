import type { FloridaMidtermSnapshot, SnapshotChoice, SnapshotContest } from "./florida-midterm-snapshot.ts";

// Exact, reviewed statewide-office titles only. Local/district contests cannot
// become a county choropleth through a substring match or a synthetic total.
export const floridaMidtermMapRaces = [
  { id: "us-senate", label: "U.S. Senate", titles: ["United States Senator"] },
  { id: "governor", label: "Governor and lieutenant governor", titles: ["Governor and Lieutenant Governor", "Governor & Lt Governor"] },
  { id: "attorney-general", label: "Attorney general", titles: ["Attorney General"] },
  { id: "chief-financial-officer", label: "Chief financial officer", titles: ["Chief Financial Officer"] },
  { id: "agriculture", label: "Commissioner of agriculture", titles: ["Commissioner of Agriculture"] },
] as const;
export type FloridaMapRaceId = (typeof floridaMidtermMapRaces)[number]["id"];
export type FloridaMapCounty = {
  geoid: string; name: string; authority: string; sourceUrl: string;
  sourceEdition: string; certification: string; caveats: string[];
  contests: Array<{ raceId: FloridaMapRaceId; contest: SnapshotContest }>;
};
export type SnapshotLead = {
  tone: "rep" | "dem" | "other" | "tie" | "incomplete";
  label: string;
  choice: SnapshotChoice | null;
};

/** Largest reported operative entry, NOT a winner call or completion claim.
 * Missing/suppressed entries, zero-only reports and noncounting entries cannot
 * produce a leading candidate. Party is never inferred from a person's name.
 */
export function snapshotMapLead(contest: SnapshotContest): SnapshotLead {
  const choices = contest.choices.filter((c) => c.coverageRole === "operative");
  if (!choices.length || choices.some((c) => c.valueStatus !== "reported" || c.votes === null ||
      !Number.isSafeInteger(c.votes) || c.votes < 0)) {
    return { tone: "incomplete", label: "Incomplete reported values; no leading entry inferred", choice: null };
  }
  const maximum = Math.max(...choices.map((c) => c.votes!));
  if (maximum === 0) return { tone: "incomplete", label: "Zero-only report; no leading entry inferred", choice: null };
  const leaders = choices.filter((c) => c.votes === maximum);
  if (leaders.length !== 1) return { tone: "tie", label: "Tie for largest reported entry", choice: null };
  const choice = leaders[0];
  const tone = choice.party === "REP" ? "rep" : choice.party === "DEM" ? "dem" : "other";
  return { tone, label: `Largest reported entry: ${choice.name}`, choice };
}

/** Only the previously admitted public derivative is projected here. */
export function buildFloridaMidtermMapCounties(release: FloridaMidtermSnapshot): FloridaMapCounty[] {
  return release.counties.map((county) => ({
    geoid: county.geoid, name: county.name, authority: county.authority,
    sourceUrl: county.sourceUrl, sourceEdition: county.sourceEdition, certification: county.certification, caveats: county.caveats,
    contests: floridaMidtermMapRaces.map((race) => {
      const matches = county.contests.filter((c) => c.kind === "office" && (race.titles as readonly string[]).includes(c.title));
      if (matches.length !== 1) throw new Error(`Map requires one exact ${race.id} contest in ${county.geoid}`);
      return { raceId: race.id, contest: matches[0] };
    }),
  }));
}
