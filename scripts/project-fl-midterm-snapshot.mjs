/** Pure projection of already-admitted pooled data. No IO, downloads, or writes.
 * This is not an original-source parser or permission to read a held product.
 * Supply individually admitted county objects and a reviewed exact-title kind
 * map. Deliberate allowlists prevent methods/private lineage leaking through.
 */
import { validateFloridaMidtermSnapshot } from "../src/lib/florida-midterm-snapshot.ts";

export function projectFloridaMidtermSnapshot({ releaseId, publishedAtCentral, caveats, inputs }, admittedScopes) {
  if (!Array.isArray(inputs) || inputs.length !== 7) throw new Error("Exact seven admitted pooled inputs required");
  const result = {
    schemaVersion: 1, product: "florida_midterm_report_snapshot", electionDate: "2026-11-03", state: "FL",
    releaseId, publishedAtCentral, caveats,
    counties: inputs.map(({ metadata, pooled, contestKinds }) => {
      if (pooled.geoid !== metadata.geoid || pooled.name !== metadata.name ||
          !Array.isArray(pooled.contests) || !contestKinds || typeof contestKinds !== "object") {
        throw new Error("Pooled input/metadata binding mismatch");
      }
      if (Object.keys(contestKinds).length !== pooled.contests.length) throw new Error("Exact reviewed kind crosswalk required");
      return {
        geoid: metadata.geoid, name: metadata.name, scopeId: metadata.scopeId,
        authority: metadata.authority, sourceUrl: metadata.sourceUrl,
        sourceEdition: metadata.sourceEdition, certification: metadata.certification, caveats: metadata.caveats,
        contests: pooled.contests.map((contest) => {
          if (!Object.hasOwn(contestKinds, contest.sourceTitle)) throw new Error("Unreviewed contest title/kind");
          return {
            publisherId: contest.publisherId, title: contest.sourceTitle, kind: contestKinds[contest.sourceTitle],
            reportingArea: contest.reportingGrain,
            publishedTotal: contest.reportedTotal,
            publishedTotalBasis: contest.reportedTotalBasis,
            choices: contest.choices.map((choice) => ({
              name: choice.name, party: choice.party,
              votes: choice.votes,
              // Status is mandatory reviewed input, never inferred from a blank,
              // dash, setup placeholder, or absent source field.
              valueStatus: choice.valueStatus,
              coverageRole: choice.coverageRole,
              coverageNote: choice.coverageNote,
            })),
          };
        }),
      };
    }),
  };
  return validateFloridaMidtermSnapshot(result, admittedScopes);
}
