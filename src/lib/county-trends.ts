import type { CountyElectionHistory, CountyProfile, CountyTurnoutContext } from "./county-profile-core";

function comparableVote(row: CountyElectionHistory) {
  return row.available && row.leader !== null && row.demSharePct !== null && row.repSharePct !== null;
}

function compatibleRates(a: CountyTurnoutContext, b: CountyTurnoutContext) {
  if ([a, b].some(row => row.warningRequired || !row.registeredVoters || row.turnoutPct == null)) return false;
  const note = (row: CountyTurnoutContext) => row.denominatorNotes[0]?.trim().toLowerCase();
  return a.level === b.level && Boolean(note(a)) && note(a) === note(b);
}

// Changes use the displayed percentages. Name the actual baseline even when
// the intervening election has no comparable county result.
const change = (from: number, to: number) => Number((to - from).toFixed(2));

export function countyTrends({ history, turnoutHistory }: Pick<CountyProfile, "history" | "turnoutHistory">) {
  const votes = history.filter(comparableVote);
  const turnout = turnoutHistory.filter(row => row.available);
  const voteChanges = votes.slice(1).map((row, i) => ({
    from: votes[i].year, to: row.year,
    dem: change(votes[i].demSharePct!, row.demSharePct!),
    rep: change(votes[i].repSharePct!, row.repSharePct!),
  }));
  const turnoutChanges = turnout.slice(1).map((row, i) => {
    const previous = turnout[i];
    return {
      from: previous.year, to: row.year,
      ballots: row.ballotsCast! - previous.ballotsCast!,
      rate: compatibleRates(previous, row) ? change(previous.turnoutPct!, row.turnoutPct!) : null,
    };
  });
  return { voteChanges, turnoutChanges };
}
