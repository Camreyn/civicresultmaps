import { isSupportedPresidentialYear } from "@/lib/api-version";
import { candidateNamesForYear } from "@/lib/state-year-results";
import { readThumbnailPaths, type ThumbnailShape } from "@/lib/social-map-assets";
import { mapViewBox } from "@/lib/social-map-geometry";
import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { workspaceMapPreview } from "@/lib/workspace-map-preview-data";
import { renderWorkspaceMapCard } from "./workspace-map-card";
import { listIndicators } from "@/lib/api";
import type { ResultRow } from "@/lib/types";
import { publicSnapshotResponse } from "@/lib/public-data-page-response";
import { securityIncidentMetricText } from "@/lib/security-incident-summary";
import { getNationalSecurityIncidentReport } from "@/lib/security-incidents";
import {
  buildStateSocialPreview,
  socialPreviewCaveat,
  socialPreviewYear,
} from "@/lib/social-preview";

export const dynamic = "force-dynamic";

const size = {
  width: 1200,
  height: 630,
};

const nationalTileOrder = [
  "WA", "ID", "MT", "ND", "MN", "WI", "MI", "NY", "VT", "ME",
  "OR", "NV", "WY", "SD", "IA", "IL", "IN", "OH", "PA", "NH",
  "CA", "UT", "CO", "NE", "MO", "KY", "WV", "VA", "MD", "DC", "MA",
  "AK", "AZ", "NM", "KS", "AR", "TN", "NC", "SC", "DE", "RI",
  "HI", "OK", "TX", "LA", "MS", "AL", "GA", "FL", "NJ", "CT",
];


type MapFeaturePath = {
  flagged: boolean;
  key: string;
  path: string;
  winner: string;
};

function parseYear(value: string | null) {
  const year = Number(value ?? socialPreviewYear);
  return Number.isInteger(year) && year >= 1788 && year <= 2100 ? year : socialPreviewYear;
}

function metricValue(metrics: Awaited<ReturnType<typeof buildStateSocialPreview>>["metrics"], label: string) {
  return metrics.find((metric) => metric.label === label)?.value ?? "0";
}

function normalizeName(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bSaint\b/gi, "St")
    .replace(/\s+(County|Parish|Planning Region)$/i, "")
    .replace(/[^a-z0-9]+/gi, "")
    .toUpperCase();
}

function featureName(feature: ThumbnailShape) {
  return feature.properties.jurisdictionName ?? feature.properties.NAME ?? feature.properties.county_name ?? feature.properties.BASENAME ?? "";
}

function resultNameForFeature(state: string, name: string) {
  if (state === "MS" && normalizeName(name) === "JEFFERSONDAVIS") {
    return "Jeff Davis County";
  }

  return name;
}


function countyFill(winner: string, candidates: { dem: string; rep: string }) {
  if (winner === candidates.dem) {
    return "#82b8ff";
  }

  if (winner === candidates.rep) {
    return "#ff8f7e";
  }

  return "#2c302e";
}

async function loadMapPaths(state: string, year: number, results: ResultRow[]): Promise<MapFeaturePath[]> {
  if (!state || state === "US") {
    return [];
  }

  const [{ counties }, indicators] = await Promise.all([
    readThumbnailPaths(state),
    listIndicators({ state, year }),
  ]);
  const resultsByName = new Map(results.map((row) => [normalizeName(row.jurisdictionName), row]));
  const indicatorNames = new Set(indicators.map((indicator) => normalizeName(indicator.jurisdictionName)));
  const indicatorCodes = new Set(indicators.map((indicator) => indicator.jurisdictionCode));
  return counties.map((feature, index) => {
    const name = resultNameForFeature(state, featureName(feature));
    const normalized = normalizeName(name);
    const row = resultsByName.get(normalized);
    const geoId = typeof feature.properties.GEOID === "string" ? feature.properties.GEOID : "";
    const flagged = indicatorNames.has(normalized) || (geoId ? indicatorCodes.has(geoId) : false) || Boolean(row && indicatorCodes.has(row.jurisdictionCode));

    return {
      flagged,
      key: `${state}-${geoId || normalized || index}`,
      path: feature.path,
      winner: row?.winner ?? "",
    };
  });
}

type CompletenessReport = Awaited<ReturnType<typeof buildStateSocialPreview>>["nationalReport"];

function readinessColor(status: string) {
  if (status === "complete") {
    return "#35c7a3";
  }
  if (status === "review_ready") {
    return "#82b8ff";
  }
  if (status === "results_only") {
    return "#f0c36a";
  }
  return "#2c302e";
}

function NationalReadinessGrid({ report }: { report: CompletenessReport }) {
  const reportByState = new Map(report.map((state) => [state.state, state]));

  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, width: 612 }}>
        {nationalTileOrder.map((code) => {
          const state = reportByState.get(code);
          const fill = state ? readinessColor(state.status) : "#2c302e";
          const muted = !state?.resultRows;
          return (
            <div
              key={code}
              style={{
                width: 54,
                height: 52,
                border: "1px solid #2c302e",
                borderRadius: 7,
                background: fill,
                color: fill === "#2c302e" ? "#f4f1ea" : "#061111",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 21,
                fontWeight: 900,
                opacity: muted ? 0.5 : 1,
              }}
            >
              {code}
            </div>
          );
        })}
      </div>
    </div>
  );
}
function BrandIcon() {
  return (
    <svg width="44" height="44" viewBox="0 0 512 512">
      <path d="M 261 253 L 397 331 Q 402 334 397 337 L 261 415 Q 256 418 251 415 L 115 337 Q 110 334 115 331 L 251 253 Q 256 250 261 253 Z" fill="#35c7a3" opacity="0.92" />
      <path d="M 261 173 L 397 251 Q 402 254 397 257 L 261 335 Q 256 338 251 335 L 115 257 Q 110 254 115 251 L 251 173 Q 256 170 261 173 Z" fill="#ff8f7e" opacity="0.96" />
      <path d="M 261 93 L 397 171 Q 402 174 397 177 L 261 255 Q 256 258 251 255 L 115 177 Q 110 174 115 171 L 251 93 Q 256 90 261 93 Z" fill="#f4f1ea" />
      <path d="M 179 174 C 217 119 295 119 333 174 C 295 229 217 229 179 174 Z" fill="#061111" />
      <circle cx="256" cy="174" r="25" fill="#35c7a3" />
      <circle cx="256" cy="174" r="13" fill="#061111" />
      <circle cx="270" cy="160" r="7" fill="#f4f1ea" />
    </svg>
  );
}

function setSocialCardCache(response: ImageResponse) {
  response.headers.set("Cache-Control", "public, max-age=0, s-maxage=900, stale-while-revalidate=86400");
  response.headers.set("CDN-Cache-Control", "public, s-maxage=900, stale-while-revalidate=86400");
  response.headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=900, stale-while-revalidate=86400");
  return response;
}


function buildSecuritySocialCard() {
  const report = getNationalSecurityIncidentReport(2024);
  const response = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#101112",
          color: "#f4f1ea",
          fontFamily: "Geist, Inter, Segoe UI, Arial, sans-serif",
          padding: "42px 48px",
        }}
      >
        <div
          style={{
            width: 380,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            paddingRight: 30,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 8,
                  background: "#171918",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                <BrandIcon />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ display: "flex", fontSize: 23, fontWeight: 900 }}>Civic Result Maps</div>
                <div style={{ display: "flex", fontSize: 16, color: "#a9aaa4" }}>Source-linked public records</div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", color: "#f0c36a", fontSize: 21, fontWeight: 900 }}>
                2024 ELECTION SECURITY
              </div>
              <div style={{ display: "flex", fontSize: 43, fontWeight: 900, lineHeight: 1.04 }}>
                Election security incident explorer
              </div>
              <div style={{ display: "flex", fontSize: 18, color: "#a9aaa4", lineHeight: 1.32 }}>
                County incident records with optional presidential winner and margin overlays.
              </div>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <div
                style={{
                  width: 107,
                  height: 82,
                  border: "1px solid #2c302e",
                  borderRadius: 8,
                  background: "#171918",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  padding: "0 11px",
                }}
              >
                <div style={{ display: "flex", fontSize: 25, fontWeight: 900 }}>{report.totals.knownThreatCount}</div>
                <div style={{ display: "flex", fontSize: 12, color: "#a9aaa4" }}>bomb-threat minimum</div>
              </div>
              <div
                style={{
                  width: 107,
                  height: 82,
                  border: "1px solid #2c302e",
                  borderRadius: 8,
                  background: "#171918",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  padding: "0 11px",
                }}
              >
                <div style={{ display: "flex", fontSize: 25, fontWeight: 900 }}>{report.totals.countyCount}</div>
                <div style={{ display: "flex", fontSize: 12, color: "#a9aaa4" }}>mapped counties</div>
              </div>
              <div
                style={{
                  width: 107,
                  height: 82,
                  border: "1px solid #2c302e",
                  borderRadius: 8,
                  background: "#171918",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  padding: "0 11px",
                }}
              >
                <div style={{ display: "flex", fontSize: 25, fontWeight: 900 }}>{report.totals.statewideUnspecifiedThreatCount}</div>
                <div style={{ display: "flex", fontSize: 12, color: "#a9aaa4" }}>without county</div>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", fontSize: 14, color: "#a9aaa4", lineHeight: 1.32 }}>
            Separate datasets. Geographic overlap does not imply a relationship, fraud, misconduct, altered votes, or an incorrect outcome.
          </div>
        </div>

        <div
          style={{
            flex: 1,
            border: "1px solid #2c302e",
            borderRadius: 10,
            background: "#171918",
            display: "flex",
            flexDirection: "column",
            padding: 20,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 13 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 900 }}>{report.totals.stateCount} loaded states</div>
              <div style={{ display: "flex", color: "#a9aaa4", fontSize: 13 }}>November 5-9, 2024 source-linked records</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", color: "#a9aaa4", fontSize: 12 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <i style={{ width: 15, height: 10, background: "transparent", border: "2px solid #f97316" }} />County-attributed incident record
              </span>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 9 }}>
            {report.stateSummaries.map((state) => (
              <div
                key={state.state}
                style={{
                  width: 325,
                  height: 88,
                  border: "1px solid #2c302e",
                  borderTop: "3px solid #f97316",
                  borderRadius: 8,
                  background: "#111312",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  padding: "8px 12px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <div style={{ display: "flex", color: "#f0c36a", fontSize: 19, fontWeight: 900 }}>{state.state}</div>
                  <div style={{ display: "flex", color: "#a9aaa4", fontSize: 12 }}>{state.countyCount} counties</div>
                </div>
                <div style={{ display: "flex", fontSize: 18, fontWeight: 900 }}>{state.stateName}</div>
                <div style={{ display: "flex", color: "#a9aaa4", fontSize: 13, lineHeight: 1.25 }}>
                  {securityIncidentMetricText(state)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    size,
  );

  return setSocialCardCache(response);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get("view") === "security") {
    return buildSecuritySocialCard();
  }
  if (params.has("mode")) {
    return publicSnapshotResponse(async () => {
      const map = await workspaceMapPreview(Object.fromEntries(params), true);
      if (!map) return new Response("Unsupported map preview", { status: 400 });
      return setSocialCardCache(await renderWorkspaceMapCard(map));
    });
  }

  return publicSnapshotResponse(() => electionCard(params));
}

async function electionCard(params: URLSearchParams) {
  const preview = await buildStateSocialPreview({
    state: params.get("state") ?? undefined,
    year: parseYear(params.get("year")),
  });
  const candidates = isSupportedPresidentialYear(preview.year)
    ? candidateNamesForYear(preview.year) : { dem: "Democratic", rep: "Republican" };
  const isNational = preview.stateCode === "US";
  const paths = await loadMapPaths(preview.stateCode, preview.year, preview.mapRows);
  const nationalReport = preview.nationalReport;
  const hasMap = paths.length > 0;
  const flaggedCount = paths.filter((item) => item.flagged).length;

  const response = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#101112",
          color: "#f4f1ea",
          fontFamily: "Geist, Inter, Segoe UI, Arial, sans-serif",
          padding: "42px 48px",
        }}
      >
        <div style={{ width: 350, display: "flex", flexDirection: "column", justifyContent: "space-between", paddingRight: 30 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 8,
                  background: "#171918",
                  color: "#f4f1ea",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                <BrandIcon />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ display: "flex", fontSize: 23, fontWeight: 900 }}>Civic Result Maps</div>
                <div style={{ display: "flex", fontSize: 16, color: "#a9aaa4" }}>Public election data explorer</div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", color: "#35c7a3", fontSize: 24, fontWeight: 900 }}>{preview.year} President</div>
              <div style={{ display: "flex", fontSize: 50, fontWeight: 900, lineHeight: 1 }}>{preview.stateName}</div>
              <div style={{ display: "flex", fontSize: 20, color: "#a9aaa4", lineHeight: 1.25 }}>
                {isNational ? "National readiness overview from currently loaded public data." : "County result map with advisory indicators from currently loaded public data."}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", gap: 10 }}>
                <Metric label={isNational ? "Loaded states" : "Result rows"} value={metricValue(preview.metrics, isNational ? "Loaded states" : "Result rows")} />
                <Metric label={isNational ? "Map-ready" : "Sources"} value={metricValue(preview.metrics, isNational ? "Map-ready states" : "Sources")} />
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <Metric label={isNational ? "Sources" : "Advisory flags"} value={metricValue(preview.metrics, isNational ? "Source records" : "Advisory flags")} />
                <Metric label={isNational ? "Advisory" : "Flagged areas"} value={isNational ? metricValue(preview.metrics, "Advisory flags") : flaggedCount ? flaggedCount.toLocaleString("en-US") : metricValue(preview.metrics, "Flagged areas")} />
              </div>
            </div>
          </div>

          <div style={{ display: "flex", fontSize: 17, color: "#a9aaa4", lineHeight: 1.25 }}>{socialPreviewCaveat}</div>
        </div>

        <div
          style={{
            flex: 1,
            border: "1px solid #2c302e",
            borderRadius: 8,
            background: "#171918",
            display: "flex",
            flexDirection: "column",
            padding: 22,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ display: "flex", fontSize: 22, fontWeight: 900 }}>{isNational ? "National Data Readiness" : "County Result Map"}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 16, color: "#a9aaa4" }}>
              {isNational ? (
                <>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 18, height: 12, background: "#35c7a3" }} />Complete</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 18, height: 12, background: "#82b8ff" }} />Review ready</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 18, height: 12, background: "#f0c36a" }} />Results only</span>
                </>
              ) : (
                <>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 18, height: 12, background: "#82b8ff" }} />{candidates.dem}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 18, height: 12, background: "#ff8f7e" }} />{candidates.rep}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 18, height: 12, background: "transparent", border: "2px solid #f0c36a" }} />Advisory outline</span>
                </>
              )}
            </div>
          </div>

          {isNational ? (
            <NationalReadinessGrid report={nationalReport} />
          ) : hasMap ? (
            <svg width="700" height="420" viewBox={`0 0 ${mapViewBox.width} ${mapViewBox.height}`}>
              <rect x="0" y="0" width={mapViewBox.width} height={mapViewBox.height} rx="8" fill="#111312" />
              {paths.map((feature) => (
                <path
                  key={feature.key}
                  d={feature.path}
                  fill={countyFill(feature.winner, candidates)}
                  stroke="#101112"
                  strokeWidth={0.85}
                />
              ))}
              {paths.filter((feature) => feature.flagged).map((feature) => (
                <path
                  key={`${feature.key}-advisory`}
                  d={feature.path}
                  fill="transparent"
                  stroke="#f0c36a"
                  strokeWidth={2.1}
                  opacity={0.86}
                />
              ))}
            </svg>
          ) : (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#a9aaa4", fontSize: 26 }}>
              Map geometry is not available for this card.
            </div>
          )}
        </div>
      </div>
    ),
    size,
  );

  return setSocialCardCache(response);
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        width: 145,
        height: 72,
        border: "1px solid #2c302e",
        borderRadius: 8,
        background: "#171918",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "0 14px",
      }}
    >
      <div style={{ display: "flex", fontSize: 15, color: "#a9aaa4" }}>{label}</div>
      <div style={{ display: "flex", fontSize: 26, fontWeight: 900 }}>{value}</div>
    </div>
  );
}
