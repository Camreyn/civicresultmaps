import { BookOpen } from "lucide-react";
import { useState } from "react";
import { Eli5 } from "../eli5";
import type { SourceSummary } from "@/lib/types";
import type { DataNoteSection } from "./data-notes";
import { QualityBadge } from "./quality";

function dataGapBannerLabel(note: DataNoteSection) {
  if (note.key === "results") {
    return "statewide-only or missing certified result rows";
  }

  if (note.key === "map") {
    return "partial-geometry or missing geometry";
  }

  if (note.key === "review") {
    return "missing review rows or missing flags";
  }

  if (note.key === "sources") {
    return "blocked by source gaps";
  }

  if (note.key === "history") {
    return "legacy-only or missing historical baselines";
  }

  return `${note.label.toLowerCase()} source/status gap`;
}

function dataGapActionTab(note: DataNoteSection) {
  if (note.key === "sources" || note.key === "map" || note.key === "results") {
    return "data";
  }

  if (note.key === "review" || note.key === "history") {
    return "review";
  }

  return "planner";
}
export function DataNotesPanel({
  dataIssueUrl,
  isCollapsed,
  notes,
  onToggle,
  stateCode,
  stateName,
}: {
  dataIssueUrl: string;
  isCollapsed: boolean;
  notes: DataNoteSection[];
  onToggle: () => void;
  stateCode: string;
  stateName: string;
}) {
  const dataGapBanners = notes.filter((note) => note.status !== "ready");
  const limitedCount = dataGapBanners.length;

  return (
    <aside
      className={`workspace-notes ${isCollapsed ? "is-collapsed" : ""}`}
      data-tour="data-notes"
      aria-label={`${stateName} data notes`}
    >
      <button
        aria-expanded={!isCollapsed}
        className="notes-rail-button"
        onClick={onToggle}
        type="button"
      >
        <BookOpen aria-hidden size={16} />
        <span>Data Notes</span>
        {limitedCount > 0 && <strong>{limitedCount}</strong>}
      </button>
      <section className="panel data-notes-panel" aria-label={`${stateName} data notes detail`}>
        <div className="panel-header">
          <div>
            <h2>Data Notes</h2>
            <span>What is present, what is partial, and why missing pieces are not here yet</span>
          </div>
          <div className="header-actions">
            <Eli5>
              This is the health label for the selected state. It explains which data families are loaded and why a
              missing section is missing instead of leaving people to guess.
            </Eli5>
            <button className="secondary-button" onClick={onToggle} type="button">
              <BookOpen aria-hidden size={14} />
              Collapse
            </button>
            <a className="secondary-link" data-tour="report-data-issue" href={dataIssueUrl} rel="noreferrer" target="_blank">
              Report Data Issue
            </a>
          </div>
        </div>
        {dataGapBanners.length > 0 && (
          <div className="data-gap-banner-list" aria-label="Map and data gap status banners">
            {dataGapBanners.map((note) => (
              <article className={`data-gap-banner ${note.status}`} key={note.key}>
                <strong>{dataGapBannerLabel(note)}</strong>
                <span>{note.why}</span>
                <a href={`/?state=${stateCode}&tab=${dataGapActionTab(note)}`}>
                  View source/status area
                </a>
              </article>
            ))}
          </div>
        )}
        <div className="data-note-grid">
          {notes.map((note) => (
            <article className={`data-note-card ${note.status}`} key={note.key}>
              <div className="data-note-head">
                <strong>{note.label}</strong>
                <QualityBadge detail={note.detail} status={note.status} />
              </div>
              <p>{note.detail}</p>
              <span>{note.evidence}</span>
              <div>
                <span className="section-label">Why this is missing or limited</span>
                <p>{note.why}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </aside>
  );
}

export function SourceProvenanceList({ sources }: { sources: SourceSummary[] }) {
  return (
    <ul className="source-list">
      {sources.map((source) => (
        <li key={source.id}>
          <strong>{source.title}</strong>
          <span>{source.confidence}</span>
          <span className="mono">{source.parser}</span>
        </li>
      ))}
    </ul>
  );
}

export function SourceProvenanceDetails({
  initiallyOpen,
  sources,
}: {
  initiallyOpen: boolean;
  sources: SourceSummary[];
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details className="source-provenance-details" onToggle={(event) => setOpen(event.currentTarget.open)} open={open}>
      <summary>Source records</summary>
      <SourceProvenanceList sources={sources} />
    </details>
  );
}
