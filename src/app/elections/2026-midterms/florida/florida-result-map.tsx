"use client";

import { useState } from "react";
import { recordAction } from "@/app/explorer-actions";
import { floridaMidtermMapRaces, snapshotMapLead, type FloridaMapCounty, type FloridaMapRaceId } from "@/lib/florida-midterm-map";
import type { FloridaCountyMapShape } from "@/lib/florida-midterm-map-geometry";
import { snapshotVoteLabel } from "@/lib/florida-midterm-snapshot";
import styles from "./result-map.module.css";

const colors = { rep: "#df706b", dem: "#6ba9e3", other: "#b9a4d9", tie: "#dfc680", incomplete: "#9faeb4", missing: "#344b50" };

export function FloridaResultMap({ counties, shapes }: { counties: FloridaMapCounty[]; shapes: FloridaCountyMapShape[] }) {
  const [raceId, setRaceId] = useState<FloridaMapRaceId>("us-senate");
  const [selected, setSelected] = useState("12017");
  const [hovered, setHovered] = useState("");
  function inspectCounty(id: string) {
    recordAction("county_select");
    setSelected(id);
  }
  const race = floridaMidtermMapRaces.find((r) => r.id === raceId)!;
  const countyIndex = new Map(counties.map((c) => [c.geoid, c]));
  const inspectedId = hovered || selected;
  const inspectedShape = shapes.find((s) => s.geoid === inspectedId);
  const inspectedCounty = countyIndex.get(inspectedId);
  const inspectedContest = inspectedCounty?.contests.find((c) => c.raceId === raceId)?.contest;
  const inspectedLead = inspectedContest ? snapshotMapLead(inspectedContest) : null;
  return <section id="result-map" className={styles.mapSection} aria-labelledby="result-map-heading">
    <div className={styles.heading}>
      <div><span className={styles.eyebrow}>FLORIDA / NOVEMBER 3, 2026</span><h2 id="result-map-heading">Explore the results map</h2></div>
      <span className={styles.badge}>7 of 67 counties · dated snapshots</span>
    </div>
    <p className={styles.note} id="map-scope">Five statewide offices are shown as county-reported choice selections. Colors identify the largest reported entry in each retained edition, not a winner call, live results, or certified completion. Gray counties have no data in this release—not zero votes.</p>
    <div className={styles.controls}>
      <label htmlFor="fl-map-race">Choose a race<select id="fl-map-race" value={raceId} onChange={(e) => { recordAction("layer_change"); setRaceId(e.target.value as FloridaMapRaceId); setHovered(""); }}>
        {floridaMidtermMapRaces.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
      </select></label>
      <label htmlFor="fl-map-county">Inspect a county<select id="fl-map-county" value={selected} onChange={(e) => { inspectCounty(e.target.value); setHovered(""); }}>
        {shapes.map((s) => <option key={s.geoid} value={s.geoid}>{s.name}{countyIndex.has(s.geoid) ? " · snapshot available" : " · no snapshot"}</option>)}
      </select></label>
    </div>
    <div className={styles.layout}>
      <div className={styles.scene}>
        <div className={styles.mapTitle}>{race.label}<small>Largest reported entry · retained edition</small></div>
        <svg viewBox="170 0 660 510" role="group" aria-label={`Florida 2026 ${race.label} county map`} aria-describedby="map-scope">
          {shapes.map((shape) => {
            const contest = countyIndex.get(shape.geoid)?.contests.find((c) => c.raceId === raceId)?.contest;
            const lead = contest ? snapshotMapLead(contest) : null;
            const description = lead?.label ?? "No snapshot data in this release";
            return <path key={shape.geoid} d={shape.path} fill={colors[lead?.tone ?? "missing"]} fillRule="evenodd"
              className={styles.countyShape} data-geoid={shape.geoid} data-tone={lead?.tone ?? "missing"}
              data-inspected={inspectedId === shape.geoid} role="button" tabIndex={0}
              aria-label={`${shape.name}: ${description}`} aria-pressed={selected === shape.geoid}
              onMouseEnter={() => setHovered(shape.geoid)} onMouseLeave={() => setHovered("")}
              onFocus={() => setHovered(shape.geoid)} onBlur={() => setHovered("")}
              onClick={() => inspectCounty(shape.geoid)} onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inspectCounty(shape.geoid); }
                if (e.key === "Escape") setHovered("");
              }}><title>{`${shape.name}: ${description}`}</title></path>;
          })}
        </svg>
        <p className={styles.hint}>Hover, tap, or use the county selector to inspect. County boundaries are simplified; no precinct or district allocation is shown.</p>
      </div>
      <div className={styles.readout} aria-live="polite" aria-atomic="true" data-map-readout={inspectedId}>
        <span className={styles.eyebrow}>COUNTY SNAPSHOT</span>
        <h3>{inspectedShape?.name ?? "Inspect a county"}</h3>
        {inspectedCounty && inspectedContest ? <>
          <p className={styles.raceTitle}>{inspectedContest.title}</p>
          <p className={styles.lead}>{inspectedLead?.label}</p>
          <div className={styles.tableScroll}><table>
            <caption>Reported selections, not voters or ballots cast</caption>
            <thead><tr><th scope="col">Candidate / source label</th><th scope="col">Votes</th></tr></thead>
            <tbody>{inspectedContest.choices.map((choice, i) => <tr key={i}><th scope="row">{choice.name}<small>Party: {choice.party ?? "not reported"}</small>
              {choice.coverageRole === "printed-noncounting" ? <small>Printed noncounting entry: {choice.coverageNote}</small> : null}</th><td>{snapshotVoteLabel(choice)}</td></tr>)}</tbody>
          </table></div>
          <p className={styles.source}><a data-action-link="source" href={inspectedCounty.sourceUrl}>{inspectedCounty.authority}</a><br />{inspectedCounty.sourceEdition}<br />Source status: {inspectedCounty.certification.replaceAll("-", " ")}</p>
          <p className={styles.note}>{inspectedContest.reportingArea}. Different counties may use different report dates. Party colors use only the source’s party field; absent party labels stay unclassified.</p>
          <details className={styles.scopeDetails}><summary>Retained-edition scope and limitations</summary><ul>{inspectedCounty.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}</ul></details>
          <a href={`#county-${inspectedId}`}>View this county’s full report tables and caveats ↓</a>
        </> : <p>No snapshot data for this county in the seven-county release. This does not mean zero votes, an uncontested race, or that the county has not published results elsewhere.</p>}
      </div>
    </div>
    <ul className={styles.legend} aria-label="Map legend">
      {([ ["rep", "Republican entry leads"], ["dem", "Democratic entry leads"], ["other", "Other / party not reported leads"], ["tie", "Tied largest entry"], ["incomplete", "Incomplete / zero-only report"], ["missing", "No snapshot data"] ] as const).map(([tone, label]) => <li key={tone}><span style={{ backgroundColor: colors[tone] }} />{label}</li>)}
    </ul>
    <p className={styles.note}>Maps are limited to these five statewide offices. Congressional, legislative, municipal, special-district, retention and measure entries remain in the source-linked tables below; they are not assigned to whole-county electorates. No statewide total, turnout, percentage or advisory score is inferred.</p>
    <p className={styles.geometry}>Boundaries: existing <a href="/data/national-counties.geojson">Civic Result Maps county geometry</a>, derived from official/Census geography, joined by exact county GEOID. Presentation boundaries are not a November 2026 precinct or district plan.</p>
  </section>;
}
