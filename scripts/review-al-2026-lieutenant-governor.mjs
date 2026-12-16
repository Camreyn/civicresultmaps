import { pathToFileURL } from "node:url";
import { lieutenantGovernor } from "./lib/al-2026-statewide-sources.mjs";
import { compareStatewide, reviewStatewide, runReview } from "./lib/al-2026-statewide-review.mjs";

export const compareLieutenantGovernor = compareStatewide.bind(null, lieutenantGovernor);
export const reviewLieutenantGovernor = reviewStatewide.bind(null, lieutenantGovernor);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runReview(reviewLieutenantGovernor);
}
