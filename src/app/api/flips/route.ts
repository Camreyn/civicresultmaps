import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiEnvelope, apiErrorEnvelope, publicApiErrorHeaders, publicDataCacheHeaders } from "@/lib/api";
import { publicApiSchemaVersion } from "@/lib/api-version";
import { countyPins } from "@/lib/county-pins";
import { publicSnapshotResponse } from "@/lib/public-data-page-response";
import { queryNationalCountyComparisons } from "@/lib/national-county-comparison-data";
import {
  nationalComparisonYears,
  nationalCountyComparisonsToCsv,
  type NationalComparisonYear,
  compactComparisonPage,
} from "@/lib/national-county-comparison";

const optionalText = (maximum: number) => z.preprocess(
  (value) => typeof value === "string" && value.trim() ? value.trim() : undefined,
  z.string().max(maximum).optional(),
);

const comparisonYear = z.coerce
  .number()
  .int()
  .refine(
    (year) => nationalComparisonYears.includes(year as (typeof nationalComparisonYears)[number]),
    { message: `Year must be one of ${nationalComparisonYears.join(", ")}.` },
  );

const flipsQuery = z.object({
  direction: z.enum(["all", "red_to_blue", "blue_to_red", "no_flip"]).default("all"),
  fips: z.preprocess(
    (value) => typeof value === "string" && value.trim() ? value.trim() : undefined,
    z.string().regex(/^\d{5}$/, "FIPS must be exactly five digits.").optional(),
  ),
  format: z.enum(["json", "csv"]).default("json"),
  from: comparisonYear.default(2020),
  limit: z.coerce.number().int().min(1).max(5000).default(250),
  offset: z.coerce.number().int().min(0).default(0),
  pins: z.string().min(1).max(23).refine(value => countyPins(value).join(",") === value,
    "Use up to four distinct five-digit county IDs separated by commas.").transform(countyPins).optional(),
  q: optionalText(100),
  state: z.preprocess(
    (value) => typeof value === "string" && value.trim() ? value.trim().toUpperCase() : undefined,
    z.string().regex(/^[A-Z]{2}$/, "State must be a two-letter postal code.").optional(),
  ),
  view: z.enum(["full", "compact"]).default("full"),
  to: comparisonYear.default(2024),
}).refine(value => !value.pins || (value.view === "compact" && value.format === "json"), {
  message: "Pinned counties require compact JSON.", path: ["pins"],
}).refine((value) => value.from !== value.to, {
  message: "The comparison years must be different.",
  path: ["to"],
}).refine((value) => value.format !== "json" || value.view !== "full" || value.limit <= 1000, {
  message: "Full JSON responses are limited to 1,000 rows. Use view=compact, pagination, CSV, or a release ZIP for larger requests.",
  path: ["limit"],
});

function invalidQuery(error: z.ZodError) {
  return NextResponse.json(
    apiErrorEnvelope({
      code: "invalid_query",
      issues: error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
      message: "One or more flip-query parameters are invalid.",
    }),
    { status: 400, headers: publicApiErrorHeaders },
  );
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const parsed = flipsQuery.safeParse({
    direction: params.get("direction") ?? undefined,
    fips: params.get("fips") ?? undefined,
    format: params.get("format") ?? undefined,
    from: params.get("from") ?? undefined,
    limit: params.get("limit") ?? undefined,
    offset: params.get("offset") ?? undefined,
    pins: params.has("pins") ? params.getAll("pins").join(",") : undefined,
    q: params.get("q") ?? undefined,
    state: params.get("state") ?? undefined,
    to: params.get("to") ?? undefined,
    view: params.get("view") ?? undefined,
  });
  if (!parsed.success) {
    return invalidQuery(parsed.error);
  }

  return publicSnapshotResponse(revision => comparisonResponse(parsed.data, revision));
}

async function comparisonResponse(query: z.infer<typeof flipsQuery>, dataRevision: string) {
  const result = await queryNationalCountyComparisons({
    direction: query.direction,
    fips: query.fips,
    from: query.from as NationalComparisonYear,
    limit: query.limit,
    offset: query.offset,
    pins: query.pins,
    query: query.q,
    state: query.state,
    to: query.to as NationalComparisonYear,
  });

  if (query.format === "csv") {
    const scope = query.state ? `-${query.state.toLowerCase()}` : "";
    return new NextResponse(nationalCountyComparisonsToCsv(result.rows), {
      headers: {
        ...publicDataCacheHeaders,
        "Content-Disposition": `attachment; filename="county-comparison-${query.from}-${query.to}${scope}.csv"`,
        "Content-Type": "text/csv; charset=utf-8",
        "X-Pagination-Limit": String(result.pagination.limit),
        "X-Pagination-Offset": String(result.pagination.offset),
        "X-Total-Count": String(result.pagination.total),
      },
    });
  }

  // One source index and revision for both the filtered page and the pinned rows.
  const compact = query.view === "compact"
    ? compactComparisonPage(result.pins ? [...result.rows, ...result.pins.rows] : result.rows) : null;
  const responseRows = compact?.data.slice(0, result.rows.length) ?? result.rows;

  return NextResponse.json(
    apiEnvelope(responseRows, {
      apiVersion: publicApiSchemaVersion,
      coverage: result.coverage,
      dataRevision,
      sources: compact?.sources,
      pins: result.pins && compact ? { rows: compact.data.slice(result.rows.length), gaps: result.pins.gaps } : undefined,
      filters: {
        direction: query.direction,
        fips: query.fips ?? null,
        from: query.from,
        q: query.q ?? null,
        state: query.state ?? null,
        to: query.to,
        view: query.view,
      },
      pagination: result.pagination,
      summary: result.summary,
    }),
    { headers: publicDataCacheHeaders },
  );
}
