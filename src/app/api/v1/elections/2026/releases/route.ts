import { NextResponse } from "next/server";
import { apiEnvelope, apiErrorEnvelope, publicApiErrorHeaders, publicDataCacheHeaders } from "@/lib/api";
import { latestMidtermReleases, midtermEvent, releaseId } from "@/lib/midterm-releases";
import { publicMidtermReleases } from "@/lib/public-midterm-releases";

const meta = { event: midtermEvent, source: "public-release-catalog" };

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("releaseId");
  const view = params.get("view") ?? "current";
  if (params.size > 1 || (params.size && !params.has("view") && id === null) ||
      (id !== null && !releaseId.safeParse(id).success) || (view !== "current" && view !== "history")) {
    return NextResponse.json(apiErrorEnvelope("Use view=current, view=history or one releaseId.", meta), {
      status: 400, headers: publicApiErrorHeaders,
    });
  }

  const rows = id !== null
    ? publicMidtermReleases.filter(release => release.id === id)
    : view === "history" ? publicMidtermReleases : latestMidtermReleases(publicMidtermReleases);
  if (id !== null && !rows.length) {
    return NextResponse.json(apiErrorEnvelope("Unknown 2026 public release.", meta), {
      status: 404, headers: publicApiErrorHeaders,
    });
  }
  return NextResponse.json(apiEnvelope(rows, {
    ...meta, releaseId: id, view: id === null ? view : "release", total: rows.length,
  }), { headers: publicDataCacheHeaders });
}
