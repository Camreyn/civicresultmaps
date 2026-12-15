"use client";

import { useState } from "react";
import { Copy, Link2 } from "lucide-react";
import { formatCitation, type CitationResult } from "@/lib/result-sharing";
import { publicSourceUrl } from "@/lib/seo";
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
      {citation && (
        <details>
          <summary>How to verify</summary>
          <p>Match the election, contest and reporting area in the source. Compare each candidate count and the total. Missing counts are not zero.</p>
          {results.map(({ source, year }) => {
            const url = publicSourceUrl(source.sourceUrl);
            return url ? <a key={year} href={url} target="_blank" rel="noreferrer">{year} · Open original document</a> : null;
          })}
          <p>For vote shares, divide each count by the contest total. The margin is the vote gap divided by that same total.</p>
          {results.length === 2 && <p>For swing, subtract the earlier Democratic minus Republican share gap from the later one, in percentage points.</p>}
          <p>Compare the data revision with the review packet. A live link may show newer data.</p>
          <pre>{citation}</pre>
        </details>
      )}
    </div>
  );
}
