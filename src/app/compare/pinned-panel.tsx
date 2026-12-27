import { useRef, useState } from "react";
import { Download, Pin, Plus, Printer, X } from "lucide-react";
import { BriefHeader, BriefSources } from "./comparison-brief";
import { SavedViews } from "./saved-views";
import { maxCountyPins } from "@/lib/county-pins";
import { comparisonCitations, type ComparisonData, type ComparisonRow } from "./comparison-response";
import { ResultVerification } from "../result-sharing";
import { pinnedComparisons, pinsCsv, type PinnedCounty } from "./pinned-comparison";
import styles from "./pinned-panel.module.css";

type PinControls = { pins: string[]; toggle: (fips: string) => void };

export function PinButton({ pins, toggle, fips, label }: PinControls & { fips: string; label: string }) {
  const pinned = pins.includes(fips);
  return (
    <div className={styles.pinActions}>
      <button type="button" className={styles.pin} disabled={!pinned && pins.length >= maxCountyPins}
        aria-label={`${pinned ? "Unpin" : "Pin"} ${label} for comparison`} onClick={() => toggle(fips)}>
        <Pin size={13} aria-hidden />{pinned ? "Unpin" : "Pin"}
      </button>
      {pinned && <a href="#pinned-counties">View pins ({pins.length})</a>}
    </div>
  );
}

type PanelProps = PinControls & {
  data: ComparisonData | null;
  rows: Map<string, ComparisonRow>;
  features: { properties: { GEOID: string; NAME: string; STATE: string } }[];
  from: number;
  to: number;
  pending: boolean;
  viewQuery: string;
};

const count = (n?: number | null) => n == null ? "—" : n.toLocaleString("en-US");
const pct = (n?: number | null) => n == null ? "—" : n.toFixed(2) + "%";
const signed = (n?: number | null) => n == null ? "—" : (n > 0 ? "+" : "") + n.toFixed(2) + " pp";

function Swing({ value, scale }: { value?: number | null; scale: number }) {
  if (value == null) return "—";
  const side = value > 0 ? "D" : "R";
  return (
    <div className={styles.swing}>
      {value === 0 ? "No net swing" : `${Math.abs(value).toFixed(2)} pp toward ${side}`}
      <div className={styles.track} aria-hidden>
        <span data-party={side} style={{ width: Math.abs(value) / scale * 50 + "%" }} />
      </div>
    </div>
  );
}

function ComparisonTable({ counties, from, to, viewQuery, sources }: {
  counties: PinnedCounty[]; from: number; to: number; viewQuery: string;
  sources: ComparisonData["sources"];
}) {
  const scale = Math.max(1, ...counties.map(pin => Math.abs(pin.row?.marginSwingPct ?? 0)));
  function metric(label: string, render: (pin: PinnedCounty) => React.ReactNode, className?: string) {
    return <tr key={label} className={className}><th scope="row">{label}</th>
      {counties.map(pin => <td key={pin.fips}>{render(pin)}</td>)}</tr>;
  }
  return (
    <div className={styles.scroll} role="region" aria-label="County comparison details" tabIndex={0}>
      <table className={styles.table}>
        <caption>Presidential results · {from} to {to}</caption>
        <thead><tr>
          <th scope="col">Measure</th>
          {counties.map(pin => (
            <th scope="col" key={pin.fips}>
              {pin.county ? <a href={`/county/${pin.fips}?origin=compare&${viewQuery}`}>{pin.county}, {pin.state}</a> : "Unknown county"}
              <small>FIPS {pin.fips}</small>
            </th>
          ))}
        </tr></thead>
        <tbody>
          {metric("Coverage", pin => pin.gap
            ? <span className={styles.gap}>{pin.gap}</span>
            : <>{pin.row?.confidence} confidence{pin.row?.caveat && <small>{pin.row.caveat}</small>}</>)}
          {metric("Margin swing", pin => <Swing value={pin.row?.marginSwingPct} scale={scale} />)}
          {metric("Vote change", pin => count(pin.row?.totalVoteChange))}
          {metric("Turnout change", pin => pin.rateChange != null ? signed(pin.rateChange)
            : pin.row ? "Rates not comparable" : "—")}
          {metric("Calculations", pin => pin.row
            ? <ResultVerification results={comparisonCitations(pin.row, sources)} /> : "—", styles.screenOnly)}
        </tbody>
        {(["from", "to"] as const).map(key => {
          const year = key === "from" ? from : to;
          return (
            <tbody key={key}>
              {metric(year + " votes", pin => count(pin[key]?.totalVotes))}
              {metric(year + " Democratic", pin => pin[key] ? <>
                {count(pin[key].demVotes)} · {pct(pin[key].demSharePct)}
                <small>{pin[key].demCandidate}</small>
              </> : "—")}
              {metric(year + " Republican", pin => pin[key] ? <>
                {count(pin[key].repVotes)} · {pct(pin[key].repSharePct)}
                <small>{pin[key].repCandidate}</small>
              </> : "—")}
              {metric(year + " other votes", pin => count(pin[key]?.otherVotes))}
              {metric(year + " D − R margin", pin => signed(pin[key]?.demMarginPct))}
              {metric(year + " ballots cast", pin => count(pin[key]?.turnout?.ballotsCast))}
              {metric(year + " turnout denominator", pin => count(pin[key]?.turnout?.registeredVoters))}
              {metric(year + " turnout rate", pin => {
                const turnout = pin[key]?.turnout;
                return turnout ? <>{pct(turnout.turnoutPct)}
                  <small>{turnout.warningRequired && "Caution: "}{turnout.denominatorNote || "Denominator unspecified"}</small>
                </> : "—";
              })}
              {metric(year + " source", pin => {
                const snapshot = pin[key];
                return snapshot?.sourceUrl
                  ? <a data-action-link="source" href={snapshot.sourceUrl} target="_blank" rel="noreferrer">{snapshot.authority || "Source document"}</a>
                  : snapshot?.sourceId || "—";
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

export function PinnedPanel({ pins, toggle, data, rows, features, from, to, pending, viewQuery }: PanelProps) {
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const query = search.trim().toLowerCase();
  const full = pins.length === maxCountyPins;
  const matches = query && !full ? features.filter(({ properties: p }) =>
    !pins.includes(p.GEOID) && (p.GEOID.startsWith(query) ||
      `${p.NAME}, ${p.STATE}`.toLowerCase().includes(query))).slice(0, 6) : [];
  const counties = data ? pinnedComparisons(pins, data, rows, from, to) : [];
  const ready = counties.length >= 2;
  function change(fips: string) {
    setSearch("");
    toggle(fips);
    input.current?.focus();
  }
  return (
    <section id="pinned-counties" aria-label="Pinned counties" className={styles.panel}
      data-comparison-brief={ready || undefined}>
      <div className={styles.header}>
        <div>
          <h2>Compare counties side by side</h2>
          <p>Pin two to four counties. Years apply to all pins; other filters only narrow the explorer.</p>
        </div>
        <label className={styles.search}>
          <Plus size={16} aria-hidden />
          <input ref={input} type="search" aria-label="Add a county by name or FIPS" value={search}
            readOnly={full} placeholder={full ? "Remove a pin to add another" : "Add a county by name or FIPS"}
            onChange={event => setSearch(event.target.value)} />
        </label>
      </div>
      {query && !full && <div className={styles.actions} aria-label="Pin search results">
        {matches.map(({ properties: p }) => (
          <button key={p.GEOID} type="button" disabled={!data} onClick={() => change(p.GEOID)}>
            <Plus size={14} aria-hidden /> {p.NAME}, {p.STATE} · {p.GEOID}
          </button>
        ))}
        {!matches.length && <p>{features.length ? "No additional counties match." : "County search needs the map. You can also pin table rows."}</p>}
      </div>}
      <SavedViews query={viewQuery} revision={data?.dataRevision} />
      <div className={styles.actions} aria-live="polite">
        {pins.length > 0 && <strong>{pins.length} of {maxCountyPins} pinned</strong>}
        {pins.map((fips, i) => {
          const pin = counties[i];
          const label = pin?.county ? pin.county + ", " + pin.state : "FIPS " + fips;
          return <button type="button" key={fips} onClick={() => change(fips)} aria-label={"Remove " + label}>
            {label}<X size={14} aria-hidden />
          </button>;
        })}
        {ready && <a className={styles.csv} download={`pinned-counties-${from}-${to}.csv`}
          href={"data:text/csv;charset=utf-8," + encodeURIComponent(pinsCsv(counties, from, to, data?.dataRevision))}>
          <Download size={15} aria-hidden />Download pinned CSV
        </a>}
        {ready && <button type="button" onClick={() => window.print()}><Printer size={15} aria-hidden />Print brief</button>}
      </div>
      {pins.length > 0 && !data && <p role="status">{pending ? "Updating pinned results…" : "Pinned results unavailable."}</p>}
      {pins.length === 1 && data && <p>{counties[0].gap && counties[0].gap + ". "}Pin one more county to compare.</p>}
      {ready && data && <>
        <p className={styles.screenOnly}>This is a live comparison. Print a dated copy of these pins; links reopen the latest data.</p>
        <BriefHeader query={viewQuery} revision={data.dataRevision} />
        <p className={styles.hint}>Scroll sideways to see more counties →</p>
        <ComparisonTable counties={counties} from={from} to={to} viewQuery={viewQuery} sources={data.sources} />
        <p>Bars share a scale, with Republican movement left and Democratic movement right. pp = percentage points.
          A dash means unavailable, not zero. Turnout changes require matching denominator notes and reporting levels.
          <span className={styles.screenOnly}> {data.dataRevision === "seed-data" ? "Sample data." : data.dataRevision && "Revision: " + data.dataRevision}</span></p>
        <BriefSources counties={counties} data={data} />
      </>}
    </section>
  );
}
