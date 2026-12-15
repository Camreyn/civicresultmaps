import registry from "../../../../data/precinct-geometry-manifests.json";
import { countyDetailCoverage } from "@/lib/county-detail-links";
import { resultCoverage } from "@/lib/county-readiness";
import { publicSourceUrl } from "@/lib/seo";
import type { CountyProfile } from "@/lib/county-profile-core";
import { isPrecinctGeometryManifestPublished } from "@/lib/data-access";
import { listPrecinctGeometryManifestViews } from "@/lib/precinct-geography";
import styles from "./county-profile.module.css";

export async function LocalDetailLinks({ profile }: { profile: CountyProfile }) {
  let coverage: Awaited<ReturnType<typeof countyDetailCoverage>>;
  try {
    const layers = listPrecinctGeometryManifestViews(registry, { state: profile.state });
    const history = profile.history.map(({ year, leader }) => ({ year, available: leader !== null }));
    coverage = await countyDetailCoverage({ ...profile, history }, layers, isPrecinctGeometryManifestPublished);
  } catch {
    coverage = profile.history.map(({ year }) => ({ year, href: null, reason: "Publication could not be verified." }));
  }
  const links = coverage.filter(row => row.href !== null);
  const unavailable = coverage.filter(row => row.href === null);
  return (
    <>
      <div className={styles.tableWrap} role="region" tabIndex={0} aria-label="Election coverage details">
        <table className={styles.coverageTable}>
          <thead><tr>
            <th scope="col">Year</th><th scope="col">Presidential result</th>
            <th scope="col">Turnout</th><th scope="col">Reviewed local map</th>
          </tr></thead>
          <tbody>{profile.history.map(row => {
            const turnout = profile.turnoutHistory.find(t => t.year === row.year);
            const map = coverage.find(m => m.year === row.year);
            const result = resultCoverage(row, row.leader !== null);
            const participation = !turnout?.available
              ? turnout && turnout.rowCount > 1 ? "Multiple matches" : "No turnout match"
              : turnout.warningRequired || turnout.turnoutPct == null ? "Ballots · check rate" : "Turnout available";
            return (
              <tr key={row.year}>
                <th scope="row">{row.year}</th>
                <td>
                  <a href={"#result-" + row.year}>
                    {!row.available && !row.source ? row.caveats[0] ?? "No county match" : result}
                  </a>
                  {(row.available || row.source) && !publicSourceUrl(row.source?.sourceUrl) && <small>Source link unavailable</small>}
                </td>
                <td><a href={"#turnout-" + row.year}>{participation}</a></td>
                <td>{map?.href
                  ? <a href={map.href}>Check {row.year} {map.label} detail · {map.boundaryVintage} boundaries</a>
                  : "Not linked"}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {unavailable.length > 0 && (
        <details className={styles.contextNote}>
          <summary>Local map coverage · {links.length} of {coverage.length} years linked</summary>
          <ul>
            {unavailable.map(({ year, reason }) => <li key={year}>{year}: {reason}</li>)}
          </ul>
          The map checks boundaries and local results for the selected county. Other years’ boundaries are not substituted.
        </details>
      )}
    </>
  );
}
