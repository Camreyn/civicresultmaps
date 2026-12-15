import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { deepStrictEqual } from "node:assert/strict";
import { readMidtermReleases } from "../src/lib/midterm-releases.ts";

export function verifyReleaseHistory(previous, catalog) {
  const releases = readMidtermReleases(catalog);
  if (previous !== null) {
    readMidtermReleases(previous);
    deepStrictEqual(catalog.releases.slice(0, previous.releases.length), previous.releases,
      "2026 release history is append-only. Retain all existing revisions and append a new release.");
  }
  return releases.length;
}

// Compare against HEAD locally or the first parent of a CI merge commit.
// Missing history must not be mistaken for a new catalog.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = "data/2026-general-releases.json";
  const base = process.argv.includes("--previous-commit") ? "HEAD^1" : "HEAD";
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const catalog = JSON.parse(readFileSync(file, "utf8"));
  const previous = git("ls-tree", "--name-only", base, "--", file).trim()
    ? JSON.parse(git("show", base + ":" + file)) : null;
  const count = verifyReleaseHistory(previous, catalog);
  console.log("Validated " + count + " public 2026 releases against " + base + ".");
}
