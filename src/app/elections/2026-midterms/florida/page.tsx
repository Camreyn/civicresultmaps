import { notFound } from "next/navigation";
import { pageMetadata } from "@/lib/seo";
import { Landing } from "@/app/seo/landing";
import { loadFloridaMidtermRelease } from "@/lib/florida-midterm-release";
import { snapshotVoteLabel } from "@/lib/florida-midterm-snapshot";
import { buildFloridaMidtermMapCounties } from "@/lib/florida-midterm-map";
import { loadFloridaCountyMapGeometry } from "@/lib/florida-midterm-map-geometry";
import { FloridaResultMap } from "./florida-result-map";
import styles from "./snapshot.module.css";

export const dynamic = "force-static";
export const metadata = pageMetadata({
  title: "Florida 2026 midterm result maps and snapshots",
  description: "Interactive county maps and source-linked pooled results for seven Florida counties. Dated snapshots, not live results or statewide completion.",
  path: "/elections/2026-midterms/florida",
});

export default async function FloridaMidtermSnapshotPage() {
  const release = await loadFloridaMidtermRelease();
  if (!release) notFound();
  const shapes = await loadFloridaCountyMapGeometry();
  const mapCounties = buildFloridaMidtermMapCounties(release);
  return <Landing title="Florida 2026 midterm result maps"
    description="November 3, 2026 general election · seven retained county report editions"
    breadcrumbs={[{ name: "Home", path: "/" }, { name: "Elections", path: "/elections" }, { name: "Florida 2026 midterms", path: "/elections/2026-midterms/florida" }]}>
    <FloridaResultMap counties={mapCounties} shapes={shapes} />
    <aside className={styles.notice}>
      <h2>What this release covers</h2>
      <p>This is a separate publication from the <a href="/elections/2026">2026 general-election release hub</a>. These are dated report snapshots, not a live feed, race calls, or a claim that Florida or all county results are complete or certified. The retained package covers seven counties only. Local contest rows cover only the county-reported contest portion; do not add overlapping contests or treat selections as voters.</p>
      <p>Snapshot package published <time dateTime={release.publishedAtCentral}>{release.publishedAtCentral}</time> (America/Chicago). Retained county source editions are dated November 3–13, 2026; source edition times below retain the publisher’s stated time, and unstated time zones remain unknown.</p>
      <p><a href={`/data/midterms/${release.releaseId}.json`} download>Download this reviewed pooled snapshot (JSON)</a>. Source originals and private review records are not included.</p>
      <ul>{release.caveats.map((note) => <li key={note}>{note}</li>)}</ul>
    </aside>
    <nav aria-label="Counties in this release"><ul className={styles.counties}>
      {release.counties.map((county) => <li key={county.geoid}><a href={`#county-${county.geoid}`}>{county.name} County</a></li>)}
    </ul></nav>
    {release.counties.map((county) => <section className={styles.county} id={`county-${county.geoid}`} key={county.geoid}>
      <h2>{county.name} County</h2>
      <p><a data-action-link="source" href={county.sourceUrl}>{county.authority}</a> · {county.sourceEdition}</p>
      <p>Source status: {county.certification.replaceAll("-", " ")}. Verified retained scope: {county.contests.length} contest groups. This does not establish latest certified coverage.</p>
      <ul>{county.caveats.map((note) => <li key={note}>{note}</li>)}</ul>
      {county.contests.map((contest, index) => <details className={styles.contest} key={`${county.geoid}-${index}`}>
        <summary>{contest.title} <span className={styles.kind}>({contest.kind})</span></summary>
        <p>{contest.reportingArea}{contest.publisherId !== null ? ` · Publisher contest ID: ${contest.publisherId}` : " · Publisher contest ID not provided"}</p>
        <div className={styles.tableScroll}><table>
          <caption>{county.name} County · {contest.title} · pooled candidate/choice selections, not ballots cast</caption>
          <thead><tr><th scope="col">Candidate / choice</th><th scope="col">Reported party</th><th scope="col">Votes / reporting status</th></tr></thead>
          <tbody>{contest.choices.map((choice, ordinal) => <tr key={ordinal}>
            <th scope="row">{choice.name}{choice.coverageRole === "printed-noncounting" ? <p>Printed noncounting entry: {choice.coverageNote}</p> : null}</th><td>{choice.party ?? "Not reported"}</td><td>{snapshotVoteLabel(choice)}</td>
          </tr>)}</tbody>
        </table></div>
        <p>{contest.publishedTotal === null ? "No independently reported pooled total supplied; no denominator inferred." : `Publisher’s printed pooled total: ${contest.publishedTotal.toLocaleString("en-US")}. Basis: ${contest.publishedTotalBasis.replaceAll("-", " ")}.`}</p>
        {contest.publishedTotalBasis === "unresolved" ? <p>The printed total’s relationship to operative versus noncounting entries is unresolved; no reconciliation or valid-vote total is inferred.</p> : null}
      </details>)}
    </section>)}
  </Landing>;
}
