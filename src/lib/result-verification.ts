import { calculateVotes, isVoteCount, roundComparison } from "./election-calculations.ts";
import type { CitationResult } from "./result-sharing";
import type { CountyTurnoutSnapshot } from "./national-county-comparison";

export type VerificationStep = { label: string; formula: string; note?: string };

const count = (n: number) => n.toLocaleString("en-US");
const fixed = (n: number, digits: number) => n.toFixed(digits).replace("-", "−");
const signed = (n: number, digits: number) => (n > 0 ? "+" : "") + fixed(n, digits);
const documented = (t: CountyTurnoutSnapshot) => isVoteCount(t.registeredVoters) && t.registeredVoters > 0 &&
  !!t.denominatorNote.trim() && t.warningRequired === false;

export function turnoutChange(a?: CountyTurnoutSnapshot | null, b?: CountyTurnoutSnapshot | null) {
  if (!a?.level || a.level !== b?.level || !documented(a) || !documented(b) ||
      a.denominatorNote.trim().toLowerCase() !== b.denominatorNote.trim().toLowerCase() ||
      a.turnoutPct == null || b.turnoutPct == null ||
      !Number.isFinite(a.turnoutPct) || !Number.isFinite(b.turnoutPct)) return null;
  return Number((b.turnoutPct - a.turnoutPct).toFixed(2));
}

export function turnoutStep(t: CountyTurnoutSnapshot): VerificationStep {
  const { ballotsCast, registeredVoters: base, turnoutPct } = t;
  const note = t.denominatorNote.trim() || "Denominator definition unavailable.";
  const reported = turnoutPct != null && Number.isFinite(turnoutPct) ? "Rate shown: " + turnoutPct + "%." : "";
  if (!isVoteCount(ballotsCast) || !isVoteCount(base) || !base) {
    return { label: "Turnout", formula: "Cannot calculate without ballots and a positive denominator.",
      note: [note, reported].filter(Boolean).join(" ") };
  }
  const rate = ballotsCast / base * 100;
  return {
    label: "Turnout · ballots ÷ denominator",
    formula: `${count(ballotsCast)} ÷ ${count(base)} × 100 ≈ ${fixed(rate, 2)}%`,
    note: [note, reported, !documented(t) && "Check the denominator before comparing rates."].filter(Boolean).join(" "),
  };
}

export function voteSteps(row: CitationResult, comparison: boolean) {
  const { votes, total, parties } = row;
  const steps: VerificationStep[] = [];
  const missing = (formula: string) => ({ steps: [{ label: "Shares and margin", formula }], margin: null });
  if (row.suppressed) return missing("Candidate detail withheld by the source.");
  if (!isVoteCount(total)) return missing("Contest total unavailable.");
  if (!total) return missing("No votes reported. Percentages are undefined.");
  const outcome = parties && calculateVotes({
    demVotes: votes?.[parties.dem] ?? null, repVotes: votes?.[parties.rep] ?? null,
    otherVotes: votes?.Other ?? null, totalVotes: total,
  });
  const other = outcome?.other;
  const entries = Object.entries(votes?.Other == null && other != null ? { ...votes, Other: other } : votes ?? {});
  if (!entries.length || !entries.every(([, n]) => isVoteCount(n)) ||
      entries.reduce((sum, [, n]) => sum + (n ?? 0), 0) !== total) {
    return missing("Candidate counts are incomplete or do not match the contest total.");
  }

  const digits = comparison ? 4 : 2;
  const percent = (n: number) => fixed(comparison ? roundComparison(n) : n, digits);
  for (const [name, n] of entries) {
    if (n == null) continue;
    const note = name === "Other" && outcome?.complete && parties && votes
      ? `Remainder check: ${count(total)} − ${count(votes[parties.dem]!)} − ${count(votes[parties.rep]!)} = ${count(n)}.`
      : undefined;
    steps.push({ label: name + " share", formula: `${count(n)} ÷ ${count(total)} × 100 ≈ ${percent(n / total * 100)}%`, note });
  }
  // Only explicit major-party buckets support a signed D − R swing.
  const ranked = entries.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const d = parties ? votes?.[parties.dem] : ranked[0]?.[1];
  const r = parties ? votes?.[parties.rep] : ranked[1]?.[1];
  if (d == null || r == null || (parties ? outcome?.signedMargin == null : ranked.slice(0, 2).some(([name]) => name === "Other"))) {
    steps.push({ label: "Margin unavailable", formula: "Two comparable candidate counts are required. Other is a combined category." });
    return { steps, margin: null };
  }
  const gap = d - r;
  const margin = roundComparison(gap / total * 100);
  const signedGap = comparison && !!parties;
  const first = signedGap ? d : Math.max(d, r);
  const second = signedGap ? r : Math.min(d, r);
  steps.push({
    label: signedGap ? "D − R margin" : parties ? "Major-party margin" : "Top-two margin",
    formula: `(${count(first)} − ${count(second)}) ÷ ${count(total)} × 100 ≈ ${signedGap ? signed(margin, 4) : percent(Math.abs(gap) / total * 100)} pp`,
    note: signedGap ? "Positive favors D. Negative favors R." : undefined,
  });
  return { steps, margin: signedGap ? margin : null };
}

export function comparisonSteps(a: CitationResult, b: CitationResult, from: number | null, to: number | null) {
  if (a.state !== b.state || a.identifier !== b.identifier || a.contest !== b.contest || a.year >= b.year) return [];
  const changes: VerificationStep[] = [];
  if (from != null && to != null) {
    const swing = roundComparison(to - from);
    const movement = swing === 0 ? "No net swing" : fixed(Math.abs(swing), 2) + " pp toward " + (swing > 0 ? "D" : "R");
    changes.push({
      label: "Swing · " + movement,
      formula: `${signed(to, 4)} − (${signed(from, 4)}) = ${signed(swing, 4)} pp`,
      note: "Later D − R margin minus earlier margin, each rounded to four decimals. The swing label uses two.",
    });
  }
  if (isVoteCount(a.total) && isVoteCount(b.total) && a.total > 0) {
    const change = roundComparison((b.total - a.total) / a.total * 100);
    changes.push({ label: "Change in contest votes",
      formula: `(${count(b.total)} − ${count(a.total)}) ÷ ${count(a.total)} × 100 ≈ ${signed(change, 1)}%`,
      note: "Percent change uses the earlier vote total, not percentage points." });
  }
  const rate = turnoutChange(a.turnout, b.turnout);
  changes.push(rate == null
    ? { label: "Turnout change", formula: "Rates not comparable. Both years need rates, matching levels and denominator definitions, and no warnings." }
    : { label: "Turnout change", formula: `${b.turnout?.turnoutPct}% − ${a.turnout?.turnoutPct}% ≈ ${signed(rate, 2)} pp`,
        note: "Uses the recorded rates, before display rounding." });
  return changes;
}
