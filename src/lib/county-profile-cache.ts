import { createHash } from "node:crypto";
import { getCache, waitUntil } from "@vercel/functions";
import { publicDataRevalidateSeconds } from "./api";
import type { CountyProfile } from "./county-profile-core";

type Entry = { expires: number; json: string };
const profiles = new Map<string, Entry>();
const maxProfileBytes = 64 * 1024;
const ttlMs = publicDataRevalidateSeconds * 1000;

// CSVs, geography and aliases are build inputs, not part of the DB revision.
// A missing deployment ID permits only the private module-local tier.
export function profileCacheKey(revision: string, fips: string, range: string) {
  const deployment = process.env.VERCEL_DEPLOYMENT_ID;
  return JSON.stringify([deployment || null, revision, fips, range]);
}

function regionalCache() {
  if (process.env.VERCEL !== "1" || !process.env.VERCEL_DEPLOYMENT_ID) return null;
  return getCache({ namespace: "county-profile-v1" });
}

function remember(key: string, entry: Entry) {
  profiles.delete(key);
  if (profiles.size >= 128) profiles.delete(profiles.keys().next().value!);
  profiles.set(key, entry);
}

// Bind the complete serialized projection to its key and original expiry.
// A truncated, corrupt or misdirected cache value must behave like a miss.
function checksum(key: string, { expires, json }: Entry) {
  return createHash("sha256").update(JSON.stringify([key, expires])).update(json).digest("hex");
}

export async function cachedProfile(key: string): Promise<CountyProfile | null> {
  const local = profiles.get(key);
  if (local && local.expires > Date.now()) return JSON.parse(local.json);
  try {
    const entry = await regionalCache()?.get(key) as (Entry & { checksum: string }) | null | undefined;
    const now = Date.now();
    if (!entry || !Number.isSafeInteger(entry.expires) || entry.expires <= now || entry.expires > now + ttlMs
      || typeof entry.json !== "string" || Buffer.byteLength(entry.json) > maxProfileBytes
      || entry.checksum !== checksum(key, entry)) return null;
    const profile = JSON.parse(entry.json);
    remember(key, entry);
    return profile;
  } catch {
    return null;
  }
}

export function cacheVerifiedProfile(key: string, profile: CountyProfile, start: number) {
  const entry = { expires: start + ttlMs, json: JSON.stringify(profile) };
  const ttl = Math.floor((entry.expires - Date.now()) / 1000);
  if (ttl < 1 || Buffer.byteLength(entry.json) > maxProfileBytes) return;
  remember(key, entry);
  try {
    const cache = regionalCache();
    if (!cache) return;
    // Keep the verified local entry even if the optional regional write fails.
    const write = cache.set(key, { ...entry, checksum: checksum(key, entry) }, { ttl, name: "county-profile" });
    waitUntil(write.catch(() => undefined));
  } catch {
    // The local entry and verified response are still usable without the regional cache.
  }
}
