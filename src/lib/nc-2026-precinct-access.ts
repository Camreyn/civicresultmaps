// A local rehearsal is not public release authorization. Do not use client flags.
export function precinctReviewEnabled() {
  return process.env.CRM_NC_2026_PRECINCT_REVIEW === "1"
    && process.env.NODE_ENV !== "production" && !process.env.VERCEL && !process.env.VERCEL_ENV;
}

export function precinctAccess(headers: Pick<Headers, "get">) {
  const host = headers.get("host") ?? "";
  if (!precinctReviewEnabled() || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/.test(host)) return false;
  const forwardedHost = headers.get("x-forwarded-host");
  if (headers.get("forwarded") || (forwardedHost && forwardedHost !== host)) return false;
  const chain = headers.get("x-forwarded-for");
  if (chain && !chain.split(",").every(v => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(v.trim()))) return false;
  const origin = headers.get("origin");
  return !origin || origin === "http://" + host || origin === "https://" + host;
}
