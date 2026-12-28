"use client";

import { useMemo, useState } from "react";
import { ExternalLink, MapPin, Scale } from "lucide-react";
import { maxCountyPins } from "@/lib/county-pins";
import type { CountyNeighbor, CountyNeighborsResult } from "@/lib/county-neighbors";
import styles from "./county-neighbors.module.css";

type CountyIdentity = CountyNeighborsResult["county"];
type NeighborSource = CountyNeighborsResult["source"];

const MAX_SELECTED_NEIGHBORS = maxCountyPins - 1;

export function CountyNeighborsSelector({
  county,
  neighbors,
  source,
}: {
  county: CountyIdentity;
  neighbors: CountyNeighbor[];
  source: NeighborSource;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const comparePins = [county.fips, ...selected].join(",");
  const compareHref = `/compare?from=2020&to=2024&fips=${county.fips}&pins=${comparePins}`;
  const isHawaii = county.state === "HI";

  function toggleNeighbor(fips: string) {
    setSelected((current) => {
      if (current.includes(fips)) {
        return current.filter((id) => id !== fips);
      }
      if (current.length >= MAX_SELECTED_NEIGHBORS) {
        return current;
      }
      return [...current, fips];
    });
  }

  return (
    <section aria-labelledby="county-neighbors-heading" className={styles.panel}>
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}><MapPin aria-hidden size={14} /> Census geography</p>
          <h2 id="county-neighbors-heading">County neighbors</h2>
          <p className={styles.intro}>
            Official current Census county adjacency for {county.displayName}. Select up to three neighbors for a national
            presidential comparison.
          </p>
        </div>
        <span className={styles.count}>{neighbors.length} {neighbors.length === 1 ? "neighbor" : "neighbors"}</span>
      </div>

      {neighbors.length ? (
        <>
          <ul className={styles.list} aria-label={`Neighbors of ${county.displayName}`}>
            {neighbors.map((neighbor) => {
              const checked = selectedSet.has(neighbor.fips);
              const disabled = !checked && selected.length >= MAX_SELECTED_NEIGHBORS;
              return (
                <li className={styles.row} key={neighbor.fips}>
                  <div className={styles.option}>
                    <label className={styles.checkbox}>
                    <input
                      aria-label={`Select ${neighbor.name}, ${neighbor.state} for comparison`}
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleNeighbor(neighbor.fips)}
                      type="checkbox"
                    />
                    <span className={styles.checkmark} aria-hidden="true" />
                    </label>
                    <span className={styles.nameBlock}>
                      <span className={styles.links}>
                        <a href={neighbor.href}>{neighbor.name}</a>
                        <span aria-hidden="true"> · </span>
                        <a href={neighbor.stateHref} title={neighbor.stateName}>{neighbor.state}</a>
                      </span>
                      <small>{neighbor.sharedMeters === 0
                        ? "Point contact only"
                        : `${neighbor.sharedMeters.toLocaleString("en-US")} m shared boundary`}</small>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className={styles.actions}>
            <a className={styles.compare} data-action-link="neighbor-compare" href={compareHref}>
              <Scale aria-hidden size={15} />
              Compare {selected.length ? `${selected.length} selected ${selected.length === 1 ? "neighbor" : "neighbors"}` : "this county"}
            </a>
            <span className={styles.selection} aria-live="polite">{selected.length} of {MAX_SELECTED_NEIGHBORS} selected</span>
          </div>
        </>
      ) : (
        <p className={styles.empty} role="status">
          {isHawaii
            ? "No Census adjacency is listed for this Hawaii county. Island counties may have no shared boundary in this file."
            : "No Census adjacency is listed for this county."}
        </p>
      )}

      <p className={styles.caveat}>
        Adjacency may cross water, and coverage is not assured for every local or election-specific reporting geography.
        Shared length is a Census boundary measure, not travel distance.
      </p>
      <a className={styles.source} data-action-link="source" href={source.url} rel="noreferrer" target="_blank">
        Census 2026 source · {source.title} <ExternalLink aria-hidden size={12} />
      </a>
    </section>
  );
}

