import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { validateFloridaMidtermSnapshot, type FloridaMidtermSnapshot, type SnapshotScopeBindings } from "./florida-midterm-snapshot.ts";
import approvedScopes from "./florida-midterm-release-scopes.json" with { type: "json" };

// Exact independently reviewed retained-report bytes only. Do not substitute
// an environment variable, a private .etl file, or a different source edition.
export type FloridaSnapshotReleasePin = { file: string; sha256: string; scopes: SnapshotScopeBindings };
export const publishedFloridaMidtermRelease: FloridaSnapshotReleasePin | null = {
  file: "fl-midterms-2026-retained-seven-dec3.json",
  sha256: "c056a51fc554a87eb29ccfb37e840dd156f5d0244feb8b51b3d3722efaf3c0e9",
  scopes: approvedScopes as SnapshotScopeBindings,
};

export async function loadFloridaMidtermRelease(): Promise<FloridaMidtermSnapshot | null> {
  return loadPinnedFloridaMidtermRelease(publishedFloridaMidtermRelease,
    (file) => readFile(path.join(process.cwd(), "public", "data", "midterms", file)));
}

// Dependency injection is for hermetic fail-closed tests, not runtime config.
export async function loadPinnedFloridaMidtermRelease(release: FloridaSnapshotReleasePin | null,
  readPublicArtifact: (file: string) => Promise<Buffer>): Promise<FloridaMidtermSnapshot | null> {
  if (!release) return null;
  if (!/^fl-midterms-2026-[a-z0-9-]+\.json$/.test(release.file) || !/^[a-f0-9]{64}$/.test(release.sha256)) {
    throw new Error("Invalid Florida snapshot release pin");
  }
  const bytes = await readPublicArtifact(release.file);
  if (bytes.length > 2 * 1024 * 1024 || createHash("sha256").update(bytes).digest("hex") !== release.sha256) {
    throw new Error("Florida snapshot release bytes do not match the approved pin");
  }
  return validateFloridaMidtermSnapshot(JSON.parse(bytes.toString("utf8")), release.scopes);
}
