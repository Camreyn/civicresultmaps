// Fictional county-level contest and authorities. Never import this from the app.
import { midtermEvent, readMidtermReleases } from "../../src/lib/midterm-releases.ts";

const at = (day: number) => "2026-11-" + day + "T08:30:00.000Z";

function release(corrected: boolean) {
  const id = corrected ? "fixture-update" : "fixture-canvass";
  const day = corrected ? 14 : 12;
  const sourceId = "fixture-export";
  const sourceSha256 = (corrected ? "b" : "a").repeat(64);
  const counts = (a: number, b: number) => [{ choiceId: "a", votes: a }, { choiceId: "b", votes: b }];
  const choices = [
    { id: "a", label: "Choice A", votes: corrected ? 68 : 70 },
    { id: "b", label: "Choice B", votes: corrected ? 35 : 30 },
  ];
  const units = [
    { id: "north", label: "Example North", totalVotes: corrected ? 63 : 60,
      counts: corrected ? counts(38, 25).reverse() : counts(40, 20) },
    { id: "south", label: "Example South", totalVotes: 40, counts: counts(30, 10) },
  ];
  return {
    id, state: "WI", contestId: "fixture-question", contestTitle: "Synthetic question", reportingGrain: "county",
    certificationStatus: corrected ? "unofficial" : "certified", publicationEligible: true,
    statusSourceUrl: "https://example.org/" + id, statusCheckedAt: at(day), publishedAt: at(day),
    certificationEvidenceUrl: corrected ? null : "https://example.org/record",
    supersedes: corrected ? "fixture-canvass" : null,
    correctionNote: corrected ? "Revised Example North export." : null, coverageNote: "Two fictional units only.",
    sourceRevisions: [{
      sourceId, sourceSha256, authority: "Fixture authority", sourceUrl: "https://example.org/report",
      sourceUpdatedAt: corrected ? at(day - 1) : null, retrievedAt: at(day), parser: "test-v1",
    }],
    results: {
      releaseId: id, sourceId, sourceSha256, publicationApproved: true, expectedUnits: 2, totalVotes: corrected ? 103 : 100,
      approvalEvidenceUrl: "https://example.org/review/" + id, approvedAt: at(day),
      choices: corrected ? choices.reverse() : choices, units: corrected ? units.reverse() : units,
    },
  };
}

export const fixtureCatalog = () => ({ eventId: midtermEvent.id, releases: [release(false), release(true)] });
export const fixtureReports = () => readMidtermReleases(fixtureCatalog());
