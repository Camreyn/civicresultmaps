import { pathToFileURL } from "node:url";
import { stateAuditor } from "./lib/al-2026-statewide-sources.mjs";
import { compareStatewide, reviewStatewide, runReview } from "./lib/al-2026-statewide-review.mjs";

export const compareStateAuditor = compareStatewide.bind(null, stateAuditor);
export const reviewStateAuditor = reviewStatewide.bind(null, stateAuditor);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runReview(reviewStateAuditor, { withTranscription: true });
}
