# 2026 general election release history

`/elections/2026` and `GET /api/v1/elections/2026/releases` read only
`data/2026-general-releases.json`. This is a public, append-only list of reviewed
release metadata and optional, separately approved counts for the November 3
general election. It is not a live feed, a results import, or approval to publish.
It does not discover local captures. An empty
list means CivicResultMaps has no public entries here, not zero votes or a
statement about what the authority has published.

- The default (`?view=current`) returns the latest release for each state,
  contest ID and reporting grain. Never add local rows to state totals.
- `?view=history` returns every release, newest publication first.
- `?releaseId=<id>` returns the original entry as a one-element array, or 404.
  Do not combine selectors. The response generation time is not a source date.
- These statuses are independent of archive availability, source discovery,
  ingestion success, certification of other contests and presidential datasets.

## Previously published Florida county snapshots

`/elections/2026-midterms/florida` is a separate, static seven-county
publication recovered from the December 10, 2026 production build. It does
not add releases to the catalog or publish the offline statewide review.
The public download `public/data/midterms/fl-midterms-2026-retained-seven-dec3.json`
must match both the original digest in `src/lib/florida-midterm-release.ts`
and the approved source/contest bindings. Keep the file byte-identical.
The page retains its report editions, source links, noncounting choices and
unknown totals. Shading covers only those county reports, not a statewide
canvass or precinct allocation. Missing counties are not zero votes.

Run `npm run test:analytics` for the snapshot and map fixtures. After building
and starting the site locally, run
`node --experimental-strip-types scripts/verify-florida-route.mjs http://127.0.0.1:3000`.
The production workflow checks the canonical URL and download automatically.

## Reviewing a new entry

Only after public release has been explicitly approved, append a new entry in
the catalog through review. Do not copy a private manifest, local file paths,
unreviewed metadata or normalized staging rows. The catalog contains source
digests, not the source bytes. Retain original source files separately
under the applicable source-retention workflow. A hash alone does not prove
certification or that the parser generated any particular result.

1. Use a unique lowercase release ID. Preserve state, stable contest ID, contest
   title, reporting grain and coverage limitations. Use `supersedes: null` for
   the first release and the current ID for all later releases in that scope.
   Record a strictly later `publishedAt`. Never edit an earlier entry.
2. For each source, retain its source ID, authority, public HTTPS permalink
   without credentials, query or fragment, SHA-256 of the exact source bytes,
   parser identifier/version, retrieval timestamp, and the source's own update
   timestamp if recorded (otherwise null). Never manufacture a retrieval time
   from a file timestamp or reuse an earlier hash after the source changes.
3. Require an explicit source-backed preliminary, unofficial or certified
   status, with status evidence URL and check time. Certified releases require
   a certification record URL for this scope; other entries must use null.
   Give a correction its own ID, evidence and nonempty `correctionNote`. This
   yields `resultStatus: "corrected"` alongside the independently documented
   `certificationStatus`. Use null for routine updates without corrections.
4. Use UTC ISO timestamps with milliseconds. Confirm publication eligibility
   independently: a successful validation never grants it. See
   [the schema](../../src/lib/midterm-releases.ts) and
   [synthetic examples](../../tests/api/midterm-releases.test.mjs).
5. Run `npm run release:verify:2026` against the local HEAD and
   `npm run test:api`. CI compares the checked-out history with the first
   parent of the PR merge commit. This verifies metadata structure and prior
   entries, not the live source, retained bytes, scope or certification itself.

## Single-contest vote comparison pilot

The public catalog is unchanged by the pilot. The [synthetic fixture](../../tests/fixtures/midterm-results.ts)
uses fictional units, votes and evidence, and is never loaded by the site.
Use `node --experimental-strip-types tests/api/midterm-releases.test.mjs` for
reconciliation and `npx playwright test tests/e2e/seo.spec.ts --grep 2026`
for the public page and a browser-local rendering of the example.

- Leave `results` absent for metadata-only entries. The page and API never
  substitute presidential results, zeroes, or an earlier report with counts.
  Read `?releaseId=<id>` for the original rows and status. To compare, fetch
  the exact `supersedes` release. The delta is this report minus its predecessor.
- Before adding any votes, separately review the official export, retain both
  original revisions and parser evidence, reconcile the reporting roster and
  all totals, and obtain explicit publication approval for the counts. Neither
  a metadata review nor passing tests grant that permission. Append a **new**
  release; never attach counts to a historical entry. Record approval with
  `results.publicationApproved: true` in addition to release eligibility.
  Include a public `approvalEvidenceUrl` for that decision and its UTC
  `approvedAt`, no earlier than retrieval and the status check and no later
  than publication. Do not expose private correspondence. Reviewers must
  check the actual evidence; schema checks do not verify public records.
- The optional [snapshot](../../src/lib/midterm-results.ts) repeats the enclosing
  release ID and references one exact source ID and SHA-256. Only one state,
  contest ID and reporting level may have counts across the entire catalog.
  Supply source-reported `totalVotes`, `expectedUnits`, and `choices` (stable
  ID, label, votes). Each unit needs its own ID, label, total, and one explicit
  count per choice. Include every residual category reported by the source.
  Never infer missing counts or combine reporting levels.
- Partial reports show included versus expected units. Changes require the same
  expected count, unit IDs and labels, and choice IDs and labels on both sides.
  Reordering is harmless; incompatible releases remain readable individually.
  Certification is always the status and evidence of that release alone.

## Virginia Senate: offline comparison before release review

This diagnostic is for the [Virginia Department of Elections](https://www.elections.virginia.gov/results/)
[November general election export](https://enr.elections.virginia.gov/cdn/results/virginia/export-2026-November-General.json).
It covers only contest `cc142` (Member, United States Senate), a single-selection
contest, at the source's **locality** level. Keep the 133 three-character
IDs as supplied. Do not infer county tags or merge cities with counties.

Use the private reviewed VA midterm workflow to retain two source revisions
and normalize each by SHA-256. Preserve the audited workspace, including the
parser and both pairs of retrieval and normalization manifests. These are not
shipped in a public checkout. From the product checkout run:

```text
npm.cmd run review:va:2026:senate -- --workspace="<audited workspace>" <earlier-retrieve-id> <earlier-normalize-id> <later-retrieve-id> <later-normalize-id>
```

Each ID is the full `midterm-…` run ID. The reader uses only the corresponding
`.etl/mcp-runs` and `.etl/midterms/2026/va/va-2026-november-enr` files and
the parser in that workspace. It does not fetch, update the catalog or write
to a database. Keep the JSON report private. To exercise the reader without
real data, use `node --experimental-strip-types tests/api/va-2026-senate.test.mjs`.

- The diagnostic checks both raw and normalized file digests and the parser
  digest against the local audit records. It traces all three choices, including
  explicit write-ins, to the JSON option in the matching unit. The five voting
  methods must add to each option count. Each statewide choice is checked
  against the sum of the localities, both overall and by method.
  The contest total sums reported choices;
  it is **not** a separate published ballot count.
- The two retained files need not be adjacent releases. Compare only like
  rosters, and examine locality changes even if the net change is zero.
  Never turn a changed file digest alone into a vote change or correction.
- A whole-file `needs_review` is retained, never overridden. The only allowed
  exclusion for this diagnostic is the unrelated Arlington County Board
  ranked-choice contest `cc381` (locality `013`), with no failed arithmetic
  checks. Other unresolved items block the diagnostic.
- Exit 2 means the JSON comparison was produced but at least one whole
  export still needs review. Exit 1 indicates a failed check or input error.
  Exit 0 means reconciliation succeeded with no export hold. None of these
  outcomes authorizes publication.
- Status in the acquisition registry is dated, not live. Independently verify
  the board record for the specific contest, source retention and publication
  approval before any separate release review. The legacy presidential
  indicator model is not applicable; do not pass these artifacts to native
  staging, promotion, advisory or presidential workflows.

## Arlington County Board: supplemental ranked-choice review

Use the most recent audited Virginia export with the **same** publication as
the [Arlington results page](https://enr.elections.virginia.gov/results/public/arlington-county/elections/2026-November-General).
This checks the single seat in [Arlington’s November 3 election](https://vote.arlingtonva.gov/Elections).
The export marks `cc381` as ranked choice but has a null rounds field. Option
totals alone do not establish the round or identify an elected candidate.

From a product checkout with Playwright Chromium installed, use the two run
IDs for **one** revision, in retrieval, normalization order:

```text
npm.cmd run review:va:2026:arlington -- --workspace="<audited workspace>" --capture <retrieve-id> <normalize-id>
npm.cmd run review:va:2026:arlington -- --workspace="<audited workspace>" --replay=<evidenceSha256> <retrieve-id> <normalize-id>
```

- Capture reads Virginia ENR's state and county metadata, rendered Round 1
  table and the state Election Winners CSV. It checks the live media export's
  SHA-256 against the retained bytes, requires stable publication metadata
  before and after, and saves the supporting texts and displayed table in
  `.etl/midterms/2026/va/va-2026-november-enr/reviews/arlington/<evidenceSha256>.json`.
  Keep the printed report and digest privately. Replay is offline and checks
  the exact evidence, source, parser and normalization artifacts again.
- The Arlington rows remain distinct from ordinary contests. The review
  requires all four labeled choices, including write-ins, and checks each
  option against its five voting methods and the displayed votes. The
  reported winner must match a named choice by source ID and label.
  The combined check matches every aggregate/locality option once by source
  pointer, ID and count; it does not add statewide and locality votes.
- Under [1VAC20-100-10](https://law.lis.virginia.gov/admincode/title1/agency20/chapter100/section10/)
  and [1VAC20-100-50 A](https://law.lis.virginia.gov/admincode/title1/agency20/chapter100/section50/),
  a single seat can be settled at the first-choice tally. Countywide ballots
  bound ballots cast for the office from above, so require the reported
  winner to reach at least `floor(county ballots / 2) + 1`. This is a
  sufficient check, not the actual office threshold. Never substitute the
  choice sum for ballots or infer transfers, inactive ballots or undervotes.
- Exit 0 means **only this supplemental check** reconciled. The original
  whole-file audit and Senate command keep their original status. Failure,
  additional rounds, new source shapes or a lower tally require separate
  review. No automatic certification, public release or 2024 import.
  CI uses synthetic fixtures; it does not contact Virginia.

## Florida: U.S. House and legislative registration checks

Use the November 3 edition described below. These offline commands check
different questions and neither creates a public release:

```text
npm.cmd run review:fl:2026:house -- --sources="<local directory>" --previous="<December 1 export>" --details
npm.cmd run review:fl:2026:registration -- --sources="<local directory>"
```

### U.S. House

- Read the 99 county/district pairs in `reg5.xlsx`, not a historical map
  or the list of counties that happened to report votes. Match the November
  export to [Federal Offices](https://floridaelectionwatch.gov/FederalOffices/)
  and the corresponding 27 Election Watch county tables (`14xxx0.html`,
  with a three-digit district). Require 98 voted parts across 27 districts,
  82 choices and 282 reported counts, including printed zeros. Bound the
  sum across split districts by county turnout; never apportion it.
- For FL-10 the [official general candidate list](https://dos.elections.myflorida.com/candidates/CanList.asp?OfficeCode=USR&elecid=20261103-GEN)
  (`candidates.html`) records Maxwell Alejandro Frost elected unopposed.
  For contested seats match every general candidate and party, including
  named write-ins, and verify the listed winners against the vote totals.
  Keep Orange's FL-10 part on the roster, without a vote total. Neither
  the absence of a contest nor a zero can establish this status.
- The export omits the suffixes on Salomon Hernandez Sr. (FL-14) and
  Oliver G. Gilbert III (FL-24). Match only those specific names and
  parties. Retain the FL-27 machine recount completion note, not a
  presumed change from an earlier result.

### Registration investigation

- Independently re-sum party columns and county totals in reports 1, 5, 6
  and 7 from the [state book-closing archive](https://dos.fl.gov/elections/data-statistics/voter-registration-statistics/bookclosing/).
  Use `primaryN.xlsx` for July 20 and `regN.xlsx` for October 5. Within each
  date the congressional workbook matches the county workbook. State
  House and Senate show the same differences by county and party; do not
  add their differences together. Miami-Dade recurs; the other counties
  are different in the two reports.
- Separately, the [Miami-Dade October report](https://www.miamidade.gov/elections/stats/2026/2026-10-voter-registration-statistics-districts.pdf)
  (`miami-october.pdf`) is dated November 2. Compare the total and four
  party columns on p. 1 to Congress pp. 43–47, state House pp. 154–169
  and state Senate pp. 226–231. Exclude old districts. This is not an
  October 5 snapshot and the report does not identify a cause.
- The [county's overseas voting guidance](https://www.miamidade.gov/global/faq.page?Mduid_faq=faq159743623608487)
  describes a federal ballot option. None of the aggregate reports
  attributes the observed differences to that group. Seek a dated aggregate
  breakdown from the Division of Elections before assigning a reason.
  Do not infer missing votes, individual eligibility, or a revised denominator.

## Florida: 2026 turnout, registration and statewide results

Run the offline comparison for November 3 from the repository root:

```text
npm.cmd run review:fl:2026:statewide -- --sources=".etl/midterms/2026/fl" --previous="<December 1 copy of 20261103_ElecResultsFL.txt>"
```

Add `--details` for the private county report, including export line numbers
and counts in labeled choice order. The command reads local files only
and writes JSON to stdout. Retain the source editions and reports outside
Git. [Source pins](../../scripts/lib/fl-2026-sources.mjs) list the required
filenames, Division of Elections URLs, retrieval times and SHA-256 hashes.
A changed download needs a new review, even if the visible totals agree.

- **Registration:** use the October 5 [book-closing reports](https://dos.fl.gov/elections/data-statistics/voter-registration-statistics/bookclosing/)
  in numbered order as `reg1.xlsx` through `reg8.xlsx`. Check county party
  and race totals against the party-by-race breakdown, then check precinct,
  congressional and circuit rollups. Report state Senate and House rollups
  separately: both are below the county register in Broward, Miami-Dade
  and Pasco. Preserve the differences (district minus county); do not add
  them together, allocate them, or infer a cause.
- **Turnout:** compare all 67 active-registration denominators and voter
  counts in [County Reporting Status](https://floridaelectionwatch.gov/CountyReportingStatus)
  (`reporting.html`) to their printed totals. Check each displayed rate.
  Use total turnout, not Election Day only, precincts reporting or contest votes.
- **Votes:** compare the full [state download](https://floridaelectionwatch.gov/Downloads/EN/)
  (`votes.txt`) byte-for-byte with the retained December 1 export. Match
  28 choices across nine statewide contests to the nine Election Watch
  `<contest-id>.html` county tables and four summary pages (`federal.html`,
  `state.html`, `judicial.html`, `amendments.html`). Keep each governor ticket,
  named write-in, retention question and amendment distinct. No inference
  about undervotes or overvotes follows from turnout minus contest votes.
- This checks agreement among the state's publications, not independent
  certification or county submissions. District and local results, precinct
  mapping, native staging, public release and production remain out of scope.
  Run `node --experimental-strip-types --test tests/api/fl-2026-statewide.test.mjs` for synthetic checks.

## Alabama Commissioner of Agriculture and Industries: county workbook to signed canvass

Use the retained November 3, 2026 general election workbook, manifest and
signed PDF, with a separate Agriculture transcription:

```text
npm.cmd run review:al:2026:agriculture -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>" --transcription=".etl/midterms/2026/al/agriculture-canvass-v1.json"
```

- Require both `00102300` and `COMMISSIONER OF AGRICULTURE AND INDUSTRIES`
  in the [unofficial workbook](https://www.sos.alabama.gov/newsroom/secretary-state-wes-allen-announces-unofficial-general-election-results-are-available)
  on AllResults. Compare Ron Sparks, Corey Hill and write-ins with the
  **right** table on [physical pages 13–14](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=13)
  (printed 9–10). The State Canvassing Board signed on November 23 (page 211).
- Two independent readings agreed on the 67 county rows and the three
  page 13 totals. Compare 200 entries. Only Conecuh has an unprinted
  write-in. Its workbook zero is explicit, but the signed value and change
  remain null. Bullock, Lowndes, Perry and Sumter have printed Agriculture
  write-ins even though the adjacent State Auditor cells are blank.
- Use the printed controls for statewide changes in votes, not ballots.
  Keep the transcription and report private. Review any new edition separately.
  Run `node --experimental-strip-types tests/api/al-2026-agriculture.test.mjs`
  for the synthetic regression tests.

## Alabama State Auditor: county workbook to signed canvass

Use the retained November 3, 2026 general election workbook, manifest and
signed PDF, plus the private Auditor transcription:

```text
npm.cmd run review:al:2026:state-auditor -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>" --transcription=".etl/midterms/2026/al/state-auditor-canvass-v1.json"
```

- Select both `00101700` and `STATE AUDITOR` in the
  [unofficial export](https://www.sos.alabama.gov/newsroom/secretary-state-wes-allen-announces-unofficial-general-election-results-are-available)
  on AllResults. Compare Violet Edwards, Andrew Sorrell and write-ins to the
  **left** table on [physical pages 13–14](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=13)
  (printed 9–10). The right table is a separate Agriculture contest.
  The State Canvassing Board signed on November 23 (page 211).
- Check all 67 county rows and each column against the independently read
  page 13 totals. Use the printed totals for statewide change in votes,
  not ballots. A different source edition needs a new review.
- Bullock, Conecuh, Lowndes, Perry and Sumter have workbook zeroes but
  unprinted signed write-ins. Keep the signed values and changes null.
  Compare 196 entries, including both candidates in all five counties.
  Keep the transcription and report private. Run
  `node --experimental-strip-types tests/api/al-2026-state-auditor.test.mjs`
  for the synthetic regression tests.

## Alabama State Treasurer: county workbook to signed canvass

Use the same November 3, 2026 general election workbook, manifest and
signed PDF as Secretary of State, but supply a separate Treasurer transcription:

```text
npm.cmd run review:al:2026:state-treasurer -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>" --transcription=".etl/midterms/2026/al/state-treasurer-canvass-v1.json"
```

- Require both `00101600` and `STATE TREASURER` on AllResults. Read
  Rosilyn Houston, Young Boozer and write-ins from the **right** side of
  [physical pages 11–12](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=11)
  (printed 7–8). The board signed on page 211. Two independent readings
  agreed on all 67 county rows and the page 11 totals.
- The workbook reports zero write-ins for Bullock, Conecuh, Coosa and
  Lowndes. The canvass leaves these cells unprinted. Keep each signed
  value and change null. Compare the other 197 entries, including both
  candidates in those counties and the printed Perry write-in.
- Check each column against its printed statewide total. Use the totals
  for statewide change, not the sum of comparable changes. These are
  votes, not ballots. Keep the JSON report private. A new edition needs
  separate review. Run
  `node --experimental-strip-types tests/api/al-2026-state-treasurer.test.mjs`
  for the offline regression tests.

## Alabama Secretary of State: county workbook to signed canvass

For the November 3, 2026 general election use the workbook, manifest and
PDF from the Alabama Senate review below. The four-office transcription
does not include Secretary of State. Supply the separately reviewed JSON:

```text
npm.cmd run review:al:2026:secretary-of-state -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>" --transcription=".etl/midterms/2026/al/secretary-of-state-canvass-v1.json"
```

- Match both `00101500` and `SECRETARY OF STATE` on AllResults. In the
  [signed canvass](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=11),
  read Wayne Rogers, Caroleene Dobson and write-ins on the left of
  physical pages 11–12 (printed 7–8), not State Treasurer on the right.
  Certification is on page 211. Two independent readings agreed.
- Keep the PDF hash, source and contest identity, choice labels, page 11
  totals and each county's name, page and ordered counts in the private
  transcription. Check all 67 counties against each printed column total.
  A different source or transcription needs fresh review. The report
  records separate hashes for the source reader and comparison code.
- Compare 200 of 201 entries. The workbook has an explicit zero for
  Perry's write-in, but page 12 leaves it blank. Preserve that count and
  change as null. Compare both Perry candidates. Use printed totals for
  the statewide change, not a sum of comparable changes.
- This is a private comparison of votes, not ballots. It neither establishes
  publication times nor authorizes release. Run
  `node --experimental-strip-types tests/api/al-2026-secretary-of-state.test.mjs`
  for synthetic regressions.

## Alabama U.S. House: all seven districts

Use the same November 3, 2026 general election workbook, manifest and
scanned canvass as the Alabama Senate review below. The four-office
statewide transcription does not cover Congress.

```text
npm.cmd run review:al:2026:house -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>" --roster="<review packet>/census-cd120.json" --transcription=".etl/midterms/2026/al/house-canvass-v1.json"
```

- Compare exact contest codes, titles, candidate names, numbers, parties
  and county codes. Use Alabama (state 01) in the same retained
  [Census 120th Congress roster](https://www.census.gov/programs-surveys/decennial-census/about/rdo/congressional-districts.html)
  as North Carolina. Check both editions against the identical set of
  county GEOIDs per district: 73 parts, 67 counties. Do not allocate
  votes or collapse repeated counties across districts.
- The private JSON transcribes the
  [signed House tables](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=21)
  (physical pages 21–34, printed pages 17–30; signatures on page 211).
  Two independent readings agreed on all printed counts and blanks.
  Retain the PDF digest, district, total page, ordered choice labels,
  printed totals and each reporting county's name, page and counts.
  Check every choice column against its printed total. A revised input
  requires fresh review and new hashes.
- Ignore empty out-of-district rows. Of 219 workbook entries, compare 215:
  preserve unprinted write-ins as null for Coosa and Talladega in AL-06
  and Conecuh and Perry in AL-07. Use the printed district totals, not
  the sum of comparable changes, for district and combined vote deltas.
- Reports are private and source dates are not audited retrieval times.
  No public catalog, database, advisory or geometry changes. Run
  `node --experimental-strip-types tests/api/al-2026-house.test.mjs`
  for synthetic regressions.

## Alabama Attorney General: county workbook to signed canvass

For the November 3, 2026 general election, use the retained Alabama files
described in the U.S. Senate section below:

```text
npm.cmd run review:al:2026:attorney-general -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>"
```

- Select both `00101200` and `ATTORNEY GENERAL` in the unofficial workbook.
  The [signed canvass](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=7)
  lists Jeff McLaughlin, Katherine Robertson and write-ins to the right
  of U.S. Senate on physical pages 7–8. Certification is on page 211.
- Check all 67 counties. The workbook shows zero write-ins in Sumter,
  but the signed table leaves that cell unprinted on page 8. Preserve
  the signed value and change as null. The legacy staging zero is only
  a placeholder. Compare the other 200 entries, including both Sumter
  candidates and Bullock's printed Attorney General write-in.
- Use the independently checked statewide choice totals on page 7 for
  statewide change, not the sum of county changes. These are votes,
  not ballots. The private report does not create a complete county
  snapshot, establish publication times or authorize a release.
  Run `node --experimental-strip-types tests/api/al-2026-attorney-general.test.mjs`
  for synthetic regressions.

## Alabama Lieutenant Governor: county workbook to signed canvass

Run this private November 3, 2026 general election comparison with the
retained Alabama files described in the U.S. Senate section below:

```text
npm.cmd run review:al:2026:lieutenant-governor -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>"
```

- Match both `00100890` and `LIEUTENANT GOVERNOR` in the unofficial
  workbook. The [signed canvass](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=5)
  places this contest to the right of Governor on physical pages 5–6.
  Verify Phillip Ensler, John Wahl and write-ins against their own
  transcription digest and printed statewide totals on page 5. The signed
  certification is on physical page 211.
- Require three explicit counts for each of 67 counties in both editions.
  No blank exception applies. Preserve county changes even when statewide
  choice totals agree. These are votes, not ballots.
- The command only prints a private comparison. It neither establishes
  publication times nor adds a public release. Run
  `node --experimental-strip-types tests/api/al-2026-lieutenant-governor.test.mjs`
  for the synthetic regression tests.

## Alabama Governor: county workbook to signed canvass

For the November 3, 2026 general election, run the private review with
the same retained Alabama batch and signed packet described below:

```text
npm.cmd run review:al:2026:governor -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>"
```

- Select contest `00100880` and title `GOVERNOR` together. The workbook is
  unofficial. The [signed Governor table](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf#page=5)
  is on physical pages 5–6, beside Lieutenant Governor; certification is on
  physical page 211. Check the three Governor columns against the independent
  transcription digest and the printed statewide Total row on page 5.
- Both editions must reconcile all 67 counties and all 201 choice counts
  (Doug Jones, Tommy Tuberville, write-in). The Senate exception below
  does not apply. Keep offsetting changes even when county totals agree.
- The JSON report is private and compares votes, not ballots. Neither the
  local file date nor the certification date establishes a publication time.
  Passing this review does not publish data or authorize promotion.
  Run `node --experimental-strip-types tests/api/al-2026-governor.test.mjs`
  for synthetic, offline regressions.

## Alabama U.S. Senate: county workbook to signed canvass

This offline review covers only the November 3, 2026 general election,
contest `00100900` (United States Senator), across all 67 counties.

```text
npm.cmd run review:al:2026:senate -- --workspace="<staging checkout>" --batch="<retained November 5 batch 2 directory>"
```

- The earlier inputs are `manifest.json` and `al-sos-election-export.xlsx`
  in that batch. The [Secretary of State](https://www.sos.alabama.gov/newsroom/secretary-state-wes-allen-announces-unofficial-general-election-results-are-available)
  identifies the [export](https://www2.alabamavotes.gov/electionNight/statewideResultsByContest.aspx?ecode=1001305)
  as unofficial. November 5 is a local file observation, not an audited
  retrieval or publication time. The reader uses literal `AllResults` vote
  cells. Preserve leading zeros; county codes are not FIPS. Match exact
  names to `data/al-counties.geojson` after checking code/name pairs.
- Keep the [signed packet](https://www.sos.alabama.gov/sites/default/files/election-2026/2026StateCertificationofGeneralElectionResults-Canvassing.pdf)
  as `canvass.pdf` with `visual-expanded.tsv` and `normalized-four-v1.json`
  in `<workspace>/.etl/al-2026-signed/`. Physical pages 7–8 contain the
  Senate table beside the Attorney General race. The signature is on
  physical page 211, dated November 23. See the [state election index](https://www.sos.alabama.gov/alabama-votes/voter/election-information/2026).
  This scan requires a reviewed transcription. The command checks the
  original and derivative hashes, the independent Senate grid digest,
  county identities, choice columns, staged rows and statewide controls.
  A different edition requires another visual review.
- The signed Bullock write-in cell is unprinted. The earlier workbook has
  an explicit zero. The legacy staging zero is an arithmetic placeholder
  only. Preserve the signed value and delta as null in `unprinted`; compare
  the other 200 cells, including both Bullock candidates. Statewide change
  compares statewide choice totals, not a sum of county changes or ballots.
- Keep the JSON report private. The two observations need not be consecutive
  or corrections. Exit 0 means the scoped review passed with the documented
  blank. It does not create a complete county snapshot or approve publication.
  No presidential indicators, database or promotion steps apply.
  Run `node --experimental-strip-types tests/api/al-2026-senate.test.mjs`
  for synthetic, offline regression tests.

## North Carolina Senate: county submissions to state canvass

Run the offline review from a product checkout after installing the locked
dependencies. Keep the output private; it includes vote changes and source
locations. This command does not fetch files, write to a database, or append
to the public release catalog.

```text
npm.cmd run review:nc:2026:senate -- --workspace="<staging checkout>" --dashboard="<retained NC dashboard folder>"
```

The reader is specific to November 3, 2026, U.S. Senate (office `1383`),
and all 100 counties. It verifies the SHA-256 of each input before parsing.
Do not refresh the dashboard in place or substitute the current download.

- **November 21, unofficial statewide.** Supply the directory containing
  `retrieval.json`, [county.txt](https://er.ncsbe.gov/enr/20261103/data/county.txt)
  and the 100 `results_<cid>.txt` files identified by that manifest.
  The state header, not the individual county labels, gives the statewide
  status. This edition's statewide counts sum the county submissions.
  Dashboard IDs are not GEOIDs. Join by the exact uppercased county name
  against Census county properties in `data/nc-counties.geojson` and
  check the source URL on every staged row. No precinct data are required.
- **November 24, state-certified.** Under `<workspace>/.etl/nc-2026-certified/`
  retain [County.pdf](https://s3.amazonaws.com/dl.ncsbe.gov/State_Board_Meeting_Docs/2026-11-24/Canvass/State_Composite_Abstract_Report-County-redacted_NCH62_DA21_w.pdf),
  [Contest.pdf](https://s3.amazonaws.com/dl.ncsbe.gov/State_Board_Meeting_Docs/2026-11-24/Canvass/State_Composite_Abstract_Report-Contest-redacted_NCH62_DA21_w.pdf)
  and [certification-press.html](https://www.ncsbe.gov/news/press-releases/2026/11/24/state-board-unanimously-certifies-midterm-elections).
  The State Board's vote covered the Senate race. The two recount
  exceptions were N.C. House District 62 and District Attorney District 21.
  The PDFs are two views of the same canvass, not two revisions.
- **Private comparison inputs.** The retained staging outputs are
  `.etl/nc-2026-edition/normalized-v1.json` and
  `.etl/nc-2026-certified/normalized-certified-v1.json`. The
  [reader](../../scripts/lib/nc-2026-senate-sources.mjs) independently
  reads the original results. Check all four choices per county, each total
  against its four voting methods and the canvassed county sums against
  the statewide abstract by candidate and method. Choice sums are not
  ballots cast. Changes identify a zero-based submission row and a
  one-based page in the county abstract. These observations need not be
  consecutive; a difference alone is not a correction.

A failed check stops the command. Exit 0 verifies this comparison only.
The canvass files lack audited retrieval timestamps. Do not use their dates
or local file times as substitutes. Publication still requires separate
evidence and approval. No presidential staging, indicators or production
promotion apply. Run `node --experimental-strip-types tests/api/nc-2026-senate.test.mjs`
for synthetic, offline regressions.

## North Carolina U.S. House: all 14 districts

Use the same retained November 21 dashboard folder and November 24
canvass files as the Senate review. The old staging summaries include
statewide contests only. This reader starts from the **original** county
submissions and the two State Board abstracts. It checks the same pinned
certification action; the state House recount is not a U.S. House race.

```text
npm.cmd run review:nc:2026:house -- --workspace="<staging checkout>" --dashboard="<retained NC dashboard folder>" --roster="<review packet>/census-cd120.json"
```

The independent roster is the retained November 25 review packet's
reduction of the [Census 120th Congress block equivalencies](https://www2.census.gov/programs-surveys/decennial/rdo/mapping-files/2027/120-congressional-district-befs/cd120.zip).
The reader pins that file's SHA-256. In `NationalCD120.txt`, select
`STATEFP=37` and group distinct five-digit county GEOIDs by two-digit
`CDFP`. Check against the [2026 plan](https://www.ncsbe.gov/results-data/voting-maps-redistricting).
This is a roster check only. Do not allocate votes from blocks or use a
county centroid to infer a district.

- Expect 115 parts across all 100 counties. Compare each district's exact
  county set in both editions, not just the count. Keep the two District 02
  write-in choices separate and require explicit zeroes. Check 327 county
  choice rows and all 40 district choices, including voting methods.
- Earlier totals sum submitted parts. Later totals must match the independent
  by-contest view of the same canvass. The comparison includes only changes
  within the same district, county and choice. Source row indexes are
  zero-based; abstract pages are one-based. Editions need not be consecutive.
- Keep the JSON report private. Passing does not authorize publication,
  advisory calculations, or production writes. No audited retrieval times
  are available for the canvass. Run the synthetic tests offline with
  `node --experimental-strip-types tests/api/nc-2026-house.test.mjs`.
