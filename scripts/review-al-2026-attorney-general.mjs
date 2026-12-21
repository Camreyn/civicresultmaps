import { pathToFileURL } from "node:url";
import { attorneyGeneral } from "./lib/al-2026-statewide-sources.mjs";
import { compareStatewide, reviewStatewide, runReview } from "./lib/al-2026-statewide-review.mjs";

export const compareAttorneyGeneral = compareStatewide.bind(null, attorneyGeneral);
export const reviewAttorneyGeneral = reviewStatewide.bind(null, attorneyGeneral);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runReview(reviewAttorneyGeneral);
}
