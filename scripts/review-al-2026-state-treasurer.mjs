import { pathToFileURL } from "node:url";
import { stateTreasurer } from "./lib/al-2026-statewide-sources.mjs";
import { compareStatewide, reviewStatewide, runReview } from "./lib/al-2026-statewide-review.mjs";

export const compareStateTreasurer = compareStatewide.bind(null, stateTreasurer);
export const reviewStateTreasurer = reviewStatewide.bind(null, stateTreasurer);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runReview(reviewStateTreasurer, { withTranscription: true });
}
