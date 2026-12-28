import { glossaryEntries, methodologyGuides } from "@/app/workspace/guides";

export type MethodologySection = {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
};

export type MethodologyArticle = {
  slug: string;
  title: string;
  summary: string;
  reviewedOn: string;
  intro: string;
  sections: MethodologySection[];
  workedExample: {
    title: string;
    rows: { label: string; value: string }[];
    takeaway: string;
  };
  appLinks: { label: string; href: string }[];
  sources: { label: string; href: string; detail: string }[];
};

export const methodologyArticles = [
  {
    slug: "signed-margins-and-swings",
    title: "Read signed margins and swings",
    summary: "A plain-language guide to party margins, year-to-year swings, and the checks that keep unlike elections from being compared.",
    reviewedOn: "2026-12-27",
    intro: "A signed margin keeps direction and size together. It can summarize movement, but it is only meaningful when the geography, contest, vote universe, and candidate or party mapping are comparable.",
    sections: [
      {
        heading: "Start with one definition",
        paragraphs: [
          "Compare calculates (Democratic votes − Republican votes) ÷ all reported presidential votes × 100. The denominator includes other candidates and reported write-ins. A positive margin favors Democrats; a negative margin favors Republicans. The county profile also shows the size of the gap without its sign.",
          "A swing is current signed margin minus the earlier signed margin, expressed in percentage points. It is not the same thing as a change in either candidate's vote count or a change in turnout.",
        ],
        bullets: [
          "Match the same canonical geography first; do not compare a county with a precinct or a changed boundary.",
          "Confirm the contests and years are comparable, including party or candidate substitutions and write-in treatment.",
          "Read a large movement alongside turnout, source status, historical notes, and reporting-unit changes.",
        ],
      },
      {
        heading: "What a swing can and cannot say",
        paragraphs: [
          "A swing is a descriptive comparison. It can identify a place for follow-up, but it does not explain why voters moved and does not establish an error or misconduct. Candidate changes, coalition changes, redistricting, turnout composition, and reporting definitions can all move the number.",
        ],
      },
    ],
    workedExample: {
      title: "Worked example: a shift without a flip",
      rows: [
        { label: "2020 margin", value: "540 D, 440 R and 20 other: (540 − 440) ÷ 1,000 × 100 = +10 points" },
        { label: "2024 margin", value: "490 D, 470 R and 40 other: (490 − 470) ÷ 1,000 × 100 = +2 points" },
        { label: "Swing", value: "+2 − (+10) = −8 percentage points" },
      ],
      takeaway: "The Democratic candidate led in both years, but the gap narrowed by eight points. Compare labels that change R +8.00 pp swing. It does not mean eight percent of voters switched parties.",
    },
    appLinks: [
      { label: "Open the swing map", href: "/compare?mapMode=swing" },
      { label: "Browse result datasets", href: "/datasets" },
      { label: "Read the flips API", href: "/api/v1/flips?from=2020&to=2024" },
    ],
    sources: [
      { label: "EAC datasets, codebooks, and surveys", href: "https://www.eac.gov/research-and-data/datasets-codebooks-and-surveys", detail: "Official federal source family for election-administration definitions and participation context." },
      { label: "Civic Result Maps comparison workspace", href: "/compare", detail: "Public comparison view; retain its source and caveat fields when interpreting a result." },
    ],
  },
  {
    slug: "comparing-turnout-denominators",
    title: "Compare turnout denominators responsibly",
    summary: "Why ballots cast divided by registered voters is only a useful rate after denominator timing, scope, and voter-status rules are checked.",
    reviewedOn: "2026-12-27",
    intro: "Turnout is a ratio. Before comparing percentages, check which ballots and which voters the source counted.",
    sections: [
      {
        heading: "Name both parts of the ratio",
        paragraphs: [
          ...glossaryEntries.filter(entry => entry.term === "Turnout denominator").map(entry => entry.term + ": " + entry.definition),
          "A common rate is ballots cast ÷ registered voters × 100. Ballots cast can mean ballots counted, voters voting, or another election-level field; registered voters can mean active voters, all registered voters, a report-of-registration snapshot, or a source-specific list. Those definitions are not interchangeable.",
          "Before comparing jurisdictions, record the election, reporting grain, denominator date, active/inactive treatment, same-day registration treatment, and whether the numerator covers the same population. A missing denominator is a data gap, not permission to substitute zero.",
        ],
        bullets: [
          "Use the same grain: county-to-county or precinct-to-precinct, not a mixed comparison.",
          "Treat a state fallback or secondary denominator as caveated context unless the source package documents the join and timing.",
          "Investigate impossible or near-impossible rates as accounting questions first; do not infer candidate effects from them.",
        ],
      },
      {
        heading: "A denominator can change the story",
        paragraphs: [
          "Two sources can describe the same election and produce different rates because one snapshot includes inactive voters or was taken before same-day registration updates. The arithmetic may be correct while the comparison is still invalid.",
        ],
      },
    ],
    workedExample: {
      title: "Worked example: same ballots, different denominator snapshots",
      rows: [
        { label: "Numerator", value: "950 ballots counted" },
        { label: "Snapshot A", value: "1,000 registered voters → 95.0%" },
        { label: "Snapshot B", value: "1,100 registered voters → 86.36%" },
      ],
      takeaway: "The 8.64-point difference is denominator-driven in this illustration. It is not evidence that the ballots changed, and it is not a basis for ranking jurisdictions until source definitions match.",
    },
    appLinks: [
      { label: "Open readiness and source status", href: "/readiness" },
      { label: "Browse turnout-aware datasets", href: "/datasets" },
      { label: "Open the public sources API", href: "/api/sources?state=WI&year=2024" },
    ],
    sources: [
      ...methodologyGuides.filter(guide => guide.id === "turnout-registration").flatMap(guide => guide.links),
      { label: "Civic Result Maps turnout collection inventory", href: "/readiness", detail: "The public readiness view records whether a turnout source is loaded, partial, candidate, or missing." },
    ],
  },
  {
    slug: "source-status-and-missing-results",
    title: "Read source status and missing results",
    summary: "How to distinguish a loaded artifact, partial coverage, and an unavailable source—and why missing results are never zero votes.",
    reviewedOn: "2026-12-27",
    intro: "Source status describes what Civic Result Maps could collect, validate, and display from a named artifact. It is a provenance signal, not a certification claim and not a conclusion about an election office.",
    sections: [
      {
        heading: "Interpret the coverage boundary",
        paragraphs: [
          "Loaded means the project has imported rows from a documented source path. Partial means some relevant rows, fields, or geographies are present but coverage is incomplete. Missing or blocked means the preferred source family is not available or cannot yet be validated. Read the source URL, artifact date, grain, parser note, and caveat with the status label.",
          "If a source lists eight reporting units and the normalized result has six, the two absent units are unknown—not zero-vote units. Do not fill them with zeros, silently merge them, or call the resulting total complete. Keep the gap visible and seek the official artifact or a reviewed crosswalk.",
        ],
        bullets: [
          "Check source authority and URL before treating a row as official or certified.",
          "Check whether the result is county, precinct, ward, municipality, or another reporting grain.",
          "Use missingness to request records or clarify scope, not to make a claim about cause.",
        ],
      },
      {
        heading: "Separate source status from chart quality",
        paragraphs: [
          "A ready chart can still be based on a partial source package, and a blocked chart can simply lack a required join or denominator. Status helps decide what to verify next; it does not turn an advisory indicator into proof of fraud, tampering, or misconduct.",
        ],
      },
    ],
    workedExample: {
      title: "Worked example: six of eight units are loaded",
      rows: [
        { label: "Source-listed units", value: "8" },
        { label: "Validated rows shown", value: "6" },
        { label: "Coverage statement", value: "6 of 8 loaded; 2 unresolved; no zeros imputed" },
      ],
      takeaway: "The safe conclusion is an incomplete display with a documented gap. The next step is source reconciliation, not a candidate-level interpretation of the missing two units.",
    },
    appLinks: [
      { label: "Open the readiness dashboard", href: "/readiness" },
      { label: "Inspect public source records", href: "/api/sources?state=WI&year=2024" },
      { label: "Browse election coverage", href: "/elections" },
    ],
    sources: [
      { label: "Civic Result Maps public API documentation", href: "/developers", detail: "Documents source, confidence, release, and caveat fields exposed for public data." },
      { label: "EAC voting-system reports collection", href: "https://www.eac.gov/voting-equipment/voting-system-reports-collection", detail: "Official federal collection for voting-system reports; it is context, not a substitute for a state's certified result artifact." },
    ],
  },
] satisfies readonly MethodologyArticle[];

export function methodologyArticleBySlug(slug: string) {
  return methodologyArticles.find((article) => article.slug === slug);
}
