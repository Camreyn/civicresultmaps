import { findCanonicalCountyByFips } from "@/lib/county-search";
import { listResults, listSources, readPublicSnapshot } from "@/lib/api";
import { historyForYear, type CountyElectionHistory } from "@/lib/county-profile-core";
import type { CanonicalJurisdiction } from "@/lib/jurisdiction-tags";
import { stateNameForCode } from "@/lib/us-states";
import { readThumbnailPaths, type ThumbnailShape } from "@/lib/social-map-assets";
import { mapViewBox } from "@/lib/social-map-geometry";
import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const size = { width: 1200, height: 630 };
const colors = {
  accent: "#35c7a3",
  background: "#101616",
  border: "#2c4545",
  card: "#172222",
  dem: "#82b8ff",
  muted: "#a9b4b2",
  rep: "#ff8f7e",
  text: "#f4f1ea",
  warning: "#f0c36a",
};

function BrandMark() {
  return (
    <svg height="42" viewBox="0 0 512 512" width="42">
      <path d="M 261 253 L 397 331 Q 402 334 397 337 L 261 415 Q 256 418 251 415 L 115 337 Q 110 334 115 331 L 251 253 Q 256 250 261 253 Z" fill={colors.accent} opacity="0.92" />
      <path d="M 261 173 L 397 251 Q 402 254 397 257 L 261 335 Q 256 338 251 335 L 115 257 Q 110 254 115 251 L 251 173 Q 256 170 261 173 Z" fill={colors.rep} opacity="0.96" />
      <path d="M 261 93 L 397 171 Q 402 174 397 177 L 261 255 Q 256 258 251 255 L 115 177 Q 110 174 115 171 L 251 93 Q 256 90 261 93 Z" fill={colors.text} />
      <path d="M 179 174 C 217 119 295 119 333 174 C 295 229 217 229 179 174 Z" fill="#061111" />
      <circle cx="256" cy="174" fill={colors.accent} r="25" />
      <circle cx="256" cy="174" fill="#061111" r="13" />
      <circle cx="270" cy="160" fill={colors.text} r="7" />
    </svg>
  );
}

function formatNumber(value: number | null) {
  return value == null ? "Unavailable" : value.toLocaleString("en-US");
}

function formatPct(value: number | null) {
  return value == null ? "Unavailable" : `${value.toFixed(2)}%`;
}

function firstCaveat(profile: CanonicalJurisdiction, row: CountyElectionHistory) {
  const note = row.caveats[0] || profile.caveat;
  if (note && note.length <= 140) return note;
  return note ? "Coverage limitations apply. See the county profile for all source notes."
    : "See the county profile for sources and limitations.";
}

function resultLabel(row: CountyElectionHistory) {
  if (row.candidateDetailSuppressed) return "Candidate detail withheld";
  if (!row.available || !row.leader) return "Result unavailable";
  if (row.leader === "Tie") return "Tie reported";
  return `${row.leader} lead · ${formatNumber(row.marginVotes)} votes (${formatPct(row.marginPct)})`;
}

function resultColor(row: CountyElectionHistory) {
  if (row.leader === "Democratic") return colors.dem;
  if (row.leader === "Republican") return colors.rep;
  return colors.warning;
}

function countyMap(features: ThumbnailShape[], fips: string) {
  const selected = features.find(feature => feature.properties.GEOID === fips);
  if (!selected) return null;
  return (
    <svg height="350" viewBox={`0 0 ${mapViewBox.width} ${mapViewBox.height}`} width="580">
      <rect fill="#111a1a" height="420" rx="10" width="700" x="0" y="0" />
      {features.map((feature, index) => {
        const isSelected = feature.properties.GEOID === fips;
        return (
          <path
            d={feature.path}
            fill={isSelected ? colors.accent : "#314242"}
            fillOpacity={isSelected ? 0.96 : 0.48}
            fillRule="evenodd"
            key={`${feature.properties.GEOID ?? "county"}-${index}`}
            stroke={isSelected ? colors.text : "#172222"}
            strokeWidth={isSelected ? 2.8 : 0.7}
          />
        );
      })}
    </svg>
  );
}

async function loadCountyMap(profile: CanonicalJurisdiction) {
  try {
    const { counties } = await readThumbnailPaths(profile.state);
    return countyMap(counties, profile.fips);
  } catch {
    return null;
  }
}

function renderCard(profile: CanonicalJurisdiction, row: CountyElectionHistory, map: React.ReactNode, sample: boolean) {
  const source = row.source?.authority || row.source?.title || "Source unavailable";
  const caveat = firstCaveat(profile, row);
  return new ImageResponse(
    <div style={{ background: colors.background, color: colors.text, display: "flex", fontFamily: "Arial, sans-serif", height: "100%", padding: "38px 44px", width: "100%" }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", paddingRight: 28, width: 470 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ alignItems: "center", display: "flex", gap: 12 }}>
            <div style={{ alignItems: "center", background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 10, display: "flex", height: 48, justifyContent: "center", width: 48 }}>
              <BrandMark />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 900 }}>Civic Result Maps</div>
              <div style={{ color: colors.muted, display: "flex", fontSize: 14 }}>Source-linked public election data</div>
            </div>
          </div>
          <div style={{ color: colors.accent, display: "flex", fontSize: 22, fontWeight: 900 }}>2024 PRESIDENTIAL RESULTS</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div style={{ display: "flex", fontSize: 42, fontWeight: 900, lineHeight: 1.03 }}>{profile.displayName}</div>
            <div style={{ color: colors.muted, display: "flex", fontSize: 19 }}>{stateNameForCode(profile.state)} · FIPS {profile.fips}</div>
          </div>
          <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 10, display: "flex", flexDirection: "column", gap: 10, padding: "15px 17px" }}>
            <div style={{ color: resultColor(row), display: "flex", fontSize: 25, fontWeight: 900 }}>{resultLabel(row)}</div>
            <div style={{ color: colors.muted, display: "flex", fontSize: 17 }}>
              {row.candidateDetailSuppressed ? `Total votes reported: ${formatNumber(row.totalVotes)}` : `${row.candidateLabels.dem}: ${formatNumber(row.demVotes)} · ${row.candidateLabels.rep}: ${formatNumber(row.repVotes)}`}
            </div>
            {!row.candidateDetailSuppressed && <div style={{ color: colors.muted, display: "flex", fontSize: 16 }}>Total votes: {formatNumber(row.totalVotes)}</div>}
          </div>
          <div style={{ color: colors.muted, display: "flex", fontSize: 14, lineHeight: 1.35 }}>{caveat}</div>
        </div>
        <div style={{ color: colors.muted, display: "flex", fontSize: 15 }}>civicresultmaps.org/county/{profile.fips}</div>
      </div>
      <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 12, display: "flex", flex: 1, flexDirection: "column", padding: 20 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
          <div style={{ display: "flex", fontSize: 21, fontWeight: 900 }}>County boundary</div>
          <div style={{ color: colors.muted, display: "flex", fontSize: 15 }}>Source: {source}</div>
        </div>
        <div style={{ alignItems: "center", display: "flex", flex: 1, justifyContent: "center" }}>
          {map || <div style={{ color: colors.muted, display: "flex", fontSize: 24 }}>Map geometry unavailable</div>}
        </div>
        <div style={{ borderTop: `1px solid ${colors.border}`, color: colors.muted, display: "flex", fontSize: 16, paddingTop: 12 }}>
          {sample ? "Sample data · Not a published result" : "2024 · Presidential contest · " + row.confidence.shortLabel}
        </div>
      </div>
    </div>,
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400" }, ...size },
  );
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const fips = params.get("fips") ?? "";
  const year = params.get("year");
  if (!/^\d{5}$/.test(fips) || params.getAll("fips").length !== 1) {
    return new Response("fips must be a five-digit canonical county GEOID", { status: 400 });
  }
  if (year !== "2024" || params.getAll("year").length !== 1) {
    return new Response("year must be 2024; this card does not substitute another election", { status: 400 });
  }

  const county = findCanonicalCountyByFips(fips);
  if (!county) {
    return new Response("No current Census county or county equivalent has that FIPS code", { status: 404 });
  }

  try {
    // Crawler requests need only the current result and its provenance.
    const [{ row, sample }, map] = await Promise.all([
      readPublicSnapshot(async revision => {
        const [currentResults, sources] = await Promise.all([
          listResults({ state: county.state, year: 2024, office: "president", level: "county" }),
          listSources({ state: county.state, year: 2024 }),
        ]);
        return {
          row: historyForYear({ county, currentResults, sources, historicalRows: [] }, 2024),
          sample: revision === "seed-data",
        };
      }),
      loadCountyMap(county),
    ]);
    return renderCard(county, row, map, sample);
  } catch {
    return new Response("County result card is temporarily unavailable", { status: 503 });
  }
}
