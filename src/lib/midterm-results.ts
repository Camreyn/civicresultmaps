import { z } from "zod";
import type { MidtermRelease } from "./midterm-releases.ts";

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,119}$/);
const label = z.string().trim().min(1).max(180);
const count = z.number().int().nonnegative().safe();

// A single reviewed export supplies the rows AND independent contest totals.
// The enclosing release owns the state, contest, grain, status and evidence.
export const contestCounts = z.object({
  expectedUnits: count.min(1),
  totalVotes: count,
  choices: z.array(z.object({ id, label, votes: count }).strict()).min(1),
  units: z.array(z.object({
    id, label, totalVotes: count,
    counts: z.array(z.object({ choiceId: id, votes: count }).strict()).min(1),
  }).strict()).min(1),
}).strict();

// Local review can reconcile the arithmetic without creating an approved release.
export const resultSnapshot = contestCounts.extend({
  releaseId: id,
  sourceId: id,
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
  publicationApproved: z.literal(true),
});

type Snapshot = z.infer<typeof contestCounts>;

export function reconcileSnapshot(snapshot: Snapshot) {
  const totals = new Map(snapshot.choices.map(choice => [choice.id, 0]));
  const units = new Set<string>();
  if (totals.size !== snapshot.choices.length) throw new Error("Duplicate contest choice");
  if (snapshot.units.length > snapshot.expectedUnits) throw new Error("Too many reporting units");
  let sum = 0;
  for (const unit of snapshot.units) {
    if (units.has(unit.id)) throw new Error("Duplicate reporting unit");
    units.add(unit.id);
    const seen = new Set<string>();
    let subtotal = 0;
    for (const { choiceId, votes } of unit.counts) {
      const previous = totals.get(choiceId);
      if (previous === undefined || seen.has(choiceId)) throw new Error("Unknown or duplicate choice");
      seen.add(choiceId);
      totals.set(choiceId, previous + votes);
      subtotal += votes;
    }
    if (seen.size !== totals.size) throw new Error("Missing choice; report zero explicitly");
    if (subtotal !== unit.totalVotes) throw new Error("Reporting unit total does not reconcile");
    sum += subtotal;
  }
  if (sum !== snapshot.totalVotes || snapshot.choices.some(choice => totals.get(choice.id) !== choice.votes)) {
    throw new Error("Contest totals do not reconcile");
  }
}

type Named = { id: string; label: string };
function sameRoster(left: Named[], right: Named[]) {
  const names = new Map(right.map(item => [item.id, item.label]));
  return left.length === right.length && left.every(item => names.get(item.id) === item.label);
}

export function comparisonBlocker(current: Snapshot, previous: Snapshot) {
  if (current.expectedUnits !== previous.expectedUnits || !sameRoster(current.units, previous.units)) {
    return "Reporting coverage changed. Vote changes are not comparable.";
  }
  if (!sameRoster(current.choices, previous.choices)) {
    return "Contest choices changed. Vote changes are not comparable.";
  }
  return null;
}

// Never skip a metadata-only predecessor or substitute the most recent release
// with counts. Both reports remain individually readable if coverage changed.
export function priorResults(release: MidtermRelease, prior?: MidtermRelease) {
  const current = release.results;
  if (!current || !release.supersedes) return { reason: "No previous report for comparison." };
  if (!prior || release.supersedes !== prior.id || prior.state !== release.state ||
      prior.contestId !== release.contestId || prior.reportingGrain !== release.reportingGrain) {
    return { reason: "No matching predecessor for this contest and reporting level." };
  }
  const previous = prior.results;
  if (!previous) return { reason: "The previous release has no published vote counts." };
  const reason = comparisonBlocker(current, previous);
  return reason ? { reason } : { previous };
}
