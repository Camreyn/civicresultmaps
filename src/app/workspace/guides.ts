type GuidedWorkflowCard = {
  body: string;
  key: string;
  label: string;
};

type GlossaryEntry = {
  definition: string;
  term: string;
};
type ReviewerChecklistItem = {
  item: string;
};

type MethodologySourceLink = {
  detail: string;
  href: string;
  label: string;
};
type MethodologyGuide = {
  caveat: string;
  guide: string[];
  id: string;
  links: MethodologySourceLink[];
  summary: string;
  title: string;
};
type FlagMethodologyGuide = {
  alternativeExplanations: string;
  calculatedFrom: string;
  id: string;
  label: string;
  threshold: string;
  validation: string;
};

export const flagMethodologyGuides: FlagMethodologyGuide[] = [
  {
    alternativeExplanations:
      "Large and small reporting units can differ by population composition, urban or rural geography, campus or military populations, registration mix, vote method mix, or how local units are grouped.",
    calculatedFrom:
      "Vote-share correlation: computes Pearson correlation between local candidate vote count and that candidate's vote share across the county's imported local rows.",
    id: "vote-share-pattern",
    label: "Vote-share pattern",
    threshold:
      "Flags when either major candidate's absolute correlation is at least 0.35, after the county has at least 8 local rows.",
    validation:
      "Compare against precinct demographics, urban/rural split, vote method reporting, historical baselines, and the source workbook's reporting-unit definitions.",
  },
  {
    alternativeExplanations:
      "Split-ticket voting, uncontested or weak comparison races, candidate incumbency, local campaign effects, and undervotes can create real down-ballot gaps.",
    calculatedFrom:
      "Averages the percent gap between presidential votes and same-party comparison-contest votes across imported local rows.",
    id: "average-down-ballot-difference",
    label: "Average down-ballot difference",
    threshold:
      "Flags when the Democratic or Republican average gap reaches 6 percent. Vote-share-only imports do not emit this flag.",
    validation:
      "Check the comparison contest, undervote totals, local candidate strength, recount/canvas notes, and whether every local row has the same contest coverage.",
  },
  {
    alternativeExplanations:
      "Localized split-ticket behavior, incomplete comparison contests, small local rows, reporting-unit boundaries, or data-entry quirks can make individual rows look unusual.",
    calculatedFrom:
      "Counts local rows where same-party presidential-versus-comparison difference is at least 15 percent and the candidate has at least 100 votes in that row.",
    id: "down-ballot-outliers",
    label: "Down-ballot outliers",
    threshold:
      "Flags when outlier rows reach at least 3 rows or 5 percent of the county's imported local rows, whichever is larger. Vote-share-only imports do not emit this flag.",
    validation:
      "Open the source rows, check candidate and contest coverage, compare neighboring units, and look for official correction notes before drawing conclusions.",
  },
];

export const reviewerChecklist: ReviewerChecklistItem[] = [
  { item: "Open the official source link or local artifact reference before sharing a finding." },
  { item: "Check whether the relevant chart or table is ready, partial, proxy, missing, or blocked." },
  { item: "Read the selected state's Data Notes and import caveats." },
  { item: "Consider normal explanations such as geography, demographics, vote method, contest differences, and reporting-unit grouping." },
  { item: "Compare against historical baselines, nearby jurisdictions, or official canvass notes when those records are available." },
  { item: "Save the exact state, jurisdiction, chart/table name, source document, and date reviewed." },
];

export const guidedWorkflowCards: GuidedWorkflowCard[] = [
  {
    body: "Start in Data Notes and Review Center, check readiness badges, inspect sources, then compare any advisory flags against normal explanations and missing evidence.",
    key: "review-state-workflow",
    label: "Review a state",
  },
  {
    body: "Use Electronic Integrity or Source Records request drafts, verify the custodian, then send the request outside the app. Drafts are source-availability requests, not allegations.",
    key: "public-records-request-workflow",
    label: "Submit a public-records request",
  },
  {
    body: "When an office replies, submit the response, file list, fee note, denial, redirect, or portal link through the GitHub response form for maintainer review.",
    key: "government-response-workflow",
    label: "Submit a government response",
  },
  {
    body: "Use Report Data Issue or the Source Drawer issue link when a URL, artifact, parser, status, caveat, sourceId, or displayed row needs correction.",
    key: "source-correction-workflow",
    label: "Report a data/source issue",
  },
  {
    body: "Use the Review Packet ZIP in Exports to share normalized CSV/JSON, sources, caveats, readiness, indicator summaries, missing-data checklists, and issue links.",
    key: "review-packet-workflow",
    label: "Export a review packet",
  },
];

export const glossaryEntries: GlossaryEntry[] = [
  {
    term: "Review row",
    definition:
      "A local reporting-unit row used for screening charts, usually precinct, ward, municipality, or county depending on the source.",
  },
  {
    term: "Turnout denominator",
    definition:
      "The registered-voter count used under ballots cast when calculating turnout. Timing and active/inactive voter rules can change comparisons.",
  },
  {
    term: "Comparison contest",
    definition:
      "A same-row down-ballot race used to compare presidential votes against another contest such as U.S. Senate or Governor.",
  },
  {
    term: "Source tier",
    definition:
      "A compact lineage label describing whether rows came from native official imports, legacy bundles, mixed imports, seed fallback, or pending data.",
  },
  {
    term: "Native import",
    definition:
      "A source-first parser built for current official artifacts and promoted through the app's ETL validation path.",
  },
  {
    term: "Legacy import",
    definition:
      "Rows imported from older static app-data bundles. Useful context, but less source-first than native official imports.",
  },
  {
    term: "Proxy chart",
    definition:
      "A chart that substitutes a weaker available variable because the preferred source field is missing.",
  },
  {
    term: "Advisory flag",
    definition:
      "A triage marker that says a pattern deserves human review. It is not proof of fraud, tampering, or misconduct.",
  },
  {
    term: "Vote-share correlation",
    definition:
      "A Pearson correlation check between local candidate vote count and that candidate's vote share across imported local rows.",
  },
  {
    term: "Down-ballot difference",
    definition:
      "The same-party gap between presidential votes and a comparison contest in the same reporting unit.",
  },
];

export const methodologyGuides: MethodologyGuide[] = [
  {
    caveat: "A scatterplot can show places that deserve audit follow-up, but it cannot prove tampering. Confirm any pattern against official canvass rows, reporting-unit definitions, recount/audit records, and local election administration notes.",
    guide: [
      "Use the vote-share scatterplot to find local reporting units where candidate share is unusual for the number of votes reported.",
      "Check whether outliers are explained by normal geography, precinct size, campus or military populations, late-counted ballot groups, or reporting-unit aggregation.",
      "Escalate only when a pattern survives source reconciliation and appears inconsistent with official canvass, audit, or recount records.",
    ],
    id: "vote-share-scatterplot",
    links: [
      {
        detail: "Federal voting-system standards and NIST voting-program context",
        href: "https://www.nist.gov/itl/voting",
        label: "NIST Voting Program",
      },
      {
        detail: "Federal voting-system certification standards",
        href: "https://www.eac.gov/voting-equipment/voluntary-voting-system-guidelines",
        label: "EAC Voluntary Voting System Guidelines",
      },
      {
        detail: "Official collection of state and local voting-system reports",
        href: "https://www.eac.gov/voting-equipment/voting-system-reports-collection",
        label: "EAC Voting System Reports Collection",
      },
    ],
    summary: "Use vote share versus vote count to find local rows that need source-level review.",
    title: "Vote-share scatterplot",
  },
  {
    caveat: "Drop-off can reflect ballot roll-off, undervotes, candidate-specific behavior, or reporting differences. Treat it as a comparison screen, not an accusation.",
    guide: [
      "Compare presidential votes with a same-row comparison contest where the source supports it.",
      "Look for broad distribution shifts, isolated reporting units with extreme same-party drop-off, and mismatch between presidential and comparison-contest totals.",
      "Verify that the comparison contest is valid for the same geography and ballot population before treating a drop-off pattern as meaningful.",
    ],
    id: "dropoff-histogram",
    links: [
      {
        detail: "Official voting-system testing and certification program",
        href: "https://www.eac.gov/election-technology/testing-certification-program-tc",
        label: "EAC Testing and Certification",
      },
      {
        detail: "Federal voting standards and cybersecurity research context",
        href: "https://www.nist.gov/itl/voting",
        label: "NIST Voting Program",
      },
      {
        detail: "Voting-system anomaly reporting and formal investigation records",
        href: "https://www.eac.gov/voting-equipment/quality-monitoring-program",
        label: "EAC Quality Monitoring Program",
      },
    ],
    summary: "Use presidential-versus-comparison drop-off to find unusual contest-to-contest movement.",
    title: "Drop-off histogram",
  },
  {
    caveat: "Turnout screens are only as good as their denominator. Do not compare jurisdictions until registration timing, same-day registration, inactive voters, and ballot-count definitions are understood.",
    guide: [
      "Check whether turnout uses registered voters, voting-eligible population, or another denominator.",
      "Flag impossible or near-impossible turnout values first, then inspect high-turnout clusters against source notes and local registration rules.",
      "Use turnout anomalies to request audit records, ballot accounting, or denominator clarification rather than to infer candidate effects directly.",
    ],
    id: "turnout-registration",
    links: [
      {
        detail: "Official EAVS data and codebook source for turnout and participation fields",
        href: "https://www.eac.gov/research-and-data/datasets-codebooks-and-surveys",
        label: "EAC Datasets, Codebooks, and Surveys",
      },
      {
        detail: "Federal voting-system guidance and research context",
        href: "https://www.nist.gov/itl/voting",
        label: "NIST Voting Program",
      },
      {
        detail: "Voting-system quality monitoring and anomaly reporting",
        href: "https://www.eac.gov/voting-equipment/quality-monitoring-program",
        label: "EAC Quality Monitoring Program",
      },
    ],
    summary: "Use turnout and registration denominators to find accounting questions before candidate-level claims.",
    title: "Turnout and registration checks",
  },
  {
    caveat: "Historical movement is context, not evidence by itself. Large shifts can be real and should be checked against demographic, turnout, candidate, redistricting, and reporting-unit changes.",
    guide: [
      "Compare the current result with prior years at the same geography whenever possible.",
      "Prioritize counties or local units with large movement plus other independent flags, such as source reconciliation gaps or unusual drop-off.",
      "Check whether boundaries, reporting units, party coalitions, ballot access, and turnout composition changed before escalating.",
    ],
    id: "historical-baselines",
    links: [
      {
        detail: "Official federal voting and election-administration datasets",
        href: "https://www.eac.gov/research-and-data/datasets-codebooks-and-surveys",
        label: "EAC Datasets, Codebooks, and Surveys",
      },
      {
        detail: "Official state/local voting-system reports posted by EAC",
        href: "https://www.eac.gov/voting-equipment/voting-system-reports-collection",
        label: "EAC Voting System Reports Collection",
      },
      {
        detail: "Federal voting-system standards and research context",
        href: "https://www.nist.gov/itl/voting",
        label: "NIST Voting Program",
      },
    ],
    summary: "Use prior elections to separate normal political movement from rows needing review.",
    title: "Historical baseline movement",
  },
  {
    caveat: "A Klimek-style fingerprint is drawn only where vote share and turnout can be paired for the same canonical county or exact reporting-unit identity. Missing matches are a data limitation, not evidence.",
    guide: [
      "Use a true vote fingerprint only when candidate share and turnout percentage are available for the same reporting units.",
      "Look for dense bands, tails, or clusters that combine very high turnout with one-sided vote share, then verify against source denominators.",
      "Compare the scatterplot with its aligned marginal histograms, but remember that bucket width changes the density cue rather than the exact point coordinates.",
    ],
    id: "klimek-fingerprint",
    links: [
      {
        detail: "Official EAC source family for turnout and participation denominators",
        href: "https://www.eac.gov/research-and-data/datasets-codebooks-and-surveys",
        label: "EAC Datasets, Codebooks, and Surveys",
      },
      {
        detail: "Voting-system standards and election-technology research context",
        href: "https://www.nist.gov/itl/voting",
        label: "NIST Voting Program",
      },
      {
        detail: "Official voting-system quality monitoring and anomaly records",
        href: "https://www.eac.gov/voting-equipment/quality-monitoring-program",
        label: "EAC Quality Monitoring Program",
      },
    ],
    summary: "Use exact-identity vote fingerprints cautiously to compare the loaded winner's vote share with turnout.",
    title: "Klimek-style fingerprints",
  },
  {
    caveat: "Shpilkin-style views are sensitive to binning, geography size, candidate choice, source coverage, and turnout definition. They describe distribution shape; official audits and source reconciliation are still required before drawing conclusions.",
    guide: [
      "Choose candidate share or turnout, then compare vote-weighted and equal-unit views at 1%, 2%, 5%, and 10% bucket widths.",
      "Compare state-by-county, state-by-local-unit, and canonically selected county-by-local-unit scopes without assuming unlike reporting grains are comparable.",
      "Use a durable pattern to guide source checks and document requests: denominator definitions, ballot accounting, audit reports, recount records, and official canvass detail.",
    ],
    id: "shpilkin-diagnostics",
    links: [
      {
        detail: "Official voting-system reports and studies submitted to EAC",
        href: "https://www.eac.gov/voting-equipment/voting-system-reports-collection",
        label: "EAC Voting System Reports Collection",
      },
      {
        detail: "Official EAC data and survey source family for turnout context",
        href: "https://www.eac.gov/research-and-data/datasets-codebooks-and-surveys",
        label: "EAC Datasets, Codebooks, and Surveys",
      },
      {
        detail: "Federal voting-system standards and research context",
        href: "https://www.nist.gov/itl/voting",
        label: "NIST Voting Program",
      },
    ],
    summary: "Use vote-share and turnout distribution shapes to prioritize source-level verification.",
    title: "Shpilkin-style distribution histograms",
  },
];
