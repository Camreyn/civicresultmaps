# State workspace usage analytics

The public `/` workspace emits the Vercel Web Analytics custom event `state_loaded`
after its server data has resolved and the browser mounts the workspace tracker.
This measures a rendered workspace, not completion of every map tile or optional
client-side data request. Failed server renders, prefetch requests, unrecognized
states, and private draft-layout previews do not emit this event.

## Event properties

| Property | Values | Meaning |
| --- | --- | --- |
| `state` | Two-letter code for the 50 states or DC | State being viewed, **not** the visitor's location |
| `year` | 2012, 2016, 2020, 2024 | Resolved election year displayed by the workspace |
| `selection` | `default`, `explicit` | No state URL parameter versus a supplied state URL parameter |

The default landing state is Washington (`WA`). Compare all state loads and the
`selection=explicit` subset separately. Explicit includes bookmarks, shared links,
and navigation; it does not establish that someone clicked a state selector.
No visitor ID, layout cookie, county, search text, or arbitrary query value is added
to the custom properties. The public privacy page discloses this event.

## Reading the results

After deployment and new traffic, open the `civicresultmaps` project in Vercel,
then **Analytics → Events → state_loaded**. Inspect the `state` property breakdown
for the most-loaded states. Select the desired reporting period and production
environment; use `selection` and `year` filters for narrower comparisons.
Use event totals for load counts, not visitor counts.

Vercel documents custom events and their property drilldowns in
[Tracking custom events](https://vercel.com/docs/analytics/custom-events) and
[Filtering Analytics](https://vercel.com/docs/analytics/filtering). Custom events
require a supported Vercel plan; this project already uses the analytics SDK.

There is no historical backfill from ordinary pageviews: state query parameters
were not previously recorded as this custom event. Counts begin when this change
is deployed. Repeated page loads count again, including full-page tab/year
navigation; ordinary client rerenders and React Strict Mode effect replays do not.
Within a mounted workspace, a changed state/year/selection records a new load.
These are usage events, not unique people, political preferences, or verified human
visits. Blockers, disabled JavaScript, and failed delivery can undercount them.

## Implementation and checks

- `src/app/page.tsx` supplies resolved state/year values and excludes private draft previews.
- `src/app/workspace-state-analytics.tsx` emits after hydration and deduplicates
  repeated effects using only a component-local ref (no new browser storage).
  If the root analytics component has not initialized yet, the SDK's idempotent
  `inject` initializes the queue using its Next.js configuration, with automatic
  pageviews disabled. The existing root `<Analytics>` still owns pageview tracking.
- `src/lib/workspace-analytics.ts` allowlists the three custom properties.

Run `npm run test:analytics`, `npm run typecheck`, and the focused browser suite
`npm run test:e2e -- tests/e2e/workspace-analytics.spec.ts` before release. Browser
tests intercept the analytics script and inspect its queue; they do not send test
events to Vercel. Production ingestion must be checked after an authorized deployment.

## Intentional actions

In Analytics → Events, group `explorer_action` by its only custom property,
`action`. The allowed verbs are `county_map_open`, `county_select`, `state_change`,
`layer_change`, `precinct_select`, `comparison_pin`, `comparison_year_change`,
`source_open`, `download`, `county_share`, `neighbor_compare` and `embed_copy`.
These count attempts, not unique users, successful
file transfers or completed visits. The SDK still records the normal page context.
No selection name, geographic ID, target URL, file name or search term is added.
Native controls remain usable if analytics is blocked. Do not count hovers,
initial URL selections, automatic layer fallback or browser history restoration.
Counts are not backfilled; zero before rollout says nothing about usage. The last
three verbs are reserved for their corresponding share, neighbor-comparison and
embed-copy controls, so an absent row is not evidence that nobody used the control.

## Reproducible audience report

Run with Python 3.11+, a local Vercel project link and a signed-in Vercel CLI
available via `npx --no-install vercel`. Confirm the linked project first with
`npx vercel project inspect --non-interactive`. Use `npm.cmd run report:traffic`
for the last 30 complete UTC dates. Optional arguments:

```powershell
npm.cmd run report:traffic -- --end YYYY-MM-DD --link .vercel/project.json --search-console .etl/Chart.csv
```

This only reads production aggregates. Visitor-days are not distinct people.
The report preserves the raw baseline and separately groups dates with at least
500 views, at least three times the 30-day median, and at least 90% of views
without a referrer. This is a conservative review heuristic, not a bot verdict.
It can include real traffic, miss automation, and flag popular private shares.
Check the flagged dates against hourly patterns and aggregate CDN metrics;
never subtract request counts from visitors or block providers based on this.

In addition to the unchanged daily totals, the report includes
`weeklyBreakdowns.latestSevenDays` and `weeklyBreakdowns.previousSevenDays`.
Each is a complete seven-day UTC period with sanitized aggregate rows for
`route`, `deviceType`, and `referrerHostname`, plus `explorerActions` grouped by
the `eventData/action` field and filtered to `eventName eq 'explorer_action'`.
Visit rows contain Vercel's aggregate `visitors` and `pageviews` values; action
rows contain event `count` and, when supplied, aggregate `visitors`. The report
uses only the production aggregate endpoint and the `route`, `deviceType`, and
`referrerHostname` visit dimensions individually; it does not request visitor
IDs, event IDs, URL query strings, or per-visitor records. Route query strings
and fragments are removed, and referrers are reduced to a hostname before they
are printed.

Every weekly breakdown has `status: "ok"`, `"missing"`, or `"error"`. A missing
aggregate is reported with an empty `rows` array and is not silently converted
to zero traffic. Errors use a generic message so a copied report cannot expose
CLI arguments, project identifiers, URLs, or stderr. In a successful action
breakdown, every allowlisted verb is present; `observed: false` and `count: 0`
mean that the verb was not returned for that period, not that there was no
usage. This is especially important before a verb's rollout, because Vercel
does not backfill custom events. No report JSON or Google export is written to
the repository.

For the optional Google report, export Performance → Search results for the
CivicResultMaps property, Web search, United States, including the final 14
dates. Use the English daily Chart.csv with Clicks, Impressions and Position.
Keep it outside Git. The report compares the two weeks, calculates CTR from
totals, and approximates position by weighting daily averages by impressions.
Missing dates are reported, not zero-filled. Google reporting dates and UTC
referrals are not an exact join. No export means `searchConsole: null`, not
zero impressions. Compare impressions, position and CTR by county page and
query in Search Console before attributing referral changes to ranking.
