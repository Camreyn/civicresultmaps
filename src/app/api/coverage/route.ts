import { NextRequest, NextResponse } from "next/server";
import { publicSnapshotResponse } from "@/lib/public-data-page-response";
import { apiEnvelope, getCoverageSummary, publicDataCacheHeaders, stateQuery, yearQuery } from "@/lib/api";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const state = stateQuery.parse(params.get("state") ?? "");
  const year = yearQuery.parse(params.get("year") ?? "2024");

  return publicSnapshotResponse(async (dataRevision) => NextResponse.json(apiEnvelope(await getCoverageSummary({ state, year }), { dataRevision }), {
    headers: publicDataCacheHeaders,
  }));
}
