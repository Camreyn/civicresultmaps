import { z } from "zod";
import { reconcileSnapshot, resultSnapshot } from "./midterm-results.ts";
import { usStateOptions } from "./us-states.ts";

export const midtermEvent = { id: "2026-11-03-general", date: "2026-11-03", year: 2026, type: "general" } as const;
export const midtermReleasePath = "/api/v1/elections/2026/releases";
export const statusDescriptions = {
  preliminary: "An early report. The source may still be adding results.",
  unofficial: "The authority reports results that have not been certified.",
  certified: "The authority explicitly documents certification for this contest and reporting scope.",
  corrected: "A revision replaces an earlier release and explains what changed. Its certification is shown separately.",
} as const;

export const releaseId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,119}$/);
const text = z.string().trim().min(1).max(500);
const timestamp = z.string().datetime({ precision: 3 });
const publicUrl = z.string().url().refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.hash && !url.search;
  } catch {
    return false;
  }
}, "Expected a public HTTPS source link without credentials, query parameters or fragments");

// Never serialize private recorder manifests, staging paths or ETL audit data.
const sourceRevision = z.object({
  sourceId: releaseId,
  authority: text,
  sourceUrl: publicUrl,
  sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
  retrievedAt: timestamp,
  sourceUpdatedAt: timestamp.nullable(),
  parser: text,
}).strict();

const releaseSchema = z.object({
  id: releaseId,
  state: z.string().refine(value => usStateOptions.some(([code]) => code === value)),
  contestId: text,
  contestTitle: text,
  reportingGrain: z.enum(["state", "district", "county", "county_district", "county_equivalent", "locality"]),
  certificationStatus: z.enum(["preliminary", "unofficial", "certified"]),
  statusSourceUrl: publicUrl,
  certificationEvidenceUrl: publicUrl.nullable(),
  statusCheckedAt: timestamp,
  publishedAt: timestamp,
  supersedes: releaseId.nullable(),
  correctionNote: text.nullable(),
  coverageNote: text,
  sourceRevisions: z.array(sourceRevision).min(1),
  results: resultSnapshot.extend({
    approvalEvidenceUrl: publicUrl,
    approvedAt: timestamp,
  }).optional(),
  publicationEligible: z.literal(true),
}).strict();

type Release = z.infer<typeof releaseSchema>;
const catalogSchema = z.object({
  eventId: z.literal(midtermEvent.id),
  releases: z.array(releaseSchema),
}).strict();

// Validate the full history before filtering it. A broken chain must never
// cause an older version to be silently presented as the latest one.
export function readMidtermReleases(input: unknown) {
  const { releases } = catalogSchema.parse(input);
  const ids = new Set<string>();
  const heads = new Map<string, Release>();
  let resultScope: string | undefined;
  for (const release of releases) {
    if (ids.has(release.id)) throw new Error("Duplicate 2026 release identifier");
    ids.add(release.id);
    if ((release.certificationStatus === "certified") !== Boolean(release.certificationEvidenceUrl)) {
      throw new Error("Certification requires explicit evidence for this release only");
    }
    const scope = JSON.stringify([release.state, release.contestId, release.reportingGrain]);
    const { results } = release;
    if (results) {
      if (resultScope && scope !== resultScope) throw new Error("Only one result scope is enabled for the pilot");
      resultScope = scope;
      const source = release.sourceRevisions.find(item => item.sourceId === results.sourceId);
      if (results.releaseId !== release.id || source?.sourceSha256 !== results.sourceSha256) {
        throw new Error("Results must reference this exact release and source revision");
      }
      if (results.approvedAt < source.retrievedAt || results.approvedAt < release.statusCheckedAt ||
          results.approvedAt > release.publishedAt) {
        throw new Error("Result approval must follow source and status review and precede publication");
      }
      reconcileSnapshot(results);
    }
    const previous = heads.get(scope);
    if (release.supersedes !== (previous?.id ?? null)) throw new Error("Expected the previous release in this scope");
    if (release.correctionNote && !previous) throw new Error("A correction needs a preceding release");
    if (previous?.certificationStatus === "certified" && release.certificationStatus !== "certified" && !release.correctionNote) {
      throw new Error("Replacing a certified status requires a documented correction");
    }
    if (previous && release.publishedAt <= previous.publishedAt) throw new Error("Release timestamps must advance");
    if (release.statusCheckedAt > release.publishedAt ||
        (previous && release.statusCheckedAt < previous.statusCheckedAt)) {
      throw new Error("Status check is out of sequence");
    }
    const sources = new Set<string>();
    for (const source of release.sourceRevisions) {
      if (sources.has(source.sourceId)) throw new Error("Duplicate source in one release");
      sources.add(source.sourceId);
      if (source.retrievedAt > release.publishedAt || (source.sourceUpdatedAt && source.sourceUpdatedAt > source.retrievedAt)) {
        throw new Error("Source revision timestamps are out of sequence");
      }
    }
    heads.set(scope, release);
  }
  // Never derive certification from recency, vote totals, source authority,
  // download success or the status of the release being corrected.
  return releases.map(release => ({
    ...release,
    resultStatus: release.correctionNote ? "corrected" as const : release.certificationStatus,
  }));
}

export type MidtermRelease = ReturnType<typeof readMidtermReleases>[number];

export function latestMidtermReleases(releases: MidtermRelease[]) {
  const replaced = new Set(releases.map(release => release.supersedes));
  return releases.filter(release => !replaced.has(release.id));
}
