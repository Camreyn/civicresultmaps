# 2026 general election release history

`/elections/2026` and `GET /api/v1/elections/2026/releases` read only
`data/2026-general-releases.json`. This is a public, append-only list of reviewed
release metadata for the November 3 general election, not a live feed, a results
import, or approval to publish. It does not discover local captures. An empty
list means CivicResultMaps has no public entries here, not zero votes or a
statement about what the authority has published.

- The default (`?view=current`) returns the latest release for each state,
  contest ID and reporting grain. Never add local rows to state totals.
- `?view=history` returns every release, newest publication first.
- `?releaseId=<id>` returns the original entry as a one-element array, or 404.
  Do not combine selectors. The response generation time is not a source date.
- These statuses are independent of archive availability, source discovery,
  ingestion success, certification of other contests and presidential datasets.

## Reviewing a new entry

Only after public release has been explicitly approved, append a new entry in
the catalog through review. Do not copy a private manifest, local file paths,
unreviewed metadata or normalized staging rows. The catalog contains metadata
and digests, not the source bytes. Retain original source files separately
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
