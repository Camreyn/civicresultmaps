import registry from "../../../../data/precinct-geometry-manifests.json";
import { countyDetailCoverage } from "@/lib/county-detail-links";
import type { CountyProfile } from "@/lib/county-profile-core";
import { isPrecinctGeometryManifestPublished } from "@/lib/data-access";
import { listPrecinctGeometryManifestViews } from "@/lib/precinct-geography";
import styles from "./county-profile.module.css";

export async function LocalDetailLinks({ profile }: { profile: CountyProfile }) {
  let coverage;
  try {
    const layers = listPrecinctGeometryManifestViews(registry, { state: profile.state });
    coverage = await countyDetailCoverage(profile, layers, isPrecinctGeometryManifestPublished);
  } catch {
    return <p className={styles.contextNote}>Local map availability could not be verified.</p>;
  }
  const links = coverage.filter(row => row.href !== null);
  const unavailable = coverage.filter(row => row.href === null);
  return (
    <>
      {links.length > 0 && (
        <nav aria-label="Reviewed local maps" className={styles.actions}>
          {links.map(({ year, label, href, boundaryVintage }) => (
            <a key={year} href={href}>Check {year} {label} detail · {boundaryVintage} boundaries</a>
          ))}
        </nav>
      )}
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
