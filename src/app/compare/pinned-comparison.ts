import { rowsToCsv } from "../../lib/csv.ts";
import { turnoutChange } from "../../lib/result-verification.ts";
import { publicSourceUrl } from "../../lib/seo.ts";
import type { PinGap } from "../../lib/national-county-comparison.ts";
import type { ComparisonData, ComparisonRow, ElectionSnapshot } from "./comparison-response.ts";

export function gapLabel(reason: PinGap["reason"], from: number, to: number) {
  switch (reason) {
    case "unknown": return "Unknown county identifier";
    case "missing_both": return "No county match in either year";
    case "missing_from": return "No county match in " + from;
    case "missing_to": return "No county match in " + to;
    case "not_comparable": return "Both years present, but not comparable";
  }
}

function election(snapshot: ElectionSnapshot, sources: ComparisonData["sources"]) {
  const source = snapshot.sourceIndex == null ? null : sources[snapshot.sourceIndex];
  return {
    ...snapshot,
    sourceUrl: publicSourceUrl(source?.sourceUrl),
    authority: source?.authority,
  };
}

export function pinnedComparisons(
  ids: string[], data: ComparisonData, rows: Map<string, ComparisonRow>, from: number, to: number,
) {
  return ids.map(fips => {
    const row = rows.get(fips) ?? data.pins?.rows.find(item => item.fips === fips);
    const gap = data.pins?.gaps.find(item => item.fips === fips);
    return {
      fips, county: row?.county ?? gap?.county, state: row?.state ?? gap?.state,
      gap: row ? null : gap ? gapLabel(gap.reason, from, to) : "Comparison unavailable",
      row, from: row && election(row.from, data.sources), to: row && election(row.to, data.sources),
      rateChange: row ? turnoutChange(row.from.turnout, row.to.turnout) : null,
    };
  });
}

export type PinnedCounty = ReturnType<typeof pinnedComparisons>[number];

const electionColumns = [
  "year", "total_votes", "dem_candidate", "dem_votes", "dem_share_pct", "rep_candidate", "rep_votes",
  "rep_share_pct", "other_votes", "dem_margin_pct", "ballots_cast", "registered_voters", "turnout_pct",
  "denominator_note", "turnout_warning", "source_id", "source_authority", "source_url",
];

function values(s: PinnedCounty["from"], year: number) {
  return [year, s?.totalVotes, s?.demCandidate, s?.demVotes, s?.demSharePct, s?.repCandidate, s?.repVotes,
    s?.repSharePct, s?.otherVotes, s?.demMarginPct, s?.turnout?.ballotsCast, s?.turnout?.registeredVoters,
    s?.turnout?.turnoutPct, s?.turnout?.denominatorNote, s?.turnout?.warningRequired, s?.sourceId,
    s?.authority, s?.sourceUrl];
}

export function pinsCsv(counties: PinnedCounty[], from: number, to: number, revision?: string) {
  return rowsToCsv([
    "fips", "county", "state", "unavailable_reason", "data_revision",
    ...["from_", "to_"].flatMap(prefix => electionColumns.map(col => prefix + col)),
    "margin_swing_pp", "total_vote_change", "turnout_rate_change_pp", "confidence", "caveat",
  ], counties.map(pin => [
    pin.fips, pin.county, pin.state, pin.gap, revision,
    ...values(pin.from, from), ...values(pin.to, to),
    pin.row?.marginSwingPct, pin.row?.totalVoteChange, pin.rateChange, pin.row?.confidence, pin.row?.caveat,
  ]));
}
