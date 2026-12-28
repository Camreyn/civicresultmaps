"use client";

import { useState } from "react";
import { Copy, Link2 } from "lucide-react";
import { formatCitation, type CitationResult } from "@/lib/result-sharing";
import { publicSourceUrl } from "@/lib/seo";
import { comparisonSteps, turnoutStep, voteSteps, type VerificationStep } from "@/lib/result-verification";
import styles from "./result-sharing.module.css";

type Props = {
  href: string;
  results?: CitationResult[];
  revision?: string;
};

export function ResultSharing({ href, results = [], revision }: Props) {
  const citation = results.length ? formatCitation(results, revision) : "";
  // Discard pending and completed copy feedback when the displayed result changes.
  return <CopyActions key={href + citation} href={href} citation={citation} results={results} />;
}

function Equations({ steps }: { steps: VerificationStep[] }) {
  return (
    <dl className={styles.equations}>
      {steps.map(({ label, formula, note }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{formula}{note && <small>{note}</small>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ResultVerification({ results, citation }: { results: CitationResult[]; citation?: string }) {
  const pair = results.length === 2;
  const years = results.map(row => {
    const { steps, margin } = voteSteps(row, pair);
    if (row.turnout) steps.push(turnoutStep(row.turnout));
    return { row, margin, steps };
  });
  const changes = pair ? comparisonSteps(results[0], results[1], years[0].margin, years[1].margin) : [];
  return (
    <details className={styles.verify}>
      <summary>How to verify</summary>
      <div className={styles.proof}>
        <p>Match the contest and reporting area in each source. Shares use all votes in that contest,
          including Other. A missing count is not zero.</p>
        {changes.length > 0 && <>
          <strong>{results[0].year} → {results[1].year} · pp = percentage points</strong>
          <Equations steps={changes} />
        </>}
        {years.map(({ row, steps }) => {
          const url = publicSourceUrl(row.source.sourceUrl);
          const turnoutUrl = publicSourceUrl(row.turnoutUrl);
          return (
            <div key={row.year}>
              <strong>{row.year} · {row.contest} · {row.jurisdiction}, {row.state}</strong>
              <Equations steps={steps} />
              {url ? <a data-action-link="source" href={url} target="_blank" rel="noreferrer">{row.year} · Open original document</a>
                : <p>{row.year} · Original document link unavailable.</p>}
              {row.sourceLocation && <p>{row.sourceLocation}</p>}
              {row.turnout && (turnoutUrl
                ? <a data-action-link="source" href={turnoutUrl} target="_blank" rel="noreferrer">{row.year} · Open turnout document</a>
                : <p>Turnout document link unavailable.</p>)}
            </div>
          );
        })}
        <p>≈ means rounded. {pair ? "Shares and margins show four decimals here." : "Percentages show two decimals."}</p>
        {citation && <details>
          <summary>Citation and data revision</summary>
          <p>Compare the data revision with the review packet. A live link may show newer data.</p>
          <pre>{citation}</pre>
        </details>}
      </div>
    </details>
  );
}

function CopyActions({ href, citation, results }: Required<Pick<Props, "href" | "results">> & { citation: string }) {
  const [feedback, setFeedback] = useState<{ message: string; manual?: string }>();
  const [pending, setPending] = useState(false);

  async function copy(kind: "link" | "citation") {
    const url = new URL(href, window.location.origin).href;
    const value = kind === "link" ? url : citation + "\nView: " + url;
    setPending(true);
    setFeedback(undefined);
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ message: kind === "link" ? "Link copied." : "Citation copied." });
    } catch {
      setFeedback({ message: "Clipboard unavailable. Select and copy the text below.", manual: value });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.share}>
      <div className={styles.actions}>
        {citation && (
          <button type="button" disabled={pending} onClick={() => copy("citation")}>
            <Copy aria-hidden size={14} /> Copy citation
          </button>
        )}
        <button type="button" disabled={pending} onClick={() => copy("link")}>
          <Link2 aria-hidden size={14} /> {citation ? "Copy result link" : "Share view"}
        </button>
      </div>
      <span role="status">{feedback?.message}</span>
      {feedback?.manual && (
        <textarea aria-label="Text to copy" readOnly rows={4} value={feedback.manual} onFocus={e => e.currentTarget.select()} />
      )}
      {citation && <ResultVerification results={results} citation={citation} />}
    </div>
  );
}
