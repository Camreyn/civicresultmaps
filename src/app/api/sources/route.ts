import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiEnvelope, listSources, publicDataCacheHeaders, yearQuery } from "@/lib/api";
import { invalidPublicQuery, publicStateQuery } from "@/lib/public-api-query";
import { publicSnapshotResponse } from "@/lib/public-data-page-response";

const sourcesQuery = z.object({ state: publicStateQuery, year: yearQuery.default(2024) });

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const parsed = sourcesQuery.safeParse({
    state: params.get("state") ?? undefined,
    year: params.get("year") ?? undefined,
  });
  if (!parsed.success) return invalidPublicQuery(parsed.error);
  return publicSnapshotResponse(async dataRevision => NextResponse.json(
    apiEnvelope(await listSources(parsed.data), { dataRevision }), { headers: publicDataCacheHeaders },
  ));
}
