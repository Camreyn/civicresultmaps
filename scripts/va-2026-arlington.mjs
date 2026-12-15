import { strict as assert } from "node:assert";
import { parseCsv } from "./normalize-eac-turnout.mjs";
import { checkFields, methods, sourceUrl, sum, votes } from "./va-2026-export.mjs";

export const office = "Member County Board (Arlington County)";
export const headingId = "contest-01000000-f030-c43d-0775-08df1fee50bf";
export const countyPage = "https://enr.elections.virginia.gov/results/public/arlington-county/elections/2026-November-General";
const county = "ARLINGTON COUNTY";
const choiceIds = ["cs865", "cs866", "cs867", "wi-cc381"];
const event = { electionDate: "2026-11-03", electionName: "2026 November General" };
const stateId = "d2c804ee-4ec2-46bb-91d7-5b41526eab03";
const countyId = "192cf1dc-e8ae-4912-8118-786901249b99";

export function winnersUrl(state) {
  const reports = state.publicReportCategories.flatMap(group => group.reports)
    .filter(r => r.reportName === "Election Winners");
  assert.equal(reports.length, 1, "Expected one Election Winners report");
  const file = reports[0].blobName;
  assert.match(file, /^Election Winners_[a-f0-9-]{36}\.csv$/);
  return "https://enr.elections.virginia.gov/cdn/results/" + stateId + "/" + encodeURIComponent(file);
}

function readRound(display) {
  checkFields(display, { url: countyPage, headingId, office, roundType: "Ranked Choice Contest",
    election: event.electionName, status: "OFFICIAL RESULTS", mediaExport: sourceUrl }, "Arlington display");
  const [headers, ...rows] = display.table;
  // The ENR table includes empty layout columns, not additional rounds.
  assert.deepEqual(headers.filter(cell => cell !== ""), ["Candidate", "Round 1"], "Expected only Round 1");
  assert.equal(rows.length, choiceIds.length, "Incomplete Round 1");
  const counts = new Map();
  for (const row of rows) {
    assert.equal(row.length, 2, "Unexpected round cells");
    const [label, cell] = row;
    assert(label.trim() && !counts.has(label), "Missing or duplicate round label");
    const match = /^\d{1,3}(?:\.\d+)?%\s+(0|[1-9]\d{0,2}(?:,\d{3})*) votes?$/.exec(cell);
    assert(match, "Missing or malformed round count");
    counts.set(label, votes(Number(match[1].replaceAll(",", ""))));
  }
  return counts;
}

function reportedWinner(csv) {
  const [header, ...rows] = parseCsv(csv.replace(/^\uFEFF/, ""));
  assert.deepEqual(header, ["Locality", "District", "Office", "PoliticalParty", "BallotName", "Seats", "CandidateId"]);
  const winners = rows.filter(row => row[2] === office);
  assert.equal(winners.length, 1, "Expected a single County Board winner record");
  const [row] = winners;
  assert.equal(row.length, header.length);
  assert.deepEqual([row[0], row[1], row[5]], [county, county, "1"], "Wrong winner scope");
  return { id: row[6], label: row[4] };
}

// Account for every aggregate/locality option exactly once in the combined
// review. Never add the two levels together or append RCV to ordinary rows.
export function checkCoverage({ raw, artifact }, round) {
  const ordinary = new Map(artifact.rows.map(row => [row.sourcePointer, row]));
  assert.equal(ordinary.size, artifact.rows.length, "Duplicate ordinary pointer");
  const ranked = new Map(round.choices.map(c => [c.sourcePointer, c]));
  function visit(unit, base) {
    unit.ballotItems.forEach((contest, i) => {
      const path = base + "/ballotItems/" + i;
      const isBoard = path === artifact.unsupportedContests[0].sourcePointer;
      if (!isBoard) {
        assert(contest.contestType !== "RankChoice" && contest.rankedChoiceResults == null, "Additional ranked contest");
      }
      assert(contest.ballotOptions.length, "Empty contest");
      contest.ballotOptions.forEach((option, j) => {
        const pointer = path + "/ballotOptions/" + j;
        const rows = isBoard ? ranked : ordinary;
        const row = rows.get(pointer);
        assert(row, "Uncovered option: " + pointer);
        checkFields(row, isBoard ? { id: option.id, votes: option.voteCount } : {
          reportingUnitId: unit.id.trim(), contestId: contest.id.trim(),
          candidateId: option.id.trim(), votes: votes(option.voteCount),
        }, pointer);
        rows.delete(pointer);
      });
    });
  }
  visit(raw.results, "/results");
  raw.localResults.forEach((unit, i) => visit(unit, "/localResults/" + i));
  assert.equal(ordinary.size + ranked.size, 0, "Unmatched review rows");
  return { ordinaryRows: artifact.rows.length, rankedRows: round.choices.length, uncoveredOptions: 0 };
}

// Narrow supplemental check for one single-seat, one-round publication. The
// export alone has no round data. Never convert its option totals to a winner.
export function checkArlington(revision, evidence) {
  const { raw, artifact, sourceSha256, retrievedAt } = revision;
  const { display, state, locality, winners, capturedAt } = evidence;
  checkFields(raw, event, "Virginia export");
  checkFields(raw.results, { id: stateId }, "State");
  assert.equal(raw.results.name.trim(), "Virginia");
  assert.equal(evidence.sourceSha256, sourceSha256, "Evidence belongs to another source revision");
  for (const [metadata, jurisdictionId] of [[state, stateId], [locality, countyId]]) {
    checkFields(metadata, { jurisdictionId, electionDate: event.electionDate, isPrimary: false,
      isProduction: true, isOfficialResults: true }, "Virginia ENR publication");
    assert.equal(metadata.name.find(n => n.languageId === "en")?.text, event.electionName);
    assert(Date.parse(metadata.asOf) >= Date.parse(event.electionDate) &&
      Date.parse(metadata.asOf) <= Date.parse(metadata.publishDate), "Invalid publication dates");
  }
  assert.equal(locality.publishDate, state.publishDate, "Mixed ENR publications");
  assert(Date.parse(state.publishDate) <= Date.parse(raw.createdAt) &&
    Date.parse(raw.createdAt) <= Date.parse(retrievedAt) && Date.parse(retrievedAt) <= Date.parse(capturedAt),
    "Cannot apply publication evidence to an earlier revision");
  assert.equal(evidence.winnersUrl, winnersUrl(state));

  const units = raw.localResults.filter(u => u.id === "013" || u.name.trim() === county);
  assert.equal(units.length, 1, "Expected one Arlington reporting unit");
  const [unit] = units;
  checkFields(unit, { id: "013", name: county }, "Arlington");
  const matches = unit.ballotItems.filter(c => c.id === "cc381" || c.name === office);
  assert.equal(matches.length, 1, "Expected one Arlington County Board contest");
  const [contest] = matches;
  checkFields(contest, { id: "cc381", name: office, type: "Local", voteFor: 1,
    contestType: "RankChoice", rankedChoiceResults: null }, "Arlington contest");
  const pointer = "/localResults/" + raw.localResults.indexOf(unit) + "/ballotItems/" + unit.ballotItems.indexOf(contest);
  assert.equal(artifact.unsupportedContests.length, 1, "Expected the original ranked-choice exclusion");
  checkFields(artifact.unsupportedContests[0], { level: "locality", reportingUnitId: unit.id,
    contestId: contest.id, contestName: office, sourcePointer: pointer }, "Excluded contest");
  assert(!artifact.rows.some(row => row.contestId === contest.id || row.contestName === office),
    "Ranked choices already present in ordinary rows");
  assert.deepEqual(contest.ballotOptions.map(o => o.id).sort(), choiceIds, "Changed Arlington choices");
  const reported = readRound(display);
  const choices = contest.ballotOptions.map((option, i) => {
    const { id, name: label, voteCount } = option;
    assert.equal(label === "Write-In", id === "wi-cc381", "Write-in identity changed");
    assert.equal(reported.get(label), votes(voteCount), "Round 1 count disagrees with export");
    reported.delete(label);
    assert.deepEqual(option.groupResults.map(g => g.groupName).sort(), methods, "Incomplete voting methods");
    assert.equal(sum(option.groupResults.map(g => votes(g.voteCount))), voteCount, "Method count mismatch");
    return { id, label, votes: voteCount, sourcePointer: pointer + "/ballotOptions/" + i };
  });

  // The countywide ballot count bounds the office denominator from above.
  // The sum of listed choices excludes e.g. undervotes and is NOT that denominator.
  const ballotUpperBound = votes(locality.ballotsCast);
  const choiceSum = sum(choices.map(c => c.votes));
  assert(choiceSum <= ballotUpperBound, "More first choices than county ballots");
  const thresholdUpperBound = Math.floor(ballotUpperBound / 2) + 1;
  const winner = reportedWinner(winners);
  const candidate = choices.find(c => c.id === winner.id && c.label === winner.label);
  assert(candidate && candidate.id !== "wi-cc381", "Winner does not match a named choice");
  assert(candidate.votes >= thresholdUpperBound, "Cannot verify a single round with this ballot bound");
  return {
    contestId: contest.id, contestName: office, reportingUnitId: unit.id, reportingUnitName: county,
    round: 1, choices, choiceSum, reportedWinner: winner, ballotUpperBound, thresholdUpperBound,
    caveat: "Only the published first round. No transfer, exhausted-ballot or office-wide ballot counts inferred.",
  };
}
