import { useEffect, useRef } from "react";
import { absoluteUrl, publicSourceUrl } from "@/lib/seo";
import { comparisonCitations, type ComparisonData } from "./comparison-response";
import type { PinnedCounty } from "./pinned-comparison";
import styles from "./pinned-panel.module.css";

export function BriefHeader({ query, revision }: { query: string; revision?: string }) {
  const live = absoluteUrl("/compare?" + query);
  const time = useRef<HTMLTimeElement>(null);
  useEffect(() => {
    // Stamp synchronously for both the button and the browser's Print command.
    function stamp() {
      if (!time.current) return;
      const iso = new Date().toISOString();
      time.current.dateTime = iso;
      time.current.textContent = iso.slice(0, 19).replace("T", " ") + " UTC";
    }
    stamp();
    window.addEventListener("beforeprint", stamp);
    return () => window.removeEventListener("beforeprint", stamp);
  }, []);
  return (
    <header className={styles.printOnly}>
      <h1>Civic Result Maps · County comparison brief</h1>
      <p>Generated <time ref={time} /> · Data revision: {revision || "unavailable"}
        {revision === "seed-data" && " (sample data)"}</p>
      <p>Dated copy. The live comparison may change: <a href={live}>{live}</a></p>
    </header>
  );
}

export function BriefSources({ counties, data }: { counties: PinnedCounty[]; data: ComparisonData }) {
  return (
    <section className={styles.printOnly} aria-label="Sources and caveats">
      <h2>Sources and caveats</h2>
      <p>Years apply to all pinned counties. Other filters and coverage notes describe the explorer.</p>
      {data.coverage.caveats.map(note => <p key={note}>{note}</p>)}
      {counties.map(pin => pin.row && comparisonCitations(pin.row, data.sources).map(result => {
        const source = publicSourceUrl(result.source.sourceUrl);
        const turnout = publicSourceUrl(result.turnoutUrl);
        return (
          <p key={pin.fips + result.year}>
            <strong>{pin.county}, {pin.state} · {result.year}</strong> — {result.source.authority || result.source.id || "Source unavailable"}
            {result.sourceLocation && " · " + result.sourceLocation}
            {source && <> · <a data-action-link="source" href={source}>{source}</a></>}
            {result.turnout && <> · Turnout: {turnout
              ? <a data-action-link="source" href={turnout}>{turnout}</a> : "source link unavailable"}</>}
          </p>
        );
      }))}
    </section>
  );
}
