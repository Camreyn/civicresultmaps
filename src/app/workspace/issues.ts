const githubIssueUrl = "https://github.com/Camreyn/civicresultmaps/issues/new";
const githubDataReviewTemplate = "data-review.yml";
const githubRecordsResponseTemplate = "records-response.yml";

export function buildReportIssueUrl(input: {
  chart?: string;
  context: string;
  jurisdiction?: string;
  sourceUrl?: string;
  stateCode: string;
  stateName: string;
}) {
  const title = `[Data issue] ${input.stateCode}${input.jurisdiction ? ` ${input.jurisdiction}` : ""}`;
  const area = input.jurisdiction ?? "Statewide / not selected";
  const chartOrTable = input.chart ?? input.context;
  const params = new URLSearchParams({
    issue_type: input.chart ? "Chart caveat or warning" : "Other data review",
    labels: "data-review",
    jurisdiction: area,
    state: `${input.stateName} (${input.stateCode})`,
    template: githubDataReviewTemplate,
    title,
    what_looks_wrong: `Context: ${chartOrTable}. Please describe the exact app value, chart, flag, source, or status text that should be reviewed.`,
  });

  if (input.sourceUrl) {
    params.set("source_url", input.sourceUrl);
  }

  return `${githubIssueUrl}?${params.toString()}`;
}

export function buildRecordsResponseUrl(input: {
  custodian?: string;
  requestId?: string;
  stateCode: string;
  stateName: string;
}) {
  const params = new URLSearchParams({
    custodian: input.custodian ?? "",
    labels: "records-request,data-review",
    request_id: input.requestId ?? "",
    response_summary: "Paste or summarize the official response here. Include links, filenames, dates, fee notes, denials, redirects, or records produced.",
    state: `${input.stateName} (${input.stateCode})`,
    template: githubRecordsResponseTemplate,
    title: `[Records response] ${input.stateCode}${input.requestId ? ` ${input.requestId}` : ""}`,
  });

  return `${githubIssueUrl}?${params.toString()}`;
}
