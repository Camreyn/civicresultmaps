import { NextResponse } from "next/server";
import { apiEnvelope, apiErrorEnvelope, publicApiErrorHeaders, publicDataCacheHeaders } from "@/lib/api";
import { loadCountyProfile } from "@/lib/county-profile";
import { publicReadResponse } from "@/lib/public-data-page-response";

type RouteContext = { params: Promise<{ fips: string }> };

export async function GET(request: Request, context: RouteContext) {
  const { fips } = await context.params;
  if (!/^\d{5}$/.test(fips)) {
    return NextResponse.json(
      apiErrorEnvelope("fips must be a five-digit county GEOID"),
      { status: 400, headers: publicApiErrorHeaders },
    );
  }

  const history = new URL(request.url).searchParams.get("history") ?? "standard";
  if (history !== "standard" && history !== "all") {
    return NextResponse.json(apiErrorEnvelope("history must be standard or all"), {
      status: 400, headers: publicApiErrorHeaders,
    });
  }
  return publicReadResponse(() => profileResponse(fips, history));
}

async function profileResponse(fips: string, history: "standard" | "all") {
  const profile = await loadCountyProfile(fips, history);
  if (!profile) {
    return NextResponse.json(
      apiErrorEnvelope("No current Census county or county equivalent has that FIPS code"),
      { status: 404, headers: publicApiErrorHeaders },
    );
  }

  return NextResponse.json(
    apiEnvelope(profile, {
      caveat: "Advisory indicators are source-review prompts, not findings of fraud or misconduct.",
      contract: "county:<five-digit Census GEOID>",
      electionYears: profile.history.map(row => row.year),
      fips,
    }),
    { headers: publicDataCacheHeaders },
  );
}
