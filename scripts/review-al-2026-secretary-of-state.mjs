import { pathToFileURL } from "node:url";
import { secretaryOfState } from "./lib/al-2026-statewide-sources.mjs";
import { compareStatewide, reviewStatewide, runReview } from "./lib/al-2026-statewide-review.mjs";

export const compareSecretaryOfState = compareStatewide.bind(null, secretaryOfState);
export const reviewSecretaryOfState = reviewStatewide.bind(null, secretaryOfState);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runReview(reviewSecretaryOfState, { withTranscription: true });
}
