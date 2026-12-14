import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const crmScreening = readFileSync("src/app/workspace/screening.tsx", "utf8");
const crmReview = readFileSync("src/app/workspace/review.ts", "utf8");
const crmQuality = readFileSync("src/app/workspace/quality.tsx", "utf8");
const crmStatus = readFileSync("src/app/workspace/status.ts", "utf8");
const crmTour = readFileSync("src/app/workspace/tour.ts", "utf8");

function test(name, fn) {
  fn();
  console.log(`ok - ${name}`);
}

test("review center exposes evidence readiness and flag explainability tools", () => {
  const tabs = readFileSync("src/app/workspace-tabs.tsx", "utf8");
  const styles = readFileSync("src/app/globals.css", "utf8");

  assert.match(tabs, /Evidence Review Toolkit/);
  assert.match(tabs, /buildEvidenceReadinessDimensions/);
  assert.match(crmReview, /readinessGateLabel/);
  assert.match(tabs, /Flag Explainability Panel/);
  assert.match(crmQuality, /GraphReadinessStatus/);
  assert.match(crmStatus, /Ready/);
  assert.match(crmStatus, /Partial/);
  assert.match(crmStatus, /Proxy/);
  assert.match(crmStatus, /Blocked/);
  assert.match(crmQuality, /Blocking reason/);
  assert.match(tabs, /What source would improve this\?/);
  assert.match(tabs, /buildFlagExplanation/);
  assert.match(crmTour, /source context/);
  assert.match(tabs, /Why it appeared/);
  assert.match(tabs, /Formula \/ threshold/);
  assert.match(tabs, /Normal explanations to check/);
  assert.match(tabs, /Missing evidence/);
  assert.match(tabs, /Next review action/);
  assert.match(crmTour, /denominator context/);
  assert.match(crmTour, /audit context/);
  assert.match(tabs, /do not allege wrongdoing|not risk or proof|not to declare conclusions/);
  assert.match(styles, /evidence-toolkit/);
  assert.match(styles, /readiness-score/);
  assert.match(styles, /flag-explain-panel/);
});

test("guided tour includes evidence review toolkit steps", () => {

  assert.match(crmTour, /id: "evidence-toolkit"/);
  assert.match(crmTour, /id: "evidence-readiness-score"/);
  assert.match(crmTour, /id: "flag-explainability-panel"/);
  assert.match(crmTour, /id: "evidence-toolkit-empty"/);
  assert.match(crmTour, /id: "guided-workflows"/);
  assert.match(crmTour, /id: "export-review-packet"/);
  assert.match(crmTour, /target: "\[data-tour='guided-workflows'\]"/);
  assert.match(crmTour, /target: "\[data-tour='export-review-packet'\]"/);
  assert.match(crmTour, /target: "\[data-tour='evidence-toolkit'\]"/);
  assert.match(crmTour, /target: "\[data-tour='flag-explainability-panel'\]"/);
  assert.match(crmTour, /Low score means collect evidence before interpreting flags/);
});
test("review center exposes focused subviews", () => {
  const tabs = readFileSync("src/app/workspace-tabs.tsx", "utf8");
  const styles = readFileSync("src/app/globals.css", "utf8");

  assert.match(tabs, /type ReviewView = "overview" \| "tools" \| "screening" \| "indicators" \| "methodology"/);
  assert.match(tabs, /reviewViewOptions/);
  assert.match(tabs, /data-tour="review-subnav"/);
  assert.match(tabs, /data-tour="review-overview"/);
  assert.match(tabs, /data-tour="review-tools-view"/);
  assert.match(crmScreening, /data-tour="review-screening-view"/);
  assert.match(tabs, /data-tour="review-indicators-view"/);
  assert.match(tabs, /data-tour="review-methodology-view"/);
  assert.match(crmTour, /reviewView: "tools"/);
  assert.match(crmTour, /reviewView: "screening"/);
  assert.match(crmTour, /reviewView: "methodology"/);
  assert.match(styles, /review-subnav/);
  assert.match(styles, /review-overview-grid/);
  assert.match(styles, /review-action-stack/);
});
