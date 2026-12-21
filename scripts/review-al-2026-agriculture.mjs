import { pathToFileURL } from "node:url";
import { agriculture } from "./lib/al-2026-statewide-sources.mjs";
import { compareStatewide, reviewStatewide, runReview } from "./lib/al-2026-statewide-review.mjs";

export const compareAgriculture = compareStatewide.bind(null, agriculture);
export const reviewAgriculture = reviewStatewide.bind(null, agriculture);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runReview(reviewAgriculture, { withTranscription: true });
}
