import registry from "../../../../data/precinct-geometry-manifests.json";
import { countyDetailLinks } from "@/lib/county-detail-links";
import type { CountyProfile } from "@/lib/county-profile-core";
import { isPrecinctGeometryManifestPublished } from "@/lib/data-access";
import { listPrecinctGeometryManifestViews } from "@/lib/precinct-geography";
import styles from "./county-profile.module.css";

export async function LocalDetailLinks({ profile }: { profile: CountyProfile }) {
  let links;
  try {
    const layers = listPrecinctGeometryManifestViews(registry, { state: profile.state });
    links = await countyDetailLinks(profile, layers, isPrecinctGeometryManifestPublished);
  } catch {
    return <p className={styles.contextNote}>Local map availability could not be verified.</p>;
  }
  if (!links.length) return null;
  return (
    <nav aria-label="Reviewed local maps" className={styles.actions}>
      {links.map(({ year, label, href }) => (
        <a key={year} href={href}>Check {year} {label} detail</a>
      ))}
    </nav>
  );
}
