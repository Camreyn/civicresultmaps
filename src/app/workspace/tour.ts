import type { TourStep, TourTabKey } from "../guided-tour";

type WorkspaceTourContext = {
  visibleTabs: TourTabKey[];
  hasCoverage: boolean;
  hasElectronicDraft: boolean;
  hasElectronicRequestRows: boolean;
  hasSourceRecordsDraft: boolean;
  hasSourceRecordsRequestRows: boolean;
  hasEquipmentRows: boolean;
  hasHistoricalRows: boolean;
  hasImportRuns: boolean;
  hasResults: boolean;
  hasReviewRows: boolean;
  hasSources: boolean;
  hasTurnoutRows: boolean;
  hasVoteMethodRows: boolean;
  stateName: string;
};
type TourFeature = {
  build: (context: WorkspaceTourContext) => TourStep[];
  key: string;
};

const tourFeatureRegistry: TourFeature[] = [
  {
    key: "workspace",
    build: (context) => [
      {
        body: "Use these tabs as the main workspace. The tour will switch tabs for you and point at the important controls.",
        id: "tabs",
        target: "[data-tour='tab-bar']",
        title: "Start with the workspace tabs",
      },
      {
        body: `Pick a state here. The rest of the page reloads around ${context.stateName}'s results, source records, and data status.`,
        fallbackTarget: "[data-tour='workspace']",
        id: "states",
        target: "[data-tour='state-sidebar']",
        title: "Choose a state",
      },
      {
        body: "These compact badges summarize the selected state's data families at a glance: results, sources, map, review rows, turnout, and historical coverage. Loaded, partial, and missing describe what the app can currently show.",
        fallbackTarget: "[data-tour='state-sidebar']",
        id: "state-badges",
        target: "[data-tour='selected-state-badges']",
        title: "Read state data badges",
      },
      {
        body: "Use this legend when scanning states. A full marker means loaded, a warning marker means partial, and a missing marker means the app is still waiting on that data family.",
        fallbackTarget: "[data-tour='state-sidebar']",
        id: "state-badge-legend",
        target: "[data-tour='state-data-legend']",
        title: "Decode badge status",
      },
      {
        body: context.hasCoverage
          ? "This summary shows national loading progress and the broad readiness posture before you drill into one state."
          : "National loading progress appears here when the coverage summary is available.",
        fallbackTarget: "[data-tour='workspace']",
        id: "overview",
        target: ".national-overview",
        title: "Check national coverage",
      },
      {
        body: "The Readiness page is the wider audit dashboard. It lists parser coverage, source status, validation counts, and blockers across states.",
        fallbackTarget: "[data-tour='workspace']",
        id: "readiness-link",
        target: "[data-tour='readiness-link']",
        title: "Open the readiness dashboard",
      },
      {
        body: "Data Notes explain what is present, what is partial, and why missing pieces are not loaded yet. This is the first stop before interpreting a map or chart.",
        fallbackTarget: "[data-tour='workspace']",
        id: "data-notes",
        target: "[data-tour='data-notes']",
        title: "Start with Data Notes",
      },
      {
        body: "If a value, caveat, source, or status looks wrong, this link opens a prefilled GitHub issue so reviewers can report the exact thing to check.",
        fallbackTarget: "[data-tour='data-notes']",
        id: "report-data-issue",
        target: "[data-tour='report-data-issue']",
        title: "Report data issues",
      },
    ],
  },
  {
    key: "map",
    build: (context) => [
      {
        body: context.hasResults
          ? "Winner, Margin, Votes, and Method change how the map is shaded. The readout next to the buttons updates when you hover or select a boundary."
          : "Map controls appear here once certified result rows are loaded for the selected state.",
        fallbackTarget: "[data-tour='map-panel']",
        id: "map-controls",
        tab: "map",
        target: "[data-tour='map-controls']",
        title: "Change the map mode",
      },
      ...(context.hasVoteMethodRows
        ? [
            {
              body: "Select Method to shade counties by EAC-reported participation method, such as mail votes or in-person early voting. It is participation data, not a candidate-by-method breakdown.",
              fallbackTarget: "[data-tour='map-controls']",
              id: "vote-method-layer",
              tab: "map" as const,
              target: "[data-tour='method-mode-button']",
              title: "Use the vote-method layer",
            },
          ]
        : []),
      ...(context.hasResults
        ? [
            {
              body: "Click or keyboard-select a county to pin it. Blue and red come from the loaded winner; intensity comes from margin or vote volume depending on the mode.",
              fallbackTarget: "[data-tour='map-panel']",
              id: "map",
              tab: "map" as const,
              target: "[data-tour='county-map']",
              title: "Read the county map",
            },
            {
              body: "This drawer is the receipt for the selected place: candidate votes, winner margin, source link, and advisory indicators when they exist.",
              fallbackTarget: "[data-tour='map-panel']",
              id: "drawer",
              tab: "map" as const,
              target: "[data-tour='jurisdiction-drawer']",
              title: "Inspect one jurisdiction",
            },
            {
              body: "The table is the same data as the map in spreadsheet form. Sort by margin or vote total, filter by name, and jump back to a source record.",
              fallbackTarget: "[data-tour='map-panel']",
              id: "results-table",
              tab: "map" as const,
              target: "[data-tour='results-table']",
              title: "Use the results table",
            },
          ]
        : []),
    ],
  },
  {
    key: "review",
    build: (context) =>
      context.hasReviewRows
        ? [
            {
              body: "The Review Center collects advisory indicators. These are triage prompts for human review, not claims by themselves.",
              fallbackTarget: "[data-tour='review-panel']",
              id: "review",
              reviewView: "overview",
              tab: "review",
              target: "[data-tour='review-overview']",
              title: "Review flagged patterns",
            },
            {
              body: "The Evidence Review Toolkit shows whether this state has enough source-backed inputs for responsible advisory review. Treat the score as readiness, not risk or proof.",
              fallbackTarget: "[data-tour='review-panel']",
              id: "evidence-toolkit",
              reviewView: "tools",
              tab: "review",
              target: "[data-tour='evidence-toolkit']",
              title: "Open the evidence toolkit",
            },
            {
              body: "The readiness score combines certified results, source provenance, local review rows, comparison contests, turnout denominators, geometry, history, and audit/CVR/equipment context. Low score means collect evidence before interpreting flags.",
              fallbackTarget: "[data-tour='evidence-toolkit']",
              id: "evidence-readiness-score",
              reviewView: "tools",
              tab: "review",
              target: "[data-tour='evidence-readiness-score']",
              title: "Check review readiness first",
            },
            {
              body: "The flag explainability panel links top advisory flags to source context, denominator context, audit context, and remaining evidence needs. Use it to decide the next source check, not to declare conclusions.",
              fallbackTarget: "[data-tour='evidence-toolkit']",
              id: "flag-explainability-panel",
              reviewView: "tools",
              tab: "review",
              target: "[data-tour='flag-explainability-panel']",
              title: "Explain flags before escalating",
            },
            {
              body: "This guide is the table of contents for advisory flags. It explains how Vote-Share Pattern, Down-ballot Difference, and Down-ballot Outliers are calculated and what normal explanations to check first.",
              fallbackTarget: "[data-tour='review-panel']",
              id: "flag-guide",
              reviewView: "methodology",
              tab: "review",
              target: "[data-tour='flag-guide']",
              title: "Use the flag guide",
            },
            {
              body: "The scatterplot compares local vote totals against vote share. Outliers are places worth inspecting against sources and local context.",
              fallbackTarget: "[data-tour='review-panel']",
              id: "scatter",
              reviewView: "screening",
              tab: "review",
              target: "[data-tour='review-scatter']",
              title: "Read the vote-share scatterplot",
            },
            {
              body: "When the app detects missing rows, partial coverage, fragile counts, or unreconciled source context, charts are faded until the user acknowledges those limits. The listed reasons are specific to the selected chart.",
              fallbackTarget: "[data-tour='review-scatter']",
              id: "chart-caveat-gate",
              reviewView: "screening",
              skipIfMissing: true,
              tab: "review",
              target: "[data-tour='chart-caveat-gate']",
              title: "Acknowledge chart caveats",
            },
            {
              body: "The drop-off histogram buckets local drop-off values. It is useful for seeing whether a pattern is isolated or appears across many rows.",
              fallbackTarget: "[data-tour='review-panel']",
              id: "dropoff",
              reviewView: "screening",
              tab: "review",
              target: "[data-tour='review-dropoff']",
              title: "Read the drop-off histogram",
            },
            {
              body: "Use this issue link when a review chart, flag, or row looks off. It includes the selected state and review context so a follow-up can start from the right source family.",
              fallbackTarget: "[data-tour='review-panel']",
              id: "report-review-issue",
              tab: "review",
              target: "[data-tour='report-review-issue']",
              title: "Report review findings carefully",
            },
          ]
        : [
            {
              body: `${context.stateName} does not currently have statistical screening rows loaded, so the tour stops at the empty-state panel instead of highlighting missing charts.`,
              fallbackTarget: "[data-tour='workspace']",
              id: "review-empty",
              tab: "review",
              target: "[data-tour='review-panel']",
              title: "Review coverage depends on rows",
            },
            {
              body: "The Evidence Review Toolkit still works when charts are missing. It shows which source families are blocking responsible advisory review and what evidence to collect next.",
              fallbackTarget: "[data-tour='review-panel']",
              id: "evidence-toolkit-empty",
              reviewView: "tools",
              tab: "review",
              target: "[data-tour='evidence-toolkit']",
              title: "Use tools before charts are ready",
            },
            {
              body: "Even when charts are not loaded, the Data Notes and Source Planner explain why. Missing review rows usually means the state still needs lower-level official data before advisory charts can be shown.",
              fallbackTarget: "[data-tour='workspace']",
              id: "review-empty-data-notes",
              tab: "review",
              target: "[data-tour='data-notes']",
              title: "Check why review is missing",
            },
          ],
  },
  {
    key: "history",
    build: (context) =>
      context.hasHistoricalRows || context.hasReviewRows || context.hasTurnoutRows
        ? [
            {
              body: context.hasHistoricalRows
                ? "Historical charts compare older results. The Klimek and Shpilkin workbenches separately use selected-election review and turnout rows when those inputs are available."
                : "Historical baselines are not loaded, but the Klimek and Shpilkin workbenches can still use the selected election's review and turnout rows.",
              fallbackTarget: "[data-tour='history-panel']",
              id: "history",
              tab: "history",
              target: "[data-tour='history-charts']",
              title: "Compare historical baselines",
            },
            {
              body: context.hasReviewRows || context.hasTurnoutRows
                ? "The Klimek meta-chart intersects exact turnout and winner-share points with aligned marginal histograms. The Shpilkin workbench exposes each distribution separately. Treat every shape as a prompt for source review, not a conclusion."
                : "Fingerprint views require compatible vote-share and turnout inputs for the same reporting units.",
              fallbackTarget: "[data-tour='history-panel']",
              id: "fingerprints",
              tab: "history",
              target: "[data-tour='history-klimek']",
              title: "Use diagnostic graph views carefully",
            },
          ]
        : [
            {
              body: `${context.stateName} does not currently have historical baseline rows loaded, so this tour step points to the empty-state panel.`,
              fallbackTarget: "[data-tour='workspace']",
              id: "history-empty",
              tab: "history",
              target: "[data-tour='history-panel']",
              title: "Historical coverage depends on rows",
            },
          ],
  },
  {
    key: "electronic",
    build: (context) => [
      {
        body: "Electronic Integrity tracks records needed to reconcile electronic outputs against official totals, paper or audit evidence, and custody records. Missing rows mean records still need to be requested or loaded, not that misconduct occurred.",
        fallbackTarget: "[data-tour='workspace']",
        id: "electronic-integrity",
        tab: "electronic",
        target: "[data-tour='electronic-integrity']",
        title: "Open the electronic records workflow",
      },
      {
        body: "Start with the Request guide. It explains what the records request asks for, normal outcomes such as fees or redirects, and why sending a request is not an allegation.",
        fallbackTarget: "[data-tour='electronic-integrity']",
        id: "request-guide",
        tab: "electronic",
        target: "[data-tour='request-guide-button']",
        title: "Read the request guide first",
      },
      ...(context.hasElectronicRequestRows
        ? [
            {
              body: "This banner appears when the selected state has records requests that need review. Use it to open the guide or jump into the prepared request draft.",
              fallbackTarget: "[data-tour='electronic-integrity']",
              id: "request-queue",
              tab: "electronic" as const,
              target: "[data-tour='request-attention-banner']",
              title: "Find requests that need review",
            },
          ]
        : []),
      ...(context.hasElectronicDraft
        ? [
            {
              body: "Use Copy email draft when you want to paste the request into your own email account or records portal. Review the recipient and custodian before sending.",
              fallbackTarget: "[data-tour='request-draft-panel']",
              id: "copy-request-email",
              tab: "electronic" as const,
              target: "[data-tour='request-copy-email']",
              title: "Copy the request email text",
            },
          ]
        : []),
      ...(context.hasSourceRecordsRequestRows
        ? [
            {
              body: "Source-records requests are separate from electronic-integrity evidence requests. The app prepares the draft and packet context here; you verify the custodian, send it yourself, and submit replies through the response form.",
              fallbackTarget: "[data-tour='electronic-integrity']",
              id: "source-records-request-draft",
              tab: "electronic" as const,
              target: "[data-tour='source-records-request-draft']",
              title: "Use the separate source-records flow",
            },
          ]
        : []),
      ...(context.hasElectronicRequestRows
        ? [
            {
              body: "After an office replies, use this GitHub form to submit the response, files, portal link, fee estimate, denial, redirect, or follow-up notes so maintainers can verify and load the source evidence.",
              fallbackTarget: "[data-tour='request-draft-panel']",
              id: "submit-records-response",
              tab: "electronic" as const,
              target: "[data-tour='request-submit-response']",
              title: "Submit received records or replies",
            },
          ]
        : []),
    ],
  },
  {
    key: "planner",
    build: () => [
      {
        body: "The Source Planner shows which data families are ready, pending, or waiting on better source files for the selected state.",
        fallbackTarget: "[data-tour='workspace']",
        id: "planner",
        tab: "planner",
        target: "[data-tour='source-planner']",
        title: "Check source readiness",
      },
    ],
  },
  {
    key: "data",
    build: (context) => [
      {
        body: context.hasSources
          ? "Data and Sources is the bibliography. Open official links, review parser names, and confirm whether a source is loaded or still a candidate."
          : "Source records appear here when an imported source package is available for the selected state.",
        fallbackTarget: "[data-tour='data-sources']",
        id: "sources",
        tab: "data",
        target: "[data-tour='source-links']",
        title: "Trace numbers back to sources",
      },
      {
        body: context.hasVoteMethodRows
          ? "Vote Methods summarizes EAC participation-method rows. These values can also be viewed as a county map layer from the Map tab."
          : `${context.stateName} does not currently have normalized EAC vote-method rows loaded, so the Method map step is skipped for this state.`,
        fallbackTarget: "[data-tour='data-sources']",
        id: "vote-method-summary",
        tab: "data",
        target: "[data-tour='vote-method-summary']",
        title: "Review vote methods",
      },
      {
        body: context.hasEquipmentRows
          ? "Equipment summarizes county-level administration context such as vendor, voting system, tabulation, paper record, and poll-book fields."
          : `${context.stateName} does not currently have normalized equipment context rows loaded.`,
        fallbackTarget: "[data-tour='data-sources']",
        id: "equipment-context",
        tab: "data",
        target: "[data-tour='equipment-context']",
        title: "Check equipment context",
      },
      {
        body: "Candidate-by-method needs an official source that reports candidate totals split by ballot method. The current EAC method rows describe how people voted, not who each method selected.",
        fallbackTarget: "[data-tour='vote-method-summary']",
        id: "candidate-method-note",
        tab: "data",
        target: "[data-tour='candidate-method-note']",
        title: "Separate candidate by method",
      },
    ],
  },
  {
    key: "methodology",
    build: () => [
      {
        body: "Methodology explains what the app is allowed to claim, what the indicators mean, and what should not be overinterpreted.",
        fallbackTarget: "[data-tour='workspace']",
        id: "methodology",
        tab: "methodology",
        target: "[data-tour='methodology']",
        title: "Read the methodology",
      },
      {
        body: "The reviewer checklist and glossary are the public-review rules of the road. Use them before sharing or escalating anything from a flag or chart.",
        fallbackTarget: "[data-tour='methodology']",
        id: "reviewer-checklist",
        tab: "methodology",
        target: "[data-tour='reviewer-checklist']",
        title: "Use the reviewer checklist",
      },
      {
        body: "Guided Workflows keeps the main reviewer paths in the tour: review a state, request records, submit government responses, report source corrections, and export a review packet.",
        fallbackTarget: "[data-tour='methodology']",
        id: "guided-workflows",
        tab: "methodology",
        target: "[data-tour='guided-workflows']",
        title: "Follow guided workflows",
      },
    ],
  },
  {
    key: "exports",
    build: () => [
      {
        body: "Export buttons create browser-side CSVs from the selected state, and the API list gives direct JSON endpoints for external checks.",
        fallbackTarget: "[data-tour='workspace']",
        id: "exports",
        tab: "exports",
        target: "[data-tour='exports']",
        title: "Export data or use the API",
      },
      {
        body: "Use Export a review packet when a reviewer needs the shareable ZIP with CSV/JSON data, source manifest, caveats, readiness summary, indicator summary, missing-data checklist, and issue links.",
        fallbackTarget: "[data-tour='exports']",
        id: "export-review-packet",
        tab: "exports",
        target: "[data-tour='export-review-packet']",
        title: "Export a review packet",
      },
    ],
  },
  {
    key: "imports",
    build: (context) => [
      {
        body: context.hasImportRuns
          ? "Import Runs show when ETL promotion happened and whether it finished cleanly. This is useful for auditing freshness."
          : "Import Runs will list ETL promotion history when a selected-state import run has been recorded.",
        fallbackTarget: "[data-tour='workspace']",
        id: "imports",
        tab: "imports",
        target: "[data-tour='import-runs']",
        title: "Check import history",
      },
    ],
  },
  {
    key: "support",
    build: () => [
      {
        body: "The Support tab explains how contributions help with hosting, database costs, source collection, validation, and continued development.",
        fallbackTarget: "[data-tour='workspace']",
        id: "support",
        tab: "support",
        target: "[data-tour='support-card']",
        title: "Support the project",
      },
    ],
  },
];

const tourChapterLabels: Record<string, string> = {
  workspace: "Orientation",
  map: "Map",
  review: "Review",
  history: "History",
  electronic: "Records",
  planner: "Sources",
  data: "Data",
  methodology: "Method",
  exports: "Exports",
  imports: "Imports",
  support: "Support",
};

export function buildWorkspaceTourSteps(context: WorkspaceTourContext) {
  return tourFeatureRegistry.flatMap((feature) => feature.build(context).map((step) => ({
    ...step,
    chapter: tourChapterLabels[feature.key] ?? "Workspace",
  }))).filter(step => !step.tab || context.visibleTabs.includes(step.tab));
}
