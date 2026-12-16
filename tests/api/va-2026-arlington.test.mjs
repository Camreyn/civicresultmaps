import { strict as assert } from "node:assert";
import test from "node:test";
import { checkArlington, checkCoverage, countyPage, headingId, office, winnersUrl } from "../../scripts/va-2026-arlington.mjs";
import { digest, sourceUrl } from "../../scripts/va-2026-export.mjs";
import { review } from "../../scripts/review-va-2026-arlington.mjs";

function fixture() {
  const unitName = "ARLINGTON COUNTY";
  const name = 'A. "One" Example';
  const choices = [
    ["cs865", name, 1101], ["cs866", "B. Two", 500], ["cs867", "C. Three", 100], ["wi-cc381", "Write-In", 0],
  ];
  const contest = {
    id: "cc381", name: office, type: "Local", voteFor: 1, contestType: "RankChoice", rankedChoiceResults: null,
    ballotOptions: choices.map(([id, name, voteCount]) => ({
      id, name, voteCount, groupResults: ["Early Voting", "Election Day", "Mailed Absentee", "Post-Election", "Provisional"]
        .map((groupName, i) => ({ groupName, voteCount: i === 0 ? voteCount : 0 })),
    })),
  };
  const stateId = "d2c804ee-4ec2-46bb-91d7-5b41526eab03";
  const raw = {
    results: { name: "Virginia ", id: stateId, ballotItems: [] }, electionDate: "2026-11-03", electionName: "2026 November General",
    createdAt: "2026-11-17T16:00:12Z", localResults: [{ id: "013", name: unitName, ballotItems: [contest] }],
  };
  const sourceSha256 = "a".repeat(64);
  const artifact = {
    rows: [], event: { id: "2026-11-03-general" },
    unsupportedContests: [{ level: "locality", reportingUnitId: "013", contestId: "cc381",
      contestName: office, sourcePointer: "/localResults/0/ballotItems/0" }],
  };
  const revision = { raw, artifact, sourceSha256, retrievedAt: "2026-11-17T17:00:00Z", exportStatus: "needs_review" };
  const publication = {
    electionDate: raw.electionDate, name: [{ languageId: "en", text: raw.electionName }],
    isPrimary: false, isProduction: true, isOfficialResults: true,
    publishDate: "2026-11-17T16:00:00Z", asOf: "2026-11-17T15:59:45Z",
  };
  const state = { ...publication, jurisdictionId: stateId, publicReportCategories: [{ reports: [
    { reportName: "Election Winners", blobName: "Election Winners_11111111-1111-1111-1111-111111111111.csv" },
  ] }] };
  const locality = { ...publication, jurisdictionId: "192cf1dc-e8ae-4912-8118-786901249b99", ballotsCast: 2200 };
  const table = [["Candidate", "Round 1", "", ""], ["C. Three", "6%\n100 votes"],
    ["Write-In", "0%\n0 votes"], [name, "64.7%\n1,101 votes"], ["B. Two", "29%\n500 votes"]];
  const display = { office, headingId, url: countyPage, election: raw.electionName, mediaExport: sourceUrl,
    status: "OFFICIAL RESULTS", roundType: "Ranked Choice Contest", table };
  const winners = 'Locality,District,Office,PoliticalParty,BallotName,Seats,CandidateId\r\n' +
    'ARLINGTON COUNTY,ARLINGTON COUNTY,Member County Board (Arlington County),,"A. ""One"" Example",1,cs865\r\n';
  const evidence = { display, sourceSha256, capturedAt: "2026-11-17T18:00:00Z",
    state, locality, winners, winnersUrl: winnersUrl(state) };
  return { revision, evidence, contest, table, locality, artifact };
}

test("match by choice name, retain an explicit zero and test the full ballot bound, not just votes", () => {
  const { revision, evidence, locality } = fixture();
  const r = checkArlington(revision, evidence);
  assert.equal(r.choiceSum, 1701);
  assert.equal(r.thresholdUpperBound, 1101);
  assert.equal(r.choices.find(c => c.id === "wi-cc381").votes, 0);
  assert.equal(r.reportedWinner.id, "cs865");
  locality.ballotsCast = 2201;
  assert.equal(checkArlington(revision, evidence).thresholdUpperBound, 1101);
  locality.ballotsCast = 2202;
  assert.throws(() => checkArlington(revision, evidence), /Cannot verify a single round/);
});

test("fail closed on other contests, additional rounds, missing choices or an inconsistent winner", () => {
  for (const [mutate, expected] of [
    [f => f.contest.voteFor = 2, /voteFor/],
    [f => f.contest.rankedChoiceResults = [], /rankedChoiceResults/],
    [f => f.contest.contestType = "Candidate", /contestType/],
    [f => f.contest.ballotOptions.pop(), /choices/],
    [f => f.contest.ballotOptions[0].groupResults[0].voteCount++, /Method count/],
    [f => f.table[0][2] = "Round 2", /only Round 1/],
    [f => f.table.splice(2, 1), /Incomplete Round 1/],
    [f => f.table[2][0] = "C. Three", /duplicate round label/],
    [f => f.table[3][1] = "65% 110 votes", /count disagrees/],
    [f => f.table[2][1] = "0%", /malformed/],
    [f => f.locality.ballotsCast = 1700, /More first choices/],
    [f => f.evidence.winners = f.evidence.winners.replace("cs865", "cs866"), /Winner does not match/],
    [f => f.evidence.winners = f.evidence.winners.replace("County Board", "School Board"), /single County Board/],
    [f => f.evidence.winners += f.evidence.winners.split("\n")[1], /single County Board/],
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => checkArlington(f.revision, f.evidence), expected);
  }
});

test("reject cross-release evidence, invalid audit pointers and double counting", () => {
  for (const [mutate, expected] of [
    [f => f.evidence.sourceSha256 = "b".repeat(64), /another source/],
    [f => f.evidence.display.mediaExport += ".old", /mediaExport/],
    [f => f.locality.isOfficialResults = false, /isOfficialResults/],
    [f => f.locality.publishDate = "2026-11-17T16:00:01Z", /Mixed ENR/],
    [f => f.revision.raw.createdAt = "2026-11-16T00:00:00Z", /earlier revision/],
    [f => f.artifact.unsupportedContests[0].sourcePointer = "/results", /sourcePointer/],
    [f => f.artifact.rows.push({ contestId: "cc381" }), /ordinary rows/],
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => checkArlington(f.revision, f.evidence), expected);
  }
});

test("combined review covers each source option once and cannot clear another ranked contest", () => {
  const { revision, evidence, artifact } = fixture();
  const round = checkArlington(revision, evidence);
  const state = revision.raw.results;
  const contest = { id: "state", contestType: "Candidate", ballotOptions: [{ id: "a", voteCount: 4 }] };
  state.ballotItems.push(contest);
  assert.throws(() => checkCoverage(revision, round), /Uncovered option/);
  const row = { sourcePointer: "/results/ballotItems/0/ballotOptions/0",
    reportingUnitId: state.id, contestId: "state", candidateId: "a", votes: 4 };
  artifact.rows.push(row);
  assert.deepEqual(checkCoverage(revision, round), { ordinaryRows: 1, rankedRows: 4, uncoveredOptions: 0 });
  row.votes++;
  assert.throws(() => checkCoverage(revision, round), /invalid votes/);
  contest.contestType = "RankChoice";
  assert.throws(() => checkCoverage(revision, round), /Additional ranked contest/);
});

test("replay pins evidence bytes without changing the original audit or approving a release", () => {
  const { revision, evidence } = fixture();
  const saved = { ...evidence, state: JSON.stringify(evidence.state), locality: JSON.stringify(evidence.locality) };
  saved.closingMetadataDigests = [digest(saved.state), digest(saved.locality)];
  const bytes = Buffer.from(JSON.stringify(saved));
  const report = review(revision, bytes, digest(bytes));
  assert.equal(report.scopeStatus, "reconciled");
  assert.equal(report.publicationEligible, false);
  assert.equal(report.certificationVerified, false);
  assert.equal(report.originalExportStatus, "needs_review");
  assert.equal(revision.artifact.unsupportedContests.length, 1);
  assert.throws(() => review(revision, Buffer.from(bytes + " "), digest(bytes)), /digest mismatch/);
  saved.closingMetadataDigests[1] = digest("changed");
  const mixed = Buffer.from(JSON.stringify(saved));
  assert.throws(() => review(revision, mixed, digest(mixed)), /publication changed/);
});
