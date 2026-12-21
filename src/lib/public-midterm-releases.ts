import catalog from "../../data/2026-general-releases.json" with { type: "json" };
import { readMidtermReleases } from "./midterm-releases.ts";

// Only reviewed public metadata is bundled. Do not discover local staging files.
export const publicMidtermReleases = readMidtermReleases(catalog)
  .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
