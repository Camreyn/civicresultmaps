import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest } from "next/server";
import { listResults, listSources } from "@/lib/api";
import { isSupportedPresidentialYear, type SupportedPresidentialYear } from "@/lib/api-version";
import { listAllHistoricalRows } from "@/lib/complete-rows";
import { buildCountyVoteRaces } from "@/lib/county-vote-races";
import { buildVotePrisms, type VotePrism } from "@/lib/county-vote-prisms";
import { countyVoteColors } from "@/lib/county-vote-style";
import { countyByTag, stateByCode } from "@/lib/seo-geography";
import { resultSources } from "@/lib/result-sharing";
import type { NationalCountyFeatureCollection } from "@/lib/national-county-map";
import { publicSnapshotResponse } from "@/lib/public-data-page-response";

const number = new Intl.NumberFormat("en-US");

function escapeHtml(value: unknown) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeExternalUrl(value: string | null | undefined) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function errorResponse(message: string, status: 400 | 404 | 503 = 400) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>County map embed unavailable</title></head><body><main><h1>County map embed unavailable</h1><p>${escapeHtml(message)}</p></main></body></html>`, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

type ParsedEmbedRequest =
  | { state: string; stateName: string; year: SupportedPresidentialYear; fips?: string }
  | { error: string };

function parseRequest(request: NextRequest): ParsedEmbedRequest {
  const params = request.nextUrl.searchParams;
  for (const key of params.keys()) {
    if (!["state", "year", "mode", "fips"].includes(key) || params.getAll(key).length !== 1) {
      return { error: "Use state, year, mode and optional fips only once." };
    }
  }
  const stateParam = params.get("state")?.toUpperCase() ?? "";
  if (!/^[a-z]{2}$/i.test(stateParam)) return { error: "state must be a two-letter state code" } as const;
  const state = stateByCode(stateParam);
  if (!state) return { error: "state is not a recognized U.S. state code" } as const;

  const year = Number(params.get("year"));
  if (!/^\d{4}$/.test(params.get("year") ?? "") || !isSupportedPresidentialYear(year)) {
    return { error: "year must be one of 2012, 2016, 2020 or 2024" } as const;
  }
  if (params.get("mode") !== "votes-3d") {
    return { error: "mode must be votes-3d" } as const;
  }

  const fipsParam = params.get("fips") ?? "";
  if (params.has("fips") && !/^\d{5}$/.test(fipsParam)) return { error: "fips must be a five-digit county FIPS code" } as const;
  const county = fipsParam ? countyByTag(`county:${fipsParam}`) : undefined;
  if (fipsParam && (!county || county.state !== state.code)) {
    return { error: "fips must identify a county in the selected state" } as const;
  }
  return { state: state.code, stateName: state.name, year, fips: fipsParam || undefined } as const;
}

function prismDescription(prism: VotePrism) {
  return prism.vote
    ? `${number.format(prism.vote.total)} votes · ${prism.vote.outcome}`
    : "No joined county total";
}

function renderPrism(prism: VotePrism, selectedFips: string | undefined, sources: ReturnType<typeof resultSources>) {
  const [roof, light, dark] = countyVoteColors(prism.vote);
  const source = prism.vote?.sourceId ? sources.get(prism.vote.sourceId) : undefined;
  const sourceUrl = safeExternalUrl(source?.sourceUrl);
  const sourceLabel = source?.authority || source?.title || (prism.vote?.sourceId ? prism.vote.sourceId : "");
  const description = prismDescription(prism);
  const selected = selectedFips === prism.id;
  const walls = prism.height > 0
    ? `<path d="${escapeHtml(prism.lightWall)}" fill="${escapeHtml(light)}"></path><path d="${escapeHtml(prism.darkWall)}" fill="${escapeHtml(dark)}"></path>`
    : "";
  return `<g class="county${selected ? " selected" : ""}" data-county data-fips="${escapeHtml(prism.id)}" data-name="${escapeHtml(prism.name)}" data-description="${escapeHtml(description)}" data-source-url="${escapeHtml(sourceUrl)}" data-source-label="${escapeHtml(sourceLabel)}" role="button" tabindex="0" aria-label="${escapeHtml(`${prism.name}: ${description}`)}" aria-pressed="${selected ? "true" : "false"}"><title>${escapeHtml(`${prism.name}: ${description}`)}</title>${walls}<path class="roof" d="${escapeHtml(prism.roof)}" fill="${escapeHtml(roof)}" fill-rule="evenodd"></path></g>`;
}

function renderEmbed({
  state,
  stateName,
  year,
  fips,
  prisms,
  viewBox,
  sample,
  sources,
}: {
  state: string;
  stateName: string;
  year: SupportedPresidentialYear;
  fips?: string;
  prisms: VotePrism[];
  viewBox: string;
  sample: boolean;
  sources: ReturnType<typeof resultSources>;
}) {
  const joined = prisms.filter((prism) => prism.vote).length;
  const selected = prisms.find((prism) => prism.id === fips);
  const selectedSource = selected?.vote?.sourceId ? sources.get(selected.vote.sourceId) : undefined;
  const workspaceUrl = `/?state=${encodeURIComponent(state)}&year=${year}&tab=map&mode=votes-3d${selected ? `&fips=${encodeURIComponent(selected.id)}` : ""}`;
  const svg = prisms.map((prism) => renderPrism(prism, selected?.id, sources)).join("");
  const noData = joined === 0;
  const initialDescription = selected ? prismDescription(selected) : "Select a county to inspect its reported presidential total and source.";
  const initialSourceUrl = safeExternalUrl(selectedSource?.sourceUrl);
  const initialSourceLabel = selectedSource?.authority || selectedSource?.title || "";
  const script = String.raw`
    (() => {
      const root = document.querySelector("[data-embed-root]");
      if (!root) return;
      const counties = Array.from(root.querySelectorAll("[data-county]"));
      const name = root.querySelector("[data-readout-name]");
      const detail = root.querySelector("[data-readout-detail]");
      const source = root.querySelector("[data-readout-source]");
      const workspace = root.querySelector("[data-workspace-link]");
      const state = root.getAttribute("data-state") || "";
      const year = root.getAttribute("data-year") || "";
      function workspaceHref(fips) {
        const params = new URLSearchParams({ state, year, tab: "map", mode: "votes-3d" });
        if (fips) params.set("fips", fips);
        return "/?" + params.toString();
      }
      function selectCounty(county) {
        counties.forEach((item) => {
          const active = item === county;
          item.classList.toggle("selected", active);
          item.setAttribute("aria-pressed", active ? "true" : "false");
        });
        if (!county) {
          if (name) name.textContent = "Inspect a county";
          if (detail) detail.textContent = "Select a county to inspect its reported presidential total and source.";
          if (source) { source.hidden = true; source.removeAttribute("href"); source.textContent = ""; }
          if (workspace) workspace.href = workspaceHref("");
          return;
        }
        const fips = county.getAttribute("data-fips") || "";
        if (name) name.textContent = county.getAttribute("data-name") || "County";
        if (detail) detail.textContent = county.getAttribute("data-description") || "No joined county total";
        const sourceUrl = county.getAttribute("data-source-url") || "";
        const sourceLabel = county.getAttribute("data-source-label") || "Source record";
        if (source) {
          source.hidden = !sourceUrl;
          if (sourceUrl) { source.href = sourceUrl; source.textContent = sourceLabel + " ↗"; }
          else { source.removeAttribute("href"); source.textContent = ""; }
        }
        if (workspace) workspace.href = workspaceHref(fips);
      }
      counties.forEach((county) => {
        county.addEventListener("click", () => selectCounty(county));
        county.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectCounty(county); }
          if (event.key === "Escape") { event.preventDefault(); selectCounty(null); }
        });
      });
      selectCounty(counties.find((county) => county.classList.contains("selected")) || null);
    })();
  `;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(`${stateName} ${year} presidential county votes · Civic Result Maps`)}</title>
  <meta name="description" content="${escapeHtml(`Interactive ${year} presidential county vote prism for ${stateName}. Source-linked public election records.`)}">
  <style>
    :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #101616; color: #f4f1ea; }
    * { box-sizing: border-box; }
    body { margin: 0; min-width: 280px; background: #101616; }
    main { width: min(1120px, 100%); margin: 0 auto; padding: clamp(16px, 3vw, 34px); }
    header { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; margin-bottom: 18px; }
    h1 { margin: 0; font-size: clamp(1.25rem, 2.6vw, 2rem); line-height: 1.1; }
    header p { margin: 0; color: #9daaa7; font-size: .92rem; text-align: right; }
    .panel { border: 1px solid #31413e; border-radius: 14px; background: #16201f; overflow: hidden; }
    .scene { padding: clamp(8px, 2vw, 20px); background: #111b1a; }
    svg { display: block; width: 100%; height: auto; min-height: 205px; max-height: min(46vh, 520px); }
    .county { cursor: pointer; outline: none; }
    .county .roof, .county path { transition: filter .12s ease, stroke-width .12s ease; }
    .county:hover .roof, .county:focus .roof { filter: brightness(1.16); }
    .county:focus .roof, .county.selected .roof { stroke: #fff; stroke-width: 2.6; }
    .county.selected .roof { filter: brightness(1.12); }
    .readout { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 16px; padding: 16px clamp(14px, 2.5vw, 24px); border-top: 1px solid #31413e; }
    .readout strong { font-size: 1.1rem; }
    .readout [data-readout-detail] { color: #d1d8d3; }
    .readout a { color: #69d9b9; overflow-wrap: anywhere; }
    .readout [data-readout-source] { grid-column: 1 / -1; width: fit-content; }
    .readout [data-workspace-link] { grid-column: 1 / -1; width: fit-content; }
    .legend { display: flex; flex-wrap: wrap; gap: 10px 18px; padding: 14px clamp(14px, 2.5vw, 24px); color: #c4cfca; font-size: .85rem; }
    .legend span { display: inline-flex; align-items: center; gap: 7px; }
    .legend i { width: 13px; height: 13px; display: inline-block; border-radius: 3px; }
    .notes { color: #9daaa7; font-size: .82rem; line-height: 1.45; padding: 0 clamp(14px, 2.5vw, 24px) 18px; }
    .notes p { margin: 6px 0; }
    .warning { color: #f0c36a; }
    @media (max-width: 560px) { header { display: block; } header p { margin-top: 6px; text-align: left; } .readout { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <main data-embed-root data-state="${escapeHtml(state)}" data-year="${year}">
    <header><h1>${escapeHtml(`${stateName} ${year} presidential county votes`)}</h1><p>Civic Result Maps · interactive read-only embed</p></header>
    <section class="panel" aria-label="${escapeHtml(`${stateName} ${year} presidential county vote prism`)}">
      <div class="scene">
        ${prisms.length ? `<svg viewBox="${escapeHtml(viewBox)}" role="group" aria-label="${escapeHtml(`${stateName} ${year} presidential county vote prisms`)}">${svg}</svg>` : `<p role="status">County boundaries are unavailable for this embed.</p>`}
      </div>
      <div class="readout" aria-live="polite">
        <strong data-readout-name>${escapeHtml(selected?.name ?? "Inspect a county")}</strong>
        <span data-readout-detail>${escapeHtml(initialDescription)}</span>
        <a data-readout-source target="_blank" rel="noreferrer noopener" ${initialSourceUrl ? `href="${escapeHtml(initialSourceUrl)}"` : "hidden"}>${initialSourceUrl ? `${escapeHtml(initialSourceLabel)} ↗` : ""}</a>
        <a data-workspace-link href="${escapeHtml(workspaceUrl)}" target="_blank" rel="noreferrer noopener">Open this view in Civic Result Maps ↗</a>
      </div>
      <div class="legend" aria-label="Vote prism legend">
        <span><i style="background:#779bfd"></i>Democratic lead</span><span><i style="background:#f3857b"></i>Republican lead</span><span><i style="background:#e3be72"></i>Other, tie or unknown</span><span><i style="background:#515966"></i>No joined total</span>
      </div>
      <div class="notes">
        <p>Height shows reported presidential votes, not population density or turnout. The scale is linear and resets for this state and year.</p>
        ${sample ? '<p class="warning">Sample data · Not published election results.</p>' : ""}
        <p${noData ? ` class="warning"` : ""}>${noData ? "No presidential county totals are available for this state and year. Statewide or incompatible reporting units are not assigned to counties." : `${joined} of ${prisms.length} county boundaries have presidential totals. Select a county to check its source.`}</p>
        <p>This embed uses presidential county totals only and does not substitute another contest. Source records and caveats are maintained in the full workspace.</p>
      </div>
    </section>
  </main>
  <script>${script}</script>
</body>
</html>`;
}

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const parsed = parseRequest(request);
  if ("error" in parsed) return errorResponse(parsed.error);
  const response = await publicSnapshotResponse(async revision => {
    const [results, baselines, sources, geometryText] = await Promise.all([
      listResults({ state: parsed.state, year: parsed.year, level: "county", office: "president" }),
      parsed.year === 2024 ? Promise.resolve([]) : listAllHistoricalRows({ state: parsed.state, year: parsed.year, includeVerification: true }),
      listSources({ state: parsed.state, year: parsed.year }),
      readFile(path.join(process.cwd(), "public", "data", "national-counties.geojson"), "utf8"),
    ]);
    const races = buildCountyVoteRaces(parsed.state, parsed.year, results, baselines, []);
    const race = races.find((item) => item.id === "president");
    const counties = race?.counties ?? {};
    const collection = JSON.parse(geometryText) as NationalCountyFeatureCollection;
    const features = collection.features.filter((feature) => feature.properties.STATE === parsed.state);
    const { prisms, viewBox } = buildVotePrisms(features, counties, -12);
    const sourceIndex = resultSources(sources, parsed.state, parsed.year);
    const html = renderEmbed({
      state: parsed.state,
      stateName: parsed.stateName,
      year: parsed.year,
      fips: parsed.fips,
      prisms,
      viewBox,
      sample: revision === "seed-data",
      sources: sourceIndex,
    });
    return new Response(html, {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400",
        "Content-Type": "text/html; charset=utf-8",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
  if (!response.ok) return errorResponse("The county results are temporarily unavailable. Please try again later.", 503);
  return response;
}
