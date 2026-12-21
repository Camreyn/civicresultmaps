import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { type GraphReadinessStatus, type ChartQualityDiagnostic, chartStatusLabel } from "./diagnostics";
import { type QualityBadgeStatus, qualityBadgeLabel } from "./status";

export function QualityBadge({ detail, status }: { detail: string; status: QualityBadgeStatus | GraphReadinessStatus }) {
  return (
    <span className={`quality-badge ${status}`} title={detail}>
      {qualityBadgeLabel(status)}
    </span>
  );
}

export function ChartQualityNotice({ diagnostic }: { diagnostic: ChartQualityDiagnostic }) {
  const blockingReason = diagnostic.issues[0] ?? diagnostic.summary;

  return (
    <div className={`chart-quality-notice ${diagnostic.status}`} role="status">
      <div className="chart-quality-head">
        <div>
          <span>{chartStatusLabel(diagnostic.status)}</span>
          <strong>{diagnostic.summary}</strong>
        </div>
        <QualityBadge detail={blockingReason} status={diagnostic.readiness} />
      </div>
      {diagnostic.issues.length > 0 && (
        <div className="chart-blocking-reason">
          <strong>Blocking reason</strong>
          <ul>
            {diagnostic.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
      {diagnostic.actionHref && (
        <a className="secondary-link" href={diagnostic.actionHref}>
          {diagnostic.actionLabel ?? "What source would improve this?"}
        </a>
      )}
      {diagnostic.checked.length > 0 && (
        <details>
          <summary>Automated checks that passed</summary>
          <ul>
            {diagnostic.checked.map((check) => (
              <li key={check}>{check}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function ChartGate({
  acknowledged,
  diagnostic,
  onAcknowledge,
}: {
  acknowledged: boolean;
  diagnostic: ChartQualityDiagnostic;
  onAcknowledge: () => void;
}) {
  if (diagnostic.status === "ready" || acknowledged) {
    return null;
  }

  return (
    <div className="screening-chart-gate" data-tour="chart-caveat-gate">
      <TriangleAlert aria-hidden size={22} />
      <strong>{diagnostic.status === "blocked" ? "This chart cannot be evaluated yet" : "Read this before viewing"}</strong>
      <p>{diagnostic.summary}</p>
      {diagnostic.issues.length > 0 && (
        <ul>
          {diagnostic.issues.slice(0, 4).map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}
      {diagnostic.status !== "blocked" && (
        <button className="secondary-button" onClick={onAcknowledge} type="button">
          I acknowledge these limits
        </button>
      )}
    </div>
  );
}

export function GatedChart({ diagnostic, acknowledged, onAcknowledge, children }: {
  diagnostic: ChartQualityDiagnostic;
  acknowledged: boolean;
  onAcknowledge: (key: string) => void;
  children: ReactNode;
}) {
  const gated = diagnostic.status !== "ready" && !acknowledged;
  return (
    <>
      <ChartQualityNotice diagnostic={diagnostic} />
      <div className={`screening-chart-shell ${gated ? "is-gated" : ""}`}>
        <div className="chart-gate-frame">{children}</div>
        <ChartGate
          acknowledged={acknowledged}
          diagnostic={diagnostic}
          onAcknowledge={() => onAcknowledge(diagnostic.acknowledgementKey)}
        />
      </div>
    </>
  );
}
