import type { Metadata } from "next";
import { Suspense } from "react";
import { countyTrends } from "@/lib/county-trends";
import { profileReturnLink } from "@/lib/county-navigation";
import { workspaceNavigationHref } from "@/lib/workspace-navigation";
import type { CountyProfileYear, CountySourceReference } from "@/lib/county-profile-core";
import { LocalDetailLinks } from "./local-detail-links";
import { pageMetadata, publicSourceUrl } from "@/lib/seo";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Database,
  ExternalLink,
  MapPinned,
  Search,
  ShieldCheck,
  Vote,
} from "lucide-react";
import { ResultSharing } from "@/app/result-sharing";
import { CountyCardShare } from "@/app/county-card-share";
import { CountyNeighbors } from "@/app/county/county-neighbors";
import { countyCardImage } from "@/lib/county-card";
import { GlobalCountySearch } from "@/app/global-county-search";
import { findCanonicalCountyByFips } from "@/lib/county-search";
import { countyByTag } from "@/lib/seo-geography";
import { loadCountyProfile } from "@/lib/county-profile";
import {
  formatIndicatorScopeSummary,
  presentIndicatorScope,
  summarizeIndicatorScopes,
} from "@/lib/indicator-presentation";
import type { DataConfidence } from "@/lib/data-confidence";
import { citeCountyYear, countyTurnoutInputs } from "@/lib/result-sharing";
import { turnoutStep } from "@/lib/result-verification";
import styles from "./county-profile.module.css";
import { CountyHistoryCards, CountyResultAtAGlance } from "../county-result-summary";

type CountyPageProps = {
  params: Promise<{ fips: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: CountyPageProps): Promise<Metadata> {
  const { fips } = await params;
  const county = findCanonicalCountyByFips(fips);
  if (!county) {
    return {
      title: "County profile not found",
      robots: { follow: false, index: false },
    };
  }
  return pageMetadata({
    title: `${county.displayName}, ${county.state} election profile`,
    description: `Presidential vote history, turnout, provenance, equipment context, and advisory review context for ${county.displayName}, FIPS ${county.fips}.`,
    path: `/county/${county.fips}`,
    image: countyCardImage(county.fips, county.displayName),
  });
}

function formatNumber(value: number | null) {
  return value === null ? "Unavailable" : value.toLocaleString("en-US");
}

function formatPct(value: number | null) {
  return value === null ? "Unavailable" : `${value.toFixed(2)}%`;
}

function confidenceClass(confidence: DataConfidence) {
  return `${styles.confidence} ${styles[`confidence_${confidence.level}`] ?? ""}`;
}

function ConfidenceBadge({ confidence }: { confidence: DataConfidence }) {
  return (
    <span className={confidenceClass(confidence)} title={[confidence.description, confidence.caveat].filter(Boolean).join(" ")}>
      {confidence.shortLabel}
    </span>
  );
}

function points(value: number) {
  return `${value > 0 ? "+" : ""}${value.toFixed(2)} pp`;
}

function SourceLink({ source }: { source: CountySourceReference }) {
  const href = publicSourceUrl(source.sourceUrl);
  if (!href) return <span className={styles.muted}>{source.title || source.id}</span>;
  return (
    <a data-action-link="source" className={styles.sourceLink} href={href} rel="noreferrer" target="_blank">
      {source.title}
      <ExternalLink aria-hidden size={12} />
    </a>
  );
}

export default async function CountyPage({ params, searchParams }: CountyPageProps) {
  const [{ fips }, query] = await Promise.all([params, searchParams]);
  if (!/^\d{5}$/.test(fips)) notFound();
  const profile = await loadCountyProfile(fips, "all");
  if (!profile) notFound();

  const semanticCounty = countyByTag(profile.jurisdictionTag);
  const availableYears = profile.history.filter((row) => row.available).length;
  const advisorySummary = summarizeIndicatorScopes(profile.advisoryIndicators);
  const { voteChanges, turnoutChanges } = countyTrends(profile);
  const back = profileReturnLink(profile.state, profile.fips, query);
  const map = { state: profile.state, tab: "map", fips: profile.fips, year: 2024 } as const;
  const stateHref = workspaceNavigationHref(map);
  const current = profile.history.find(row => row.year === 2024);
  const compareHref = (from: number, to: number) =>
    `/compare?from=${from}&to=${to}&state=${profile.state}&fips=${profile.fips}`;

  return (
    <main className={styles.shell}>

      <div className={styles.content}>
        {back && (
          <a className={styles.sourceLink} href={back.href}>
            <ArrowLeft aria-hidden size={15} /> {back.label}
          </a>
        )}
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>{profile.stateName} · {profile.geographyLevel.replaceAll("_", " ")}</p>
            <h1>{profile.displayName}</h1>
            <div className={styles.identity}>
              <code>FIPS {profile.fips}</code>
              <code>{profile.jurisdictionTag}</code>
              <ConfidenceBadge confidence={profile.confidence} />
            </div>
            {profile.aliases.length ? (
              <p className={styles.aliases}><strong>Also indexed as:</strong> {profile.aliases.join(", ")}</p>
            ) : null}
            <p className={styles.lede}>
              A permanent, source-linked view of the county&apos;s 2012, 2016, 2020, and 2024 presidential history,
              turnout, election-administration context, and non-conclusive review signals.
            </p>
            <div className={styles.actions}>
              {semanticCounty ? <a href={semanticCounty.path}>County data guide and election results</a> : null}
              <a className={styles.primaryAction} href={stateHref} data-action-link="county-map">
                <MapPinned aria-hidden size={16} /> Open interactive state map <ArrowUpRight aria-hidden size={14} />
              </a>
              <a href="#turnout-context">Turnout history</a>
              <a href="#county-coverage">Coverage by year</a>
              {profile.equipment.length > 0 && <a href="#equipment-context">Voting equipment</a>}
              {profile.sources.length > 0 && <a href="#profile-provenance">Sources</a>}
            </div>
            <CountyCardShare fips={profile.fips} path={`/county/${profile.fips}`} />
          </div>
          <aside className={styles.heroSearch}>
            <Search aria-hidden size={20} />
            <div>
              <h2>Find another county</h2>
              <p>Search the current canonical registry by name, alias, state, or FIPS.</p>
            </div>
            <GlobalCountySearch defaultState={profile.state} key={"county-profile-search-" + profile.state} label="County search" />
          </aside>
        </section>

        {current ? <CountyResultAtAGlance history={current} /> : null}
        {profile.caveats.length ? (
          <section aria-labelledby="geography-notes" className={styles.notice}>
            <ShieldCheck aria-hidden size={20} />
            <div>
              <h2 id="geography-notes">Coverage and geography notes</h2>
              <ul>{profile.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}</ul>
            </div>
          </section>
        ) : null}

        <section aria-labelledby="county-coverage" className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 id="county-coverage">Coverage by year</h2>
            <span>{profile.dataRevision === "seed-data" ? "Sample data" : profile.dataRevision}</span>
          </div>
          <Suspense fallback={<p className={styles.contextNote}>Checking local maps…</p>}>
            <LocalDetailLinks profile={profile} />
          </Suspense>
          <a className={styles.sourceLink} href={`/readiness/counties?state=${profile.state}`}>
            Check Compare coverage for {profile.stateName}
          </a>
          {" · "}<a className={styles.sourceLink} href="/methodology/source-status-and-missing-results">How to read missing results</a>
        </section>

        <CountyNeighbors fips={profile.fips} />

        <section aria-labelledby="presidential-history" className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <p className={styles.eyebrow}>Presidential results</p>
              <h2 id="presidential-history">2012–2024 county history</h2>
            </div>
            <span>{availableYears} of {profile.history.length} years available</span>
          </div>
          {voteChanges.length ? (
            <div className={styles.changes}>
              {voteChanges.map(({ from, to, dem, rep }) => (
                <a key={to} href={compareHref(from, to)}>
                  <BarChart3 aria-hidden size={16} /> Compare {from}–{to}
                  <span className={styles.demText}>Democratic {points(dem)}</span>
                  <span className={styles.repText}>Republican {points(rep)}</span>
                </a>
              ))}
            </div>
          ) : <p className={styles.empty}>Two comparable county results are needed to show changes in vote share.</p>}
          <p><a className={styles.sourceLink} href={compareHref(2020, 2024) + "&mapMode=swing"}>Explore the 2020–2024 margin swing map</a></p>
          <CountyHistoryCards
            history={profile.history}
            yearHref={(year: CountyProfileYear) => workspaceNavigationHref({ ...map, year })}
          />
          <div className={styles.tableWrap}>
            <table className={styles.resultsTable}>
              <thead>
                <tr>
                  <th>Year</th>
                  <th>Democratic</th>
                  <th>Republican</th>
                  <th>Other</th>
                  <th>Total</th>
                  <th>Winner / margin</th>
                  <th>Confidence</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {profile.history.map((row) => (
                  <tr key={row.year} id={`result-${row.year}`}>
                    <th scope="row">
                      {row.available ? <a className={styles.sourceLink} href={workspaceNavigationHref({ ...map, year: row.year })}>
                        {row.year} <MapPinned aria-label="Open map" size={14} />
                      </a> : row.year}
                    </th>
                    <td className={styles.demCell}>
                      <strong>{formatNumber(row.demVotes)}</strong>
                      <small>{row.candidateLabels.dem} · {formatPct(row.demSharePct)}</small>
                    </td>
                    <td className={styles.repCell}>
                      <strong>{formatNumber(row.repVotes)}</strong>
                      <small>{row.candidateLabels.rep} · {formatPct(row.repSharePct)}</small>
                    </td>
                    <td>{formatNumber(row.otherVotes)}</td>
                    <td><strong>{formatNumber(row.totalVotes)}</strong></td>
                    <td>
                      {row.candidateDetailSuppressed ? "Candidate detail withheld" : row.leader === "Tie" ? "Tie" : row.leader ? (
                        <span className={row.leader === "Democratic" ? styles.demText : row.leader === "Republican" ? styles.repText : ""}>
                          {row.leader} +{formatNumber(row.marginVotes)} ({formatPct(row.marginPct)})
                        </span>
                      ) : <span className={styles.muted}>{row.totalVotes === 0 ? "No votes reported" : "Winner unavailable"}</span>}
                    </td>
                    <td><ConfidenceBadge confidence={row.confidence} /></td>
                    <td className={styles.resultSource}>
                      {row.source ? <SourceLink source={row.source} /> : <span className={styles.muted}>Unavailable</span>}
                      {(row.available || row.candidateDetailSuppressed) && (
                        <ResultSharing
                          href={`/county/${profile.fips}#result-${row.year}`}
                          revision={profile.dataRevision}
                          results={[citeCountyYear(profile, row)]}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.footnote}>
            Changes are in percentage points (pp) of all presidential votes, using the displayed shares.
            “Other” includes all other loaded presidential candidates and write-ins. Margin is the absolute gap between the
            Democratic and Republican vote buckets, divided by all loaded presidential votes.
          </p>
        </section>

        <section aria-labelledby="turnout-context" className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <p className={styles.eyebrow}>Participation</p>
              <h2 id="turnout-context">Turnout history</h2>
            </div>
            <span>{profile.turnoutHistory.filter(row => row.available).length} of {profile.turnoutHistory.length} years available</span>
          </div>
          <div className={styles.turnoutGrid}>
            {profile.turnoutHistory.map(row => {
              const delta = turnoutChanges.find(change => change.to === row.year);
              const inputs = countyTurnoutInputs(row);
              return (
                <article id={`turnout-${row.year}`} key={row.year}>
                  <header><strong>{row.year}</strong><ConfidenceBadge confidence={row.confidence} /></header>
                  {row.available && (
                    <dl className={styles.metricGrid}>
                      <div><dt>Ballots cast</dt><dd>{formatNumber(row.ballotsCast)}</dd></div>
                      <div><dt>Turnout denominator</dt><dd>{formatNumber(row.registeredVoters)}</dd></div>
                      <div><dt>Turnout rate</dt><dd>{formatPct(row.turnoutPct)}</dd></div>
                      <div><dt>Reporting grain</dt><dd>{row.level.replaceAll("_", " ")}</dd></div>
                    </dl>
                  )}
                  {delta && (
                    <p className={styles.turnoutChange}>
                      Since {delta.from}: {delta.ballots > 0 ? "+" : ""}{formatNumber(delta.ballots)} ballots ·{" "}
                      {delta.rate === null ? "Rates not comparable" : points(delta.rate)}
                    </p>
                  )}
                  {row.denominatorNotes.map(note => <p className={styles.contextNote} key={note}>{note}</p>)}
                  {inputs && (
                    <details className={styles.contextNote}>
                      <summary>How to verify turnout</summary>
                      <a className={styles.sourceLink} href="/methodology/comparing-turnout-denominators">Compare turnout denominators</a>
                      Ballots cast ÷ turnout denominator × 100, rounded to two decimals.
                      <p>{turnoutStep(inputs).formula}</p>
                    </details>
                  )}
                  {row.source && <SourceLink source={row.source} />}
                </article>
              );
            })}
          </div>
          <p className={styles.footnote}>
            Ballots cast count participation, not just votes for president. Rate changes require matching reporting
            levels and denominator notes, positive denominators and no source warning.
          </p>
        </section>

        <section aria-labelledby="vote-method-context" className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <p className={styles.eyebrow}>Administration context</p>
              <h2 id="vote-method-context">Vote methods</h2>
            </div>
            <Vote aria-hidden size={20} />
          </div>
          {profile.voteMethods.length ? (
            <div className={styles.contextList}>
              {profile.voteMethods.map((row) => (
                <article key={row.id}>
                  <span><strong>{row.methodLabel}</strong><ConfidenceBadge confidence={row.confidence} /></span>
                  <dl>
                    <div><dt>Voters</dt><dd>{formatNumber(row.voters)}</dd></div>
                    <div><dt>Share</dt><dd>{formatPct(row.methodSharePct)}</dd></div>
                  </dl>
                  <small>{[row.sourceField, row.confidence.caveat || row.valueStatus].filter(Boolean).join(" · ")}</small>
                  {publicSourceUrl(row.sourceUrl) ? <a data-action-link="source" href={row.sourceUrl} rel="noreferrer" target="_blank">Open source <ExternalLink aria-hidden size={11} /></a> : null}
                </article>
              ))}
            </div>
          ) : <p className={styles.empty}>No county-tagged vote-method rows are available.</p>}
        </section>

        <section aria-labelledby="equipment-context" className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <p className={styles.eyebrow}>Administration context</p>
              <h2 id="equipment-context">Voting equipment</h2>
            </div>
            <span>{profile.equipment.length} source-linked {profile.equipment.length === 1 ? "row" : "rows"}</span>
          </div>
          {current?.available && profile.equipment.length > 0 && (
            <a className={styles.sourceLink} href={workspaceNavigationHref({ ...map, mode: "equipment" })}>Open 2024 equipment map</a>
          )}
          <p className={styles.contextNote}>
            Equipment metadata is jurisdiction context only. It is not a vote or turnout row, does not prove or disprove an
            advisory signal, and does not guarantee every precinct or ballot mode used one identical setup.
          </p>
          {profile.equipment.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.compactTable}>
                <thead><tr><th>Vendor</th><th>System</th><th>Type / use</th><th>Paper record</th><th>Tabulation</th><th>Confidence</th><th>Source</th></tr></thead>
                <tbody>
                  {profile.equipment.map((row) => (
                    <tr key={row.id}>
                      <td>{row.vendor || "—"}</td>
                      <td>{row.systemName || "—"}{row.uniformityNote && <p className={styles.contextNote}>{row.uniformityNote}</p>}</td>
                      <td>{[row.equipmentType, row.usage].filter(Boolean).join(" · ") || "—"}</td>
                      <td>{row.paperRecord || "—"}</td>
                      <td>{row.tabulation || "—"}</td>
                      <td><ConfidenceBadge confidence={row.confidence} /></td>
                      <td>{publicSourceUrl(row.sourceUrl) ? <a data-action-link="source" className={styles.iconLink} href={row.sourceUrl} rel="noreferrer" target="_blank">Source <ExternalLink aria-hidden size={11} /></a> : <span className={styles.muted}>{row.sourceId}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className={styles.empty}>No county-tagged equipment context is available.</p>}
        </section>

        <section aria-labelledby="advisory-context" className={`${styles.panel} ${styles.advisoryPanel}`}>
          <div className={styles.panelHead}>
            <div>
              <p className={styles.eyebrow}>Review context</p>
              <h2 id="advisory-context">Advisory indicators</h2>
            </div>
            <span>{formatIndicatorScopeSummary(advisorySummary)}</span>
          </div>
          <p className={styles.advisoryCaveat}>
            These calculated indicators are prompts for checking source data, reporting grain, denominators, and local context.
            They are not evidence or findings of fraud, misconduct, or an incorrect election outcome.
          </p>
          {profile.advisoryIndicators.length ? (
            <div className={styles.advisoryGrid}>
              {profile.advisoryIndicators.map((indicator) => (
                <article key={indicator.id}>
                  <span className={styles.scopeKind}>{presentIndicatorScope(indicator).kind}</span>
                  <strong className={styles.scopeName}>Scope: {presentIndicatorScope(indicator).name}</strong>
                  <span>{indicator.type.replaceAll("_", " ")} · severity {indicator.severity.toFixed(2)}</span>
                  <h3>{indicator.label}</h3>
                  <p>{indicator.summary}</p>
                  {indicator.detail ? <details><summary>Calculation detail</summary><p>{indicator.detail}</p></details> : null}
                </article>
              ))}
            </div>
          ) : <p className={styles.empty}>No county-tagged advisory indicators are currently published for this profile.</p>}
        </section>

        <section aria-labelledby="profile-provenance" className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <p className={styles.eyebrow}>Traceability</p>
              <h2 id="profile-provenance">Sources and provenance</h2>
            </div>
            <span>{profile.sources.length} referenced {profile.sources.length === 1 ? "source" : "sources"}</span>
          </div>
          <div className={styles.provenanceGrid}>
            <article>
              <span>Canonical geography</span>
              <h3>{profile.displayName} · {profile.jurisdictionTag}</h3>
              <p>Geometry registry artifact: <code>{profile.geometrySource}</code></p>
            </article>
            {profile.sources.map((source) => (
              <article key={JSON.stringify([source.year, source.id, source.sourceUrl])}>
                <span>{source.year} · {source.category}</span>
                <h3>{source.title}</h3>
                <p>{source.authority}</p>
                <small>{source.confidence}</small>
                {publicSourceUrl(source.sourceUrl) ? <a data-action-link="source" href={source.sourceUrl} rel="noreferrer" target="_blank">Open source <ExternalLink aria-hidden size={12} /></a> : <code>{source.id}</code>}
              </article>
            ))}
          </div>
        </section>

        <footer className={styles.footer}>
          <a href={back?.href ?? stateHref}><ArrowLeft aria-hidden size={14} /> {back?.label ?? "Open state map"}</a>
          <a href={`/api/counties/${profile.fips}`}>County profile JSON <Database aria-hidden size={14} /></a>
        </footer>
      </div>
    </main>
  );
}
