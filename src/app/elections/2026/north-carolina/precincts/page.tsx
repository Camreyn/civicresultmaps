import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { loadPrecinctView, precinctAccess, type PrecinctQuery } from "@/lib/nc-2026-precincts";
import styles from "./precincts.module.css";

const route = "/elections/2026/north-carolina/precincts";
const columns = ["Total votes", "Election Day", "Early voting", "Absentee by mail", "Provisional"] as const;
const votes = new Intl.NumberFormat("en-US");
type QueryParams = Record<string, string | string[] | undefined>;

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata: Metadata = {
  title: "North Carolina 2026 precinct returns | Private county-edition review",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

function readQuery(params: QueryParams): PrecinctQuery | null {
  if (Object.keys(params).some(k => k !== "county" && k !== "contest" && k !== "unit")) return null;
  const { county, contest, unit } = params;
  if (Array.isArray(county) || Array.isArray(contest) || Array.isArray(unit)) return null;
  if (county === "" || contest === "" || (contest !== undefined && county === undefined) || (unit && !contest)) return null;
  // The unit selector uses an empty option for the county totals.
  return { county, contest, unit: unit || undefined };
}

function selectionUrl(county: string, contest: string, unit?: string) {
  const params = new URLSearchParams({ county, contest });
  if (unit !== undefined) params.set("unit", unit);
  return `${route}?${params}#choice-results`;
}

function SourceLink({ url, label }: { url: string; label: string }) {
  // Plain user-activated citations; never ask Next to prefetch an external source.
  let safe = false;
  try {
    const u = new URL(url);
    safe = u.protocol === "https:" && !u.username && !u.password && !u.port && (
      u.hostname === "ncsbe.gov" || u.hostname.endsWith(".ncsbe.gov")
      || (u.hostname === "s3.amazonaws.com" && u.pathname.startsWith("/dl.ncsbe.gov/"))
      || u.hostname === "dl.ncsbe.gov.s3.amazonaws.com"
    );
  } catch { /* Unusable source citations are not made clickable. */ }
  return safe ? <a href={url} rel="external noreferrer noopener">{label}</a> : <span>{label} (link unavailable)</span>;
}

export default async function NorthCarolinaPrecincts({ searchParams }: { searchParams: Promise<QueryParams> }) {
  if (!precinctAccess(await headers())) notFound();
  const query = readQuery(await searchParams);
  if (!query) notFound();
  const view = await loadPrecinctView(query);
  if (!view) notFound();

  const { county, contest, units, unit } = view;
  const countyName = /\bCounty$/i.test(county.name) ? county.name : `${county.name} County`;
  const geography = units.filter(u => u.kind === "Y");
  const administrative = units.filter(u => u.kind === "N");
  const eligible = new Set(geography.filter(u => u.map).map(u => u.id));
  const paths = view.map.paths.filter(p => eligible.has(p.id));
  const scope = unit ? (unit.kind === "Y" ? "Reporting precinct" : "Administrative reporting unit") : "County total";
  const currentUrl = selectionUrl(county.geoid, contest.id);

  return <main className={styles.page} data-edition={view.revision}>
    <header className={styles.header}>
      <p className={styles.eyebrow}>Private review · General election · November 3, 2026</p>
      <h1>North Carolina precinct returns</h1>
      <p>Explore one county submission and one contest at a time. These county-edition returns do not certify a statewide result.</p>
    </header>

    <nav className={styles.selectors} aria-label="Select county, contest, and reporting unit">
      <form method="get" action={route}>
        <label htmlFor="county-select">County</label>
        <select id="county-select" name="county" defaultValue={county.geoid}>
          {view.counties.map(c => <option key={c.geoid} value={c.geoid}>{c.name}</option>)}
        </select>
        <button type="submit">View county</button>
      </form>
      <form method="get" action={route}>
        <input type="hidden" name="county" value={county.geoid} />
        <label htmlFor="contest-select">Contest</label>
        <select id="contest-select" name="contest" defaultValue={contest.id}>
          {view.contests.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <button type="submit">View contest</button>
      </form>
      <form method="get" action={route}>
        <input type="hidden" name="county" value={county.geoid} />
        <input type="hidden" name="contest" value={contest.id} />
        <label htmlFor="unit-select">Reporting unit</label>
        <select id="unit-select" name="unit" defaultValue={unit?.id ?? ""}>
          <option value="">County total (all reported units)</option>
          {geography.length > 0 && <optgroup label="Reporting precincts (Y)">
            {geography.map(u => <option key={u.id} value={u.id}>{u.id}{u.map ? "" : " — table only"}</option>)}
          </optgroup>}
          {administrative.length > 0 && <optgroup label="Administrative units (N) — table only">
            {administrative.map(u => <option key={u.id} value={u.id}>{u.id} — table only</option>)}
          </optgroup>}
        </select>
        <button type="submit">View returns</button>
      </form>
    </nav>

    <section className={styles.panel} aria-labelledby="choice-results" data-county={county.geoid} data-contest={contest.id}
      data-unit={unit?.id ?? ""} data-unit-kind={unit?.kind ?? "county"}>
      <p className={styles.eyebrow}>{countyName} · {scope}</p>
      <h2 id="choice-results" tabIndex={-1}>{contest.title}</h2>
      {unit ? <p><strong>{unit.id}</strong> · {unit.kind === "N"
        ? "The source treats this as an administrative unit (N). Its votes are not assigned to precincts on the map."
        : unit.map ? "Source reporting precinct (Y), with a matched map surface."
        : "Source reporting precinct (Y) with no matched map surface. Its returns remain available here."}
        {" "}<a href={currentUrl}>Return to county total</a></p>
        : <p><strong>County total, including administrative returns.</strong> Each choice’s total includes all reporting units in this county for this contest, not just the precincts on the map.</p>}
      <p className={styles.hint}>{contest.voteFor > 0 ? `Vote for up to ${contest.voteFor}. ` : ""}
        Counts below are choice votes, not ballots cast. An unreported choice or unit is not a zero.</p>
      {view.rows.length > 0 ? <div className={styles.tableWrap} role="region" aria-label="Scrollable choice returns" tabIndex={0}>
        <table>
          <caption>{countyName} · {contest.title} · {unit?.id ?? "Inclusive county totals"}</caption>
          <thead><tr><th scope="col">Ballot choice</th><th scope="col">Party</th>
            {columns.map(c => <th key={c} scope="col" className={styles.numeric}>{c}</th>)}</tr></thead>
          <tbody>{view.rows.map(r => <tr key={r.ordinal}>
            <th scope="row">{r.choice}</th><td>{r.party || "—"}</td>
            {r.values.map((n, j) => <td key={columns[j]} className={styles.numeric}>{votes.format(n)}</td>)}
          </tr>)}</tbody>
        </table>
      </div> : <p>No choice rows are reported for this selection in this edition.</p>}
    </section>

    <section className={styles.panel} aria-labelledby="map-title">
      <h2 id="map-title">Reporting precinct map</h2>
      <p id="map-note">{paths.length} mapped {paths.length === 1 ? "precinct" : "precincts"} in this contest.
        {" "}Select a shape or use the reporting-unit menu above. Shapes are from the election publisher’s county diagram, not geographic coordinates. Color marks selection, not a winner.</p>
      {paths.length > 0 ? <svg className={styles.map} viewBox={view.map.viewBox} role="group"
        aria-label={`${countyName} · ${contest.title} · reporting precincts`} aria-describedby="map-note">
        {paths.map(p => <a key={p.id} href={selectionUrl(county.geoid, contest.id, p.id)} aria-label={`View returns for ${p.id}`}
          aria-current={unit?.id === p.id ? "true" : undefined}>
          <title>{p.id}</title><path d={p.d} data-unit={p.id} vectorEffect="non-scaling-stroke" />
        </a>)}
      </svg> : <p>No reviewed map surfaces are available for this contest. Use the table and reporting-unit menu.</p>}
      <p className={styles.hint}>Only matched reporting precincts (Y) are drawn. Administrative units (N) and precincts without a reviewed surface remain table-only.</p>
    </section>

    <section className={styles.panel} aria-labelledby="source-title">
      <h2 id="source-title">Source and edition notes</h2>
      <dl className={styles.notes}>
        <dt>Authority</dt><dd>North Carolina State Board of Elections, county submission</dd>
        <dt>County submission (as printed)</dt><dd>{county.submitted || "Not supplied"}</dd>
        <dt>Edition revision</dt><dd><code>{view.revision}</code></dd>
        <dt>Sources</dt><dd><SourceLink url={county.source} label="County choice totals" /> · <SourceLink url={county.detailSource} label="Reporting-unit detail" /></dd>
      </dl>
      {contest.notes.length > 0 && <ul>{contest.notes.map((note, i) => <li key={i}>{note}</li>)}</ul>}
      <p className={styles.hint}>Edition comparisons and recounts are contest-specific. A matching count is not independent certification, and no statewide winner is inferred here.</p>
    </section>
  </main>;
}
