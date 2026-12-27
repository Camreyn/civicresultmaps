import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { validateFloridaMidtermSnapshot } from "../src/lib/florida-midterm-snapshot.ts";

// Read only the exact proposed PUBLIC derivative, never a raw-source directory.
export function verifySnapshotBytes(bytes, expectedSha256, admittedScopes) {
  if (!/^[a-f0-9]{64}$/.test(expectedSha256 ?? "") || bytes.length > 2 * 1024 * 1024) throw new Error("Invalid public artifact pin/size");
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expectedSha256) throw new Error("Public artifact SHA-256 mismatch");
  const snapshot = validateFloridaMidtermSnapshot(JSON.parse(bytes.toString("utf8")), admittedScopes);
  return { releaseId: snapshot.releaseId, sha256: actual, counties: snapshot.counties.length,
    contestGroups: snapshot.counties.reduce((n, c) => n + c.contests.length, 0),
    choiceRows: snapshot.counties.reduce((n, c) => n + c.contests.reduce((m, r) => m + r.choices.length, 0), 0) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 5) throw new Error("Usage: node --experimental-strip-types scripts/verify-fl-midterm-snapshot.mjs <public-derivative.json> <approved-sha256> <reviewed-scope-bindings.json>");
  console.log(JSON.stringify(verifySnapshotBytes(await readFile(process.argv[2]), process.argv[3], JSON.parse(await readFile(process.argv[4], "utf8"))), null, 2));
}
