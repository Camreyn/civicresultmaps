import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorEnvelope, parentGeoidQuery, publicApiErrorHeaders, apiEnvelope, levelQuery, listResults, officeQuery, publicDataCacheHeaders, yearQuery } from "@/lib/api";
import { publicSnapshotResponse } from "@/lib/public-data-page-response";
import { invalidPublicQuery, publicStateQuery } from "@/lib/public-api-query";

import {
  isValidLocalGeographyParentId,
  localGeographyParentValidationMessage,
} from "@/lib/local-geography-parent";

const resultsQuery = z.object({
  state: publicStateQuery,
  year: yearQuery.default(2024),
  level: levelQuery,
  office: officeQuery.removeDefault().min(1).optional(),
});

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const parsed = resultsQuery.safeParse({
    state: params.get("state") ?? undefined,
    year: params.get("year") ?? undefined,
    level: params.get("level") ?? undefined,
    office: params.get("office") ?? undefined,
  });
  if (!parsed.success) return invalidPublicQuery(parsed.error);

  const { state, level } = parsed.data;
  const parentGeoidParam = params.get("parentGeoid");
  const parsedParentGeoid = parentGeoidParam
    ? parentGeoidQuery.safeParse(parentGeoidParam)
    : null;
  if (parsedParentGeoid && !parsedParentGeoid.success) {
    return NextResponse.json(
      apiErrorEnvelope(
        "parentGeoid must be a supported county or House District identifier",
      ),
      { status: 400, headers: publicApiErrorHeaders },
    );
  }
  const parentGeoid = parsedParentGeoid?.data;
  if (
    parentGeoid
    && !isValidLocalGeographyParentId({
      state,
      geographyLevel: level,
      parentGeoid,
    })
  ) {
    return NextResponse.json(
      apiErrorEnvelope(
        localGeographyParentValidationMessage({
          state,
          geographyLevel: level,
        }),
      ),
      { status: 400, headers: publicApiErrorHeaders },
    );
  }

  return publicSnapshotResponse(async (dataRevision) => {
    const rows = await listResults({ ...parsed.data, parentGeoid });
    return NextResponse.json(apiEnvelope(rows, { dataRevision }), { headers: publicDataCacheHeaders });
  });
}
