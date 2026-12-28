import { pageMetadata } from "@/lib/seo";
import { stateNameForCode } from "@/lib/us-states";
import { latestMidtermReleases, midtermEvent, midtermReleasePath, statusDescriptions, type MidtermRelease } from "@/lib/midterm-releases";
import { publicMidtermReleases } from "@/lib/public-midterm-releases";
import { ReleaseResults } from "./release-results";
import styles from "../../platform-pages.module.css";

export const metadata = pageMetadata({
  title: "2026 general election releases",
  description: "Check publication status, certification evidence and source revisions for the November 2026 general election.",
  path: "/elections/2026",
});

function Time({ value }: { value: string }) {
  return <time dateTime={value}>{value.replace("T", " ").replace(/(\.000)?Z$/, " UTC")}</time>;
}

function ReleaseCard({ release, current, prior }: { release: MidtermRelease; current: boolean; prior?: MidtermRelease }) {
  return (
    <article className={styles.card} style={{ overflowWrap: "anywhere", minWidth: 0 }} id={`release-${release.id}`}>
      <span className={styles.cardLabel}>{stateNameForCode(release.state)} · {release.reportingGrain.replaceAll("_", " ")}</span>
      <h3>{release.contestTitle}</h3>
      <div className={styles.badges}>
        <span className={styles.badge}>{current ? "Latest release" : "Superseded"}</span>
        {release.resultStatus === "corrected" && <span className={styles.badge}>Corrected</span>}
        <span className={release.certificationStatus === "certified" ? styles.status : styles.badge}>
          {release.certificationStatus}
        </span>
      </div>
      <p>Published <Time value={release.publishedAt} /></p>
      <p>{release.coverageNote}</p>
      {release.correctionNote && <p><strong>Correction:</strong> {release.correctionNote}</p>}
      {release.supersedes && <p>Replaces <a href={`#release-${release.supersedes}`}>{release.supersedes}</a></p>}
      <ReleaseResults release={release} prior={prior} />
      <p><a href={release.statusSourceUrl}>Status evidence</a> · checked <Time value={release.statusCheckedAt} /></p>
      {release.certificationEvidenceUrl && (
        <p><a href={release.certificationEvidenceUrl}>Certification record</a></p>
      )}
      <details>
        <summary>Source revisions ({release.sourceRevisions.length})</summary>
        <ul>
          {release.sourceRevisions.map(source => (
            <li key={source.sourceId}>
              <a href={source.sourceUrl}>{source.authority}</a> · {source.sourceId}
              <div>Updated by source: {source.sourceUpdatedAt ? <Time value={source.sourceUpdatedAt} /> : "Not recorded"}</div>
              <div>Retrieved <Time value={source.retrievedAt} /></div>
              <div>Parser: {source.parser}</div>
              <code className={styles.fingerprint}>SHA-256: {source.sourceSha256}</code>
            </li>
          ))}
        </ul>
      </details>
      <div className={styles.actions}>
        <a className={styles.secondaryButton} href={`${midtermReleasePath}?releaseId=${release.id}`}>Release JSON · {release.id}</a>
      </div>
    </article>
  );
}

export default function MidtermReleasesPage() {
  const latest = latestMidtermReleases(publicMidtermReleases);
  const currentIds = new Set(latest.map(release => release.id));
  const byId = new Map(publicMidtermReleases.map(release => [release.id, release]));
  return (
    <main className={styles.shell}>
      <div className={styles.main}>
        <section className={styles.hero}>
          <div>
            <p className={styles.eyebrow}><time dateTime={midtermEvent.date}>November 3, 2026</time> · General election</p>
            <h1>2026 election releases</h1>
            <p className={styles.lede}>
              Check each contest and reporting level separately. When two consecutive reports cover the same
              units and choices, compare their vote totals. A correction does not imply certification.
            </p>
            <div className={styles.actions}>
              <a className={styles.secondaryButton} href={midtermReleasePath + "?view=history"}>Release history (JSON)</a>
              <a className={styles.secondaryButton} href="/releases">Other data releases</a>
            </div>
          </div>
          <aside className={styles.heroCard} aria-label="Publication status">
            <span>Publication status</span>
            {latest.length ? (
              <>
                <strong>Latest publication: <Time value={latest[0].publishedAt} /></strong>
                <p>Earlier versions remain available below. The latest release may still be unofficial.</p>
              </>
            ) : (
              <>
                <strong>No general releases in the public catalog yet</strong>
                <p>The reviewed general-election catalog is empty. A separate Florida retained snapshot is published below; this status does not describe whether election offices have reported results. Missing results are not zero votes.</p>
              </>
            )}
          </aside>
        </section>
        <section className={styles.section} aria-labelledby="published-snapshots">
          <div className={styles.sectionHead}><h2 id="published-snapshots">Published separate snapshots</h2></div>
          <article className={styles.card}>
            <h3><a href="/elections/2026-midterms/florida">Florida 2026 retained snapshot — seven counties</a></h3>
            <p>This is a separate reviewed publication, not a general-release catalog entry and not a statewide Florida result. It contains dated retained report editions for seven counties only.</p>
            <p>Published <time dateTime="2026-12-03T20:10:10-06:00">December 3, 2026, 8:10:10 p.m. Central</time>. The retained county source editions are dated November 3–13, 2026; source time-zone and date details remain as stated by each publisher.</p>
            <p>Scope limits: pooled candidate/choice selections from county-reported contest portions only. This is not a live feed, race call, statewide completion, or latest certified result.</p>
            <p><a className={styles.secondaryButton} href="/elections/2026-midterms/florida">Open the Florida snapshot</a></p>
          </article>
        </section>
        {publicMidtermReleases.length > 0 && (
          <section className={styles.section} aria-labelledby="history">
            <div className={styles.sectionHead}><h2 id="history">Release history</h2></div>
            <div className={styles.grid}>
              {publicMidtermReleases.map(release => (
                <ReleaseCard key={release.id} release={release} current={currentIds.has(release.id)}
                  prior={release.supersedes ? byId.get(release.supersedes) : undefined} />
              ))}
            </div>
          </section>
        )}
        <section className={styles.section} aria-labelledby="labels">
          <div className={styles.sectionHead}><h2 id="labels">What the labels mean</h2></div>
          <div className={styles.grid}>
            {Object.entries(statusDescriptions).map(([status, description]) => (
              <article key={status} className={styles.card}>
                <h3>{status[0].toUpperCase() + status.slice(1)}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
