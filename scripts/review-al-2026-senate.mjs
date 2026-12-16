import { pathToFileURL } from "node:url";
import { senate } from "./lib/al-2026-statewide-sources.mjs";
import { compareStatewide, reviewStatewide, runReview } from "./lib/al-2026-statewide-review.mjs";

export const compareSenate = compareStatewide.bind(null, senate);
export const reviewSenate = reviewStatewide.bind(null, senate);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runReview(reviewSenate);
}
