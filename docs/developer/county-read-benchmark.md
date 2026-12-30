# County read pilot: measured local HTTP round trips

Original pilot (#418) compared with `8c9bd1d56c06694ff3aed93d529c08b0ff6363b3` (#417).
No production traffic, credentials, database or billing changes. Not a cost forecast.

## Follow-up: regional profiles and homepage reuse

Base: `bb629c743d8ff24bb428b9440f927c8fd153f48f` (#418). Use the reproduction
steps below with that base and the candidate, not the older #417 comparison.
The normal 39 GETs yielded identical normalized text, links and API bodies
(`1fc8e55454d04b6fb2988e651c130b05894135cf7b0d8aacc31a6410e0668564`).
The WI map went from 13 to 5 warm DB POSTs and 1,013 to 5 returned rows;
both cold runs used 18 POSTs. The same-process 39-request total fell from
434 to 418 POSTs (6,329 to 4,313 returned rows); county hits were already
cached on that path. WI warm times were 265/186 → 107/116 ms on loopback.

Two additional **candidate-only controls** run against the local build:

```powershell
node --experimental-strip-types scripts/benchmark-county-reads.mjs --regional
node --experimental-strip-types scripts/benchmark-county-reads.mjs --default-home --sql
```

- `--regional` starts three fresh processes with identical fixture revisions:
  prime, empty regional cache, then the primed regional cache. Next's build
  directory is retained. The installed SDK talks to a fetch stub, not Vercel.
  Normalized page text and links must match in all three processes. Only
  loopback DB POSTs are counted below, not cache GETs or background SETs.
- `--default-home` adds a synthetic WA fixture (5,007 review rows, no election
  totals; row count only approximates local staging). It requests `/`, loads
  HI and AK to evict WA from the two-entry map cache, then compares `/`
  with a warm Next cache before and after a map hit. The eviction traffic is
  excluded. Cold: 31 DB POSTs. The three WA responses agree.

| Control | DB POSTs, miss → hit | Returned rows, miss → hit | Local ms, miss → hit |
| --- | ---: | ---: | ---: |
| /county/55063 | 25 → 5 | 1,019 → 2 | 716 → 109 |
| /county/15005 | 19 → 2 | 11 → 2 | 483 → 381 |
| /county/02020 | 19 → 2 | 11 → 2 | 93 → 50 |
| /county/09110 | 19 → 2 | 11 → 2 | 101 → 47 |
| / (synthetic WA) | 24 → 4 | 5,028 → 3 | 615 → 205 |

Regional sharing requires Vercel and a deployment ID. Only a verified county
profile (≤64 KiB) is eligible, keyed by deployment, revision, FIPS and range.
Refilling local memory never extends the original 15-minute deadline. A
regional outage, corrupt entry or absent deployment ID falls back to the
original read path. Live local-map publication gates stay outside the cache.

For 2024 maps only, each process can retain two verified review/equipment
snapshots (≤10,000 rows and ≤8 MiB each, 15 minutes). No statewide rows enter
the regional cache. Hits still validate completeness and the public revision.
Oversize states, other tabs, exports and historical views retain full paging.
Neither cache applies to seed, local DB clones, rehearsal or strict reads.
Measure actual regional hit rates, cache usage, memory, latency and Neon POSTs
per route after approval. The fixture does not model concurrency or billing.

## Original #418 results

Each cell is **baseline → candidate**. Calls count actual POSTs made by the
Neon HTTP driver to a loopback simulator running PostgreSQL (PGlite), not
production Neon telemetry. Rows are returned SQL rows including revision
rows, counts, and pagination lookahead, not scanned tuples. Wall time is in
ms from issuing the route GET through the full body, one cold and two warm
samples. A cold request uses a new public revision, not necessarily a new
process or a cold database. Warm calls and row counts were identical on both
repeats. Routes are exercised serially without browser asset requests.

| Request | Cold POSTs | Cold rows | Cold ms | Warm POSTs | Warm rows | Warm ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| /county/15005 | 32→25 | 22→15 | 446→448 | 26→2 | 18→2 | 104/89→40/43 |
| /api/counties/15005 | 30→25 | 23→18 | 113→116 | 25→2 | 19→2 | 54/51→14/10 |
| /api/counties/15005?history=all | 38→31 | 28→21 | 89→75 | 32→2 | 24→2 | 85/75→10/9 |
| /county/55063 | 38→31 | 1030→1023 | 583→532 | 32→5 | 1026→2 | 553/519→54/55 |
| /api/counties/55063 | 33→28 | 1030→1025 | 477→516 | 28→2 | 1026→2 | 445/430→11/11 |
| /api/counties/55063?history=all | 41→34 | 1036→1029 | 441→450 | 35→2 | 1032→2 | 435/425→8/7 |
| /county/02020 | 32→25 | 19→12 | 79→73 | 26→2 | 18→2 | 63/67→27/34 |
| /api/counties/02020 | 30→25 | 20→15 | 53→51 | 25→2 | 19→2 | 41/40→9/6 |
| /api/counties/02020?history=all | 38→31 | 25→18 | 62→56 | 32→2 | 24→2 | 51/53→10/9 |
| /county/09110 | 32→25 | 22→15 | 77→73 | 26→2 | 18→2 | 63/66→35/32 |
| /api/counties/09110 | 30→25 | 23→18 | 54→59 | 25→2 | 19→2 | 41/41→8/7 |
| /api/counties/09110?history=all | 38→31 | 28→21 | 58→57 | 32→2 | 24→2 | 47/47→11/9 |
| /?state=WI&year=2024&tab=map | 19→18 | 1026→1025 | 271→264 | 14→13 | 1014→1013 | 113/111→120/122 |

The 39-request workload went from 1,147 to 434 POSTs and 12,894 to 6,329
returned SQL rows. This intentionally repeats every URL; do not extrapolate
that ratio to production. Cold API and warm home timings sometimes increased.
PGlite serializes work, and loopback timing does not model Vercel/Neon latency.

## Reproduction

Use Node 22.16.0 and two clean local checkouts without env files, Vercel
linkage, credentials or database configuration. In the #417 checkout copy
only `scripts/benchmark-county-reads.mjs` and `tests/fixtures/county-reads.sql`
from this patch. Run in each checkout separately:

```powershell
npm.cmd ci --no-audit --no-fund
npm.cmd install --prefix .etl/bench --ignore-scripts --no-audit --no-fund --no-save @electric-sql/pglite@0.6.4
$env:DATABASE_URL = ""
$env:POSTGRES_URL = ""
$env:NEXT_TELEMETRY_DISABLED = "1"
npm.cmd run build
node --experimental-strip-types scripts/benchmark-county-reads.mjs
```

The regular app build needs no DB. The benchmark uses the built Next server,
real route handlers, schema-derived DDL and actual SELECTs. A fetch shim
routes only a dummy Neon hostname to the in-memory engine over loopback;
other outbound fetches fail. The local flags SDK can log missing OIDC
warnings; the home control uses the embedded layout. The optional engine
is outside project dependencies. Add `--home --sql` to inspect only map
calls, including SQL/parameter fingerprints. Do not run against a deployed app.

Both builds produced the same response-set SHA-256:
`1fc8e55454d04b6fb2988e651c130b05894135cf7b0d8aacc31a6410e0668564`.
The script compares every complete county API envelope except the generation
time and separately asserted randomized revision. For SSR it checks page text
and anchor destinations after normalizing the checked revision, not byte-for-byte
Next streams, scripts, or browser hydration. A bad status, missing DB calls,
SQL failure, changed warm response, or failed semantic assertion fails the run.

## Fixtures and correctness

The SQL contains small samples of the 2024 native staging files
`.etl/staging/{wi,hi,ak,ct}-2024-staging.json` (not required at runtime).
Authority and source URLs are in the fixture. These are test inputs, not a
new data import. La Crosse (55063) has 72,261 votes; Kalawao (15005) has
18 with an untagged source row and no separate turnout denominator. Anchorage
(02020) receives no allocation of Alaska's statewide votes. Capitol Planning
Region (09110) has 474,557 votes. La Crosse's 2012/2016/2020 sample comes
from `data/wi-historical-presidential-baseline.csv`, a secondary historical
baseline, not a certified source. The 2020 total is 67,884. Synthetic review,
turnout and equipment inputs exercise paging and missing denominators; this
does not represent complete statewide coverage or the production hit rate.

- The projection uses the existing builder after complete reads. It preserves
  tag fallback, grain and duplicate handling, vote-method aggregation and
  year-specific source links. No changes to the pagination contract or
  public no-store headers. Standard starts in 2016; all starts in 2012.
- Only a successful final revision check permits cache insertion. A hit still
  reads the revision twice. Cache keys include revision, FIPS and scope.
  In #418 there was no sharing across builds or workers. Expiry is 15 minutes; at most 128
  projections of at most 64 KiB serialized each per module instance.
  An unverified vote-method row count bypasses storage. Local clones, strict
  reads, seed fallback and rehearsals do not use the profile cache.
- The home control had eight revision reads; the two initial page checks
  for review/equipment were queued together. Only these shared a SELECT;
  the other query fingerprints were distinct. Each page still has a check
  before and after its SQL, and a check already in flight cannot be reused.
  This also helps cold county misses. The WI HTML route has three additional
  non-profile calls on warm reads, which were left intact.
- Regression coverage: `npm.cmd run typecheck`, `npm.cmd run test:api`,
  `node --experimental-strip-types --test tests/api/crm-pagination.test.mjs tests/api/workspace-review-payload.test.mjs`.
  The API suite includes concurrent changes, failed/duplicate/short pages and
  the 20,001-row identity case. With Playwright Chromium installed and
  `PLAYWRIGHT_USE_BUILD=1`, run the local seed controls separately:

```powershell
npx.cmd playwright test tests/e2e/public-api.spec.ts tests/e2e/workspace-modules.spec.ts --workers=1 -g "public API|geography routes|release API|API, rendered table|pinned county opens"
```

## Rollout after approval

Compare production-only Neon POSTs per request for each route over comparable
traffic windows, separately from aggregate event volume. Check 409/503 rates,
latency, memory and source/total parity after a public revision advances.
Cold starts, long-tail counties, changing revisions and oversize profiles
reduce reuse. Do not infer visitors or charges from historical query counts.
Keep budget controls and observability unchanged during measurement. Revert
the patch on incorrect responses or a material error increase; no migration
or shared cache purge is required.
