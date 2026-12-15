import { Suspense } from "react";
import { coverageSelection, coverageUrl, type CoverageSelection } from "@/lib/county-readiness";
import { nationalComparisonYears } from "@/lib/national-county-comparison";
import { stateNameForCode, usStateOptions } from "@/lib/us-states";
import { pageMetadata } from "@/lib/seo";
import { loadCoverage, type CountyReport } from "./load-coverage";
import styles from "./coverage.module.css";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata({
  title: "County election coverage by year",
  description: "Find comparable county results, turnout records and reviewed map links for presidential elections from 2012 through 2024.",
  path: "/readiness/counties",
});

function Filters({ selection }: { selection: CoverageSelection }) {
  return (
    <form action="/readiness/counties" method="get" className={styles.filters}>
      <label>State
        <select name="state" defaultValue={selection.state ?? ""}>
          <option value="">All states + DC</option>
          {usStateOptions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      {(["from", "to"] as const).map(key => (
        <label key={key}>{key === "from" ? "Start year" : "End year"}
          <select name={key} defaultValue={selection[key]}>
            {nationalComparisonYears.map(year => <option key={year}>{year}</option>)}
          </select>
        </label>
      ))}
      <button type="submit">Check coverage</button>
    </form>
  );
}

type ReportProps = { report: CountyReport; selection: CoverageSelection };

function PairSummary({ report, selection }: ReportProps) {
  const { coverage: c, revision, sample } = report;
  const { state, from, to } = selection;
  return (
    <section className={styles.panel} aria-labelledby="pair-coverage">
      <p className={styles.kicker}>{state ? stateNameForCode(state) : "United States"} · {from} to {to} · {revision}</p>
      <h2 id="pair-coverage">{c.matchedCanonicalRows.toLocaleString("en-US")} of {c.canonicalRegistryRows.toLocaleString("en-US")} counties comparable</h2>
      {sample && <p className={styles.warning}>Sample data only. The built-in fallback does not measure published coverage.</p>}
      <dl className={styles.counts}>
        <div><dt>Missing {from} only</dt><dd>{c.missingFromRows}</dd></div>
        <div><dt>Missing {to} only</dt><dd>{c.missingToRows}</dd></div>
        <div><dt>Missing both years</dt><dd>{c.missingBothRows}</dd></div>
        <div><dt>Both present, not comparable</dt><dd>{c.notComparableRows}</dd></div>
      </dl>
      <p>Counts use Compare’s county identifiers before search and outcome filters. A missing match is not zero votes.
        {" "}<a href={coverageUrl(selection, true)}>Open {from}–{to} in Compare</a></p>
      {c.caveats.length > 0 && <details>
        <summary>Coverage notes</summary>
        <ul>{c.caveats.map(note => <li key={note}>{note}</li>)}</ul>
      </details>}
    </section>
  );
}

function StateSummary({ report, selection }: ReportProps) {
  const { priorities, states, years } = report;
  return (
    <section className={styles.panel} aria-labelledby="state-coverage">
      <h2 id="state-coverage">State coverage</h2>
      <p>This table shows the two selected years. Open a state to see all four. Totals include county equivalents
        even when the reporting level prevents a match. Results count usable outcomes; turnout counts include
        ballot records even when no rate is available.</p>
      {priorities.length > 0 && (
        <p><strong>Where to check earlier sources first: </strong>
          {priorities.map(s => stateNameForCode(s.state) + " (" + s.potential + ")").join(", ")}.
          {" "}These counties have usable {selection.to} results but no {selection.from} match.
          Potential pairs require official source and geography review; known duplicates and incompatible levels are excluded.
        </p>
      )}
      <div className={styles.scroll} role="region" aria-label="State coverage counts" tabIndex={0}>
        <table>
          <thead><tr>
            <th scope="col">State</th>
            {years.map(year => <th scope="col" key={year}>{year} results / turnout</th>)}
            <th scope="col">Matched / total</th>
            <th scope="col">Potential pairs</th>
          </tr></thead>
          <tbody>{states.map(s => (
            <tr key={s.state}>
              <th scope="row"><a href={coverageUrl({ ...selection, state: s.state })}>{stateNameForCode(s.state)}</a></th>
              {s.years.map(y => <td key={y.year}>{y.results} / {y.turnout}</td>)}
              <td>{s.matched} / {s.total}</td>
              <td>{report.sample ? "Not evaluated" : s.potential}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function CountyGrid({ report, selection }: ReportProps) {
  const { counties, links, states, page, pages } = report;
  const base = coverageUrl(selection);
  return (
    <section className={styles.panel} aria-labelledby="county-grid">
      <h2 id="county-grid">Coverage by election year</h2>
      <p>Open a county for vote counts, denominator notes and source records. Map links check a reviewed layer in the workspace;
        availability for each reporting unit is verified there. Scroll across for more years.</p>
      <div className={styles.scroll} tabIndex={0} role="region" aria-label="County coverage matrix">
        <table>
          <thead><tr>
            <th scope="col">County / FIPS</th>
            {states[0]?.years.map(y => <th scope="col" key={y.year}>{y.year}
              <small>{y.results} results · {y.turnout} turnout records</small>
            </th>)}
          </tr></thead>
          <tbody>{counties.map(({ ref, cells, gap }) => {
            const profile = "/county/" + ref.fips;
            const maps = links?.get(ref.fips);
            return (
              <tr key={ref.fips}>
                <th scope="row">
                  <a href={profile + "#county-coverage"}>{ref.displayName}</a>
                  <small>{ref.fips}</small>
                  {!gap && <a href={coverageUrl(selection, true, ref.fips)}>Compare {selection.from}–{selection.to}</a>}
                </th>
                {cells.map(cell => {
                  const map = maps?.find(m => m.year === cell.year);
                  return (
                    <td key={cell.year}>
                      <strong className={cell.comparable ? styles.good : styles.warning}>{cell.result}</strong>
                      {cell.source ? <a href={cell.source} target="_blank" rel="noreferrer">Result source</a>
                        : cell.snapshot ? <small>Source link unavailable</small> : null}
                      <a href={profile + "#turnout-" + cell.year}>{cell.turnout}</a>
                      {map && map.href !== null ? <a href={map.href}>Check {map.label} map · {map.boundaryVintage}</a>
                        : <small>Map: {map?.reason ?? "Publication could not be verified."}</small>}
                    </td>
                  );
                })}
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <nav aria-label="County pages" className={styles.pages}>
        {page > 1 && <a href={base + "&page=" + (page - 1) + "#county-grid"}>Previous counties</a>}
        <span>Page {page} of {pages}</span>
        {page < pages && <a href={base + "&page=" + (page + 1) + "#county-grid"}>Next counties</a>}
      </nav>
      <a href={coverageUrl({ ...selection, state: undefined })}>All states for this pair</a>
    </section>
  );
}

async function Results({ selection, page }: { selection: CoverageSelection; page: number }) {
  let report;
  try {
    report = await loadCoverage(selection, page);
  } catch {
    return <p role="alert">Coverage could not be verified at a single data revision. Reload this page to retry.</p>;
  }
  return <>
    <PairSummary report={report} selection={selection} />
    {selection.state ? <CountyGrid report={report} selection={selection} /> : <StateSummary report={report} selection={selection} />}
  </>;
}

export default async function CountyReadinessPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const selection = coverageSelection(query);
  const page = Number(query.page);
  return (
    <main className={styles.shell}>
      <a href="/readiness">← Data Readiness</a>
      <h1>County coverage by year</h1>
      <p>Check which presidential results can be compared and where turnout records or local maps are available.</p>
      <Filters selection={selection ?? { from: 2012, to: 2024 }} />
      {selection ? <Suspense fallback={<p role="status">Checking county coverage…</p>}>
        <Results selection={selection} page={Number.isSafeInteger(page) && page > 0 ? page : 1} />
      </Suspense> : <p role="alert">Choose a valid state or all states and two election years, earlier year first.</p>}
    </main>
  );
}
