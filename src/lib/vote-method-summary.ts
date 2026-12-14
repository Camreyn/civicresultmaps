import { normalizeName } from "./map-name.ts";
import type { VoteMethodRowSummary } from "./types";

export type VoteMethodAggregate = {
  reportedRows: number;
  totalVoters: number;
  unavailableRows: number;
  voters: number;
};

export type VoteMethodLayer = {
  method: string;
  label: string;
  counties: [string, VoteMethodAggregate][];
};

// Only reported observations contribute to either side of a participation
// share. A reported zero is not the same thing as an unavailable count.
export function summarizeVoteMethods(rows: VoteMethodRowSummary[]) {
  const methods = new Map<string, { label: string; counties: Map<string, VoteMethodAggregate> }>();
  for (const row of rows) {
    let layer = methods.get(row.method);
    if (!layer) {
      layer = { label: row.methodLabel, counties: new Map() };
      methods.set(row.method, layer);
    }
    const key = normalizeName(row.county || row.jurisdictionName);
    const totals = layer.counties.get(key) ?? { reportedRows: 0, totalVoters: 0, unavailableRows: 0, voters: 0 };
    if (row.valueStatus === "reported" && row.voters !== null) {
      totals.reportedRows++;
      totals.voters += row.voters;
      totals.totalVoters += row.totalVoters ?? 0;
    } else {
      totals.unavailableRows++;
    }
    layer.counties.set(key, totals);
  }
  const layers: VoteMethodLayer[] = Array.from(methods, ([method, { label, counties }]) =>
    ({ method, label, counties: Array.from(counties) }));
  return { rowCount: rows.length, layers };
}
