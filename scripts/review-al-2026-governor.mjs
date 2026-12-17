import { pathToFileURL } from "node:url";
import { governor } from "./lib/al-2026-statewide-sources.mjs";
import { compareStatewide, reviewStatewide, runReview } from "./lib/al-2026-statewide-review.mjs";

export const compareGovernor = compareStatewide.bind(null, governor);
export const reviewGovernor = reviewStatewide.bind(null, governor);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runReview(reviewGovernor);
}
