import type { CountyElectionHistory, CountyProfileYear } from "@/lib/county-profile-core";
import { PRIVACY_SUPPRESSED_TOTAL_LABEL } from "@/lib/result-row-summary";
import { publicSourceUrl } from "@/lib/seo";
import type { SeoCandidateRow } from "@/lib/seo-data";
import styles from "./county-result-summary.module.css";

type CandidateTone = "dem" | "rep" | "other";

type Candidate = {
  label: string;
  tone: CandidateTone;
  votes: number | null;
  sharePct: number | null;
};

type SourceLink = {
  href: string | null;
  label: string;
};

type ResultSnapshot = {
  available: boolean;
  candidates: Candidate[];
  caveats: string[];
  detailSuppressed: boolean;
  marginPct: number | null;
  marginVotes: number | null;
  outcome: string;
  sourceLinks: SourceLink[];
  totalVotes: number | null;
};

type CountyResultAtAGlanceProps = {
  history?: CountyElectionHistory;
  rows?: SeoCandidateRow[];
  caveats?: string[];
  heading?: string;
};

function isVoteCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function formatCount(value: number | null) {
  return value === null ? "Unavailable" : value.toLocaleString("en-US");
}

function formatShare(value: number | null) {
  return value === null ? "Unavailable" : `${value.toFixed(2)}%`;
}

function candidateToneFromParty(party: string): CandidateTone {
  const normalized = party.trim().toUpperCase();
  if (["D", "DEM", "DEMOCRATIC", "DFL"].includes(normalized)) return "dem";
  if (["R", "REP", "REPUBLICAN"].includes(normalized)) return "rep";
  return "other";
}

function uniqueStrings(values: Array<string | null | undefined>) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value))));
}

function sourceLinksFromHistory(history: CountyElectionHistory): SourceLink[] {
  if (!history.source) return [];
  return [{ href: publicSourceUrl(history.source.sourceUrl), label: history.source.title }];
}

function snapshotFromHistory(history: CountyElectionHistory): ResultSnapshot {
  const detailSuppressed = Boolean(history.candidateDetailSuppressed);
  const available = history.available && !detailSuppressed;
  const candidates: Candidate[] = available
    ? [
        { label: history.candidateLabels.dem, tone: "dem", votes: history.demVotes, sharePct: history.demSharePct },
        { label: history.candidateLabels.rep, tone: "rep", votes: history.repVotes, sharePct: history.repSharePct },
        ...(history.otherVotes === null
          ? []
          : [{
              label: "Other candidates",
              tone: "other" as const,
              votes: history.otherVotes,
              sharePct: isVoteCount(history.otherVotes) && isVoteCount(history.totalVotes) && history.totalVotes > 0
                ? Number(((history.otherVotes / history.totalVotes) * 100).toFixed(2))
                : null,
            }]),
      ]
    : [];

  const outcome = detailSuppressed
    ? "Candidate detail withheld"
    : !history.available
      ? "Unavailable"
      : history.totalVotes === 0
        ? "No votes reported"
        : history.leader === "Tie"
          ? "Tie"
          : history.leader
            ? `${history.leader} lead`
          : "Winner unavailable";

  return {
    available,
    candidates,
    caveats: history.caveats,
    detailSuppressed,
    marginPct: available ? history.marginPct : null,
    marginVotes: available ? history.marginVotes : null,
    outcome,
    sourceLinks: sourceLinksFromHistory(history),
    totalVotes: history.available || detailSuppressed ? history.totalVotes : null,
  };
}

function snapshotFromRows(rows: SeoCandidateRow[]): ResultSnapshot {
  const suppressed = rows.filter((row) => row.candidate.trim() === PRIVACY_SUPPRESSED_TOTAL_LABEL);
  const validRows = rows.filter((row) => isVoteCount(row.votes));
  const candidateNames = validRows.map((row) => row.candidate.trim()).filter(Boolean);
  const duplicateCandidateNames = new Set(candidateNames).size !== candidateNames.length;
  const hasGroupedOther = candidateNames.some((name) => /^(other|other candidates|write[- ]?in)$/i.test(name));
  const detailSuppressed = suppressed.length > 0;
  const allRowsValid = rows.length > 0 && validRows.length === rows.length && candidateNames.length === rows.length;
  const canSummarize = allRowsValid && !detailSuppressed && !duplicateCandidateNames;
  const canReportLead = canSummarize && !hasGroupedOther;
  const totalVotes = canSummarize
    ? validRows.reduce((sum, row) => sum + row.votes, 0)
    : detailSuppressed && suppressed.length === 1 && validRows.length === 1 ? suppressed[0].votes : null;
  const ranked = canSummarize
    ? [...validRows].sort((left, right) => right.votes - left.votes || left.candidate.localeCompare(right.candidate))
    : [];
  const tiedForLead = ranked.length > 1 && ranked[0].votes === ranked[1].votes;
  const marginVotes = canReportLead && totalVotes !== null && totalVotes > 0 && ranked.length > 1
    ? ranked[0].votes - ranked[1].votes
    : null;
  const marginPct = marginVotes !== null && totalVotes
    ? Number(((marginVotes / totalVotes) * 100).toFixed(2))
    : null;
  const sourceLinks = Array.from(new Map(rows.map((row) => {
    const href = publicSourceUrl(row.sourceUrl);
    return [row.sourceId || row.sourceTitle || row.id, { href, label: row.sourceTitle || row.authority || "Source record" }];
  })).values());
  const candidates: Candidate[] = detailSuppressed ? [] : validRows.map((row) => ({
    label: row.candidate,
    tone: candidateToneFromParty(row.party),
    votes: row.votes,
    sharePct: canSummarize && totalVotes !== null && totalVotes > 0
      ? Number(((row.votes / totalVotes) * 100).toFixed(2))
      : null,
  }));
  const caveats = uniqueStrings([
    "Candidate shares and the listed-candidate margin use only the county-grain rows shown below.",
    detailSuppressed ? "The official source reports a total but withholds candidate detail." : null,
    duplicateCandidateNames ? "Repeated candidate labels prevent a trustworthy candidate summary." : null,
    hasGroupedOther ? "A grouped Other or write-in row prevents a trustworthy winner or margin claim." : null,
    !allRowsValid && !detailSuppressed ? "One or more stored candidate rows has an unavailable vote count." : null,
  ]);

  return {
    available: canSummarize,
    candidates,
    caveats,
    detailSuppressed,
    marginPct,
    marginVotes,
    outcome: detailSuppressed
      ? "Candidate detail withheld"
      : !canSummarize
        ? "Unavailable"
        : totalVotes === 0
          ? "No votes reported"
          : !canReportLead
            ? "Winner unavailable"
          : tiedForLead
            ? "Tie among listed candidates"
            : `${ranked[0]?.candidate ?? "Winner unavailable"} lead among listed candidates`,
    sourceLinks,
    totalVotes,
  };
}

function CandidateBreakdown({ candidates }: { candidates: Candidate[] }) {
  if (!candidates.length) {
    return <p className={styles.detailNote}>Candidate breakdown unavailable. The total may be reported separately.</p>;
  }
  return (
    <ul className={styles.candidates} aria-label="Candidate votes and shares">
      {candidates.map((candidate) => (
        <li className={`${styles.candidate} ${styles[`candidate_${candidate.tone}`]}`} key={candidate.label}>
          <div className={styles.candidateTop}>
            <span>{candidate.label}</span>
            <strong>{formatCount(candidate.votes)}</strong>
          </div>
          <div className={styles.candidateMeta}>
            <span>{formatShare(candidate.sharePct)} of reported votes</span>
            {candidate.sharePct !== null ? (
              <span aria-hidden className={styles.shareTrack}>
                <span className={styles.shareFill} style={{ width: `${Math.max(0, Math.min(100, candidate.sharePct))}%` }} />
              </span>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function SourceList({ links }: { links: SourceLink[] }) {
  if (!links.length) return <span className={styles.muted}>Source unavailable</span>;
  return (
    <span className={styles.sourceList}>
      {links.map((source) => source.href ? (
        <a href={source.href} key={`${source.label}-${source.href}`} rel="noreferrer" target="_blank">{source.label}</a>
      ) : <span key={source.label}>{source.label}</span>)}
    </span>
  );
}

function SnapshotDetails({ snapshot }: { snapshot: ResultSnapshot }) {
  return (
    <>
      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span>Reported total</span>
          <strong>{formatCount(snapshot.totalVotes)}</strong>
        </div>
        <div className={styles.metric}>
          <span>Margin</span>
          <strong>{snapshot.marginVotes === null ? "Unavailable" : `${formatCount(snapshot.marginVotes)} votes`}</strong>
          <small>{snapshot.marginPct === null ? "" : `${formatShare(snapshot.marginPct)} of reported votes`}</small>
        </div>
        <div className={styles.metric}>
          <span>Outcome</span>
          <strong>{snapshot.outcome}</strong>
        </div>
      </div>
      <CandidateBreakdown candidates={snapshot.candidates} />
      <div className={styles.sourceRow}>
        <span>Source</span>
        <SourceList links={snapshot.sourceLinks} />
      </div>
      {snapshot.caveats.length ? (
        <div className={styles.caveats}>
          <span>Caveats</span>
          <ul>{snapshot.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}</ul>
        </div>
      ) : null}
    </>
  );
}

export function CountyResultAtAGlance({ history, rows, caveats = [], heading = "2024 at a glance" }: CountyResultAtAGlanceProps) {
  const snapshot = history ? snapshotFromHistory(history) : snapshotFromRows(rows ?? []);
  const allCaveats = uniqueStrings([...snapshot.caveats, ...caveats]);
  const fullSnapshot = { ...snapshot, caveats: allCaveats };
  return (
    <section className={styles.atAGlance} aria-label={heading} data-county-summary>
      <div className={styles.summaryHead}>
        <div>
          <p className={styles.eyebrow}>Presidential results</p>
          <h3>{heading}</h3>
        </div>
        <span className={styles.grain}>County grain · 2024</span>
      </div>
      <SnapshotDetails snapshot={fullSnapshot} />
    </section>
  );
}

export function CountyHistoryCards({
  history,
  yearHref,
}: {
  history: CountyElectionHistory[];
  yearHref?: (year: CountyProfileYear) => string;
}) {
  return (
    <div className={styles.historyCards} aria-label="Presidential history cards">
      {history.map((row) => {
        const snapshot = snapshotFromHistory(row);
        return (
          <article className={styles.historyCard} data-county-history-card key={row.year}>
            <header className={styles.cardHead}>
              <div>
                <p className={styles.eyebrow}>Presidential results</p>
                <h3>{yearHref ? <a href={yearHref(row.year)}>{row.year}</a> : row.year}</h3>
              </div>
              <span className={styles.confidence}>{row.confidence.shortLabel}</span>
            </header>
            <SnapshotDetails snapshot={snapshot} />
          </article>
        );
      })}
      <p className={styles.tableHint}>The full history table remains below for side-by-side comparison and source controls.</p>
    </div>
  );
}

export type { CountyResultAtAGlanceProps };
