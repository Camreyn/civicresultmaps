import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildNationalCountyComparison,
  compactComparisonPage,
  compactComparisonRow,
  comparePinnedCounties,
  dataConfidenceForPath,
  makeNationalCountySnapshot,
  nationalCountyComparisonsToCsv,
} from "../../src/lib/national-county-comparison.ts";

import { comparisonCitations, readComparison } from "../../src/app/compare/comparison-response.ts";
import { comparisonSteps, turnoutStep, voteSteps } from "../../src/lib/result-verification.ts";
import { pinnedComparisons, pinsCsv } from "../../src/app/compare/pinned-comparison.ts";
import { maxSaved, readSaved } from "../../src/app/compare/saved-comparisons.ts";
import { countyPins } from "../../src/lib/county-pins.ts";
import { countyReadiness, coverageSelection, coverageUrl } from "../../src/lib/county-readiness.ts";
import { profileReturnLink } from "../../src/lib/county-navigation.ts";

test("saved comparisons keep ordered identifiers and view settings without copying results", () => {
  const query = new URLSearchParams({
    direction: "no_flip", from: "2012", order: "asc", page: "2", pageSize: "25", sort: "county",
    to: "2020", state: "AL", q: "A & B", fips: "01001", pins: "55025,01001",
  }).toString();
  const view = { query, name: "Private label", revision: "public:8" };
  assert.deepEqual(readSaved(null), []);
  assert.deepEqual(readSaved(JSON.stringify([view])), [view]);
  for (const invalid of [
    "{", "{}", JSON.stringify([{ ...view, results: [] }]), JSON.stringify([{ ...view, name: " " }]),
    JSON.stringify([{ ...view, revision: null }]), JSON.stringify([view, { ...view, name: "Other" }]),
    JSON.stringify([view, { ...view, name: "private LABEL", query: query.replace("AL", "GA") }]),
    JSON.stringify(Array.from({ length: maxSaved + 1 }, (_, i) => ({
      ...view, name: String(i), query: query.replace("page=2", "page=" + (i + 1)),
    }))),
  ]) assert.equal(readSaved(invalid), null);
  for (const badQuery of [
    "https://example.org", query + "&name=private", query + "&page=3", query + "&votes=12",
    query.replace("55025", "01001"), query.replace("page=2", "page=0"), query.replace("AL", "ZZ"),
    query.replace("2012", "2024"), query.replace("25&sort", "101&sort"),
  ]) assert.equal(readSaved(JSON.stringify([{ ...view, query: badQuery }])), null, badQuery);
});

const zeroCoverage = {
  canonicalTaggedRows: 0,
  comparableRows: 0,
  duplicateTags: 0,
  invalidCanonicalTags: 0,
  nonGeographicRows: 0,
  rawJurisdictions: 0,
  unresolvedRows: 0,
};

function snapshot(year, demVotes, repVotes, totalVotes = demVotes + repVotes, confidence = "exact") {
  return makeNationalCountySnapshot({
    confidence,
    demVotes,
    otherVotes: totalVotes - demVotes - repVotes,
    repVotes,
    sourceId: `official-${year}`,
    totalVotes,
    year,
  });
}

function dataset(year, records, coverage = {}) {
  const byState = {};
  for (const record of records) {
    const current = byState[record.state] ?? { ...zeroCoverage };
    current.rawJurisdictions += 1;
    current.canonicalTaggedRows += 1;
    current.comparableRows += record.snapshot.winner === "unavailable" ? 0 : 1;
    byState[record.state] = current;
  }
  return {
    coverage: {
      ...zeroCoverage,
      rawJurisdictions: records.length,
      canonicalTaggedRows: records.length,
      comparableRows: records.filter((record) => record.snapshot.winner !== "unavailable").length,
      ...coverage,
    },
    family: year === 2024 ? "results" : "historical",
    snapshots: records,
    source: "database",
    stateCoverage: byState,
    year,
  };
}

const references = [
  {
    aliases: ["Alpha"],
    caveat: "",
    displayName: "Alpha County",
    fips: "01001",
    jurisdictionTag: "county:01001",
    state: "AL",
  },
  {
    aliases: ["Beta"],
    caveat: "",
    displayName: "Beta County",
    fips: "01003",
    jurisdictionTag: "county:01003",
    state: "AL",
  },
  {
    aliases: ["Aleutians East"],
    caveat: "",
    displayName: "Aleutians East Borough",
    fips: "02013",
    jurisdictionTag: "county:02013",
    state: "AK",
  },
];

test("coverage filters preserve only supported year pairs, states and canonical comparison links", () => {
  assert.deepEqual(coverageSelection({ state: "wi" }), { state: "WI", from: 2012, to: 2024 });
  for (const query of [{ from: "2013" }, { from: "2024" }, { from: "2020", to: "2016" },
    { state: "XX" }, { state: ["WI", "AK"] }, { from: ["2012"] }]) {
    assert.equal(coverageSelection(query), null);
  }
  const selection = coverageSelection({ state: "AL", to: "2020" });
  assert.equal(coverageUrl(selection), "/readiness/counties?from=2012&to=2020&state=AL");
  assert.equal(coverageUrl(selection, true, "01001"), "/compare?from=2012&to=2020&state=AL&fips=01001");
});

test("readiness reconciles each gap with Compare without hiding unusable counties or independent turnout", () => {
  const refs = Array.from({ length: 10 }, (_, i) => {
    const fips = String(1001 + i * 2).padStart(5, "0");
    return { ...references[0], displayName: "County " + i, fips, jurisdictionTag: "county:" + fips };
  });
  const record = (i, data) => ({ ...refs[i], snapshot: data });
  const from = dataset(2012, [
    record(0, { ...snapshot(2012, 3, 2), sourceUrl: "https://example.org/2012" }),
    record(1, snapshot(2012, 2, 3)),
    record(2, snapshot(2012, 1, 1, 5)),
    record(3, { ...snapshot(2012, 0, 0), sourceUrl: "file:///private/path" }),
    record(4, makeNationalCountySnapshot({ year: 2012, demVotes: null, repVotes: 8, totalVotes: 8 })),
  ]);
  from.excludedTags = new Map([[refs[5].jurisdictionTag, "duplicate"], [refs[6].jurisdictionTag, "other_level"]]);
  from.turnoutByTag = new Map([[refs[7].jurisdictionTag, {
    ballotsCast: 3, registeredVoters: null, turnoutPct: null, denominatorNote: "",
  }]]);
  const to = dataset(2024, [...[0, 2, 3, 4, 5, 6, 7].map(i => record(i, snapshot(2024, 2, 2))),
    record(8, snapshot(2024, 0, 0))]);
  const registry = [...refs, references[2]];
  const report = countyReadiness(registry, [from, dataset(2016, []), dataset(2020, []), to],
    { from: 2012, to: 2024, state: "AL" });
  assert.deepEqual(report.coverage, buildNationalCountyComparison({ references: registry, from, to, state: "AL" }).coverage);
  assert.deepEqual(report.counties.map(c => c.gap), [null, "missing_to", "not_comparable", "not_comparable",
    "not_comparable", "missing_from", "missing_from", "missing_from", "missing_from", "missing_both"]);
  const cells = report.counties.map(c => c.cells[0]);
  assert.deepEqual(cells.map(c => c.result), ["Available", "Available", "Winner indeterminate", "No votes reported",
    "Cannot calculate", "Multiple matches", "Different geography", "No county match", "No county match", "No county match"]);
  assert.equal(cells[0].source, "https://example.org/2012");
  assert.equal(cells[3].source, null);
  assert.equal(cells[7].turnout, "Ballots · check rate");
  assert.deepEqual(report.states[0].years[0], { year: 2012, results: 2, turnout: 1 });
  assert.equal(report.states[0].matched, 1);
  assert.equal(report.states[0].potential, 1);
  const national = countyReadiness(registry, [from, to], { from: 2012, to: 2024 });
  assert.deepEqual(national.priorities.map(s => [s.state, s.potential]), [["AL", 1]]);
  assert.equal(national.coverage.canonicalRegistryRows, 11);
  assert.equal(national.coverage.missingBothRows, 2);
  assert.deepEqual(countyReadiness(registry, [{ ...from, source: "seed_fallback" }, to],
    { from: 2012, to: 2024 }).priorities, []);
});

test("Compare excludes a source-withheld split even when both candidate fields are populated", () => {
  const suppressed = makeNationalCountySnapshot({
    year: 2024, candidateDetailSuppressed: true, demVotes: 3, repVotes: 5, otherVotes: 0, totalVotes: 8,
  });
  assert.deepEqual([suppressed.demVotes, suppressed.repVotes, suppressed.otherVotes], [null, null, null]);
  assert.equal(suppressed.totalVotes, 8);
  const report = countyReadiness(references, [
    dataset(2012, [{ ...references[0], snapshot: snapshot(2012, 2, 3) }]),
    dataset(2024, [{ ...references[0], snapshot: suppressed }]),
  ], { state: "AL", from: 2012, to: 2024 });
  assert.equal(report.coverage.notComparableRows, 1);
  assert.equal(report.counties[0].cells[1].result, "Candidate detail withheld");
  assert.equal(report.states[0].matched, 0);
});

test("national county comparison calculates both flip directions and signed Democratic margin swing", () => {
  const from = dataset(2020, [
    { fips: "01001", jurisdictionTag: "county:01001", snapshot: snapshot(2020, 40, 60), state: "AL" },
    { fips: "01003", jurisdictionTag: "county:01003", snapshot: snapshot(2020, 60, 40), state: "AL" },
  ]);
  const to = dataset(2024, [
    { fips: "01001", jurisdictionTag: "county:01001", snapshot: snapshot(2024, 55, 45), state: "AL" },
    { fips: "01003", jurisdictionTag: "county:01003", snapshot: snapshot(2024, 45, 55), state: "AL" },
  ]);

  const result = buildNationalCountyComparison({ from, references, to });
  assert.equal(result.summary.matchedCount, 2);
  assert.equal(result.summary.redToBlue, 1);
  assert.equal(result.summary.blueToRed, 1);
  assert.equal(result.summary.noFlip, 0);
  assert.equal(result.rows[0].direction, "red_to_blue");
  assert.equal(result.rows[0].marginSwingPct, 30);
  assert.equal(result.rows[0].from.demCandidate, "Joe Biden");
  assert.equal(result.rows[0].to.demCandidate, "Kamala Harris");
  assert.equal(result.coverage.canonicalRegistryRows, 3);
  assert.equal(result.coverage.missingBothRows, 1);
  assert.match(result.coverage.caveats.join(" "), /Alaska/);
  assert.match(result.coverage.caveats.join(" "), /not allocated/);
});

test("direction, state, FIPS, name, and alias filtering stay canonical", () => {
  const from = dataset(2016, [
    { fips: "01001", jurisdictionTag: "county:01001", snapshot: snapshot(2016, 40, 60), state: "AL" },
    { fips: "01003", jurisdictionTag: "county:01003", snapshot: snapshot(2016, 60, 40), state: "AL" },
  ]);
  const to = dataset(2020, [
    { fips: "01001", jurisdictionTag: "county:01001", snapshot: snapshot(2020, 55, 45), state: "AL" },
    { fips: "01003", jurisdictionTag: "county:01003", snapshot: snapshot(2020, 45, 55), state: "AL" },
  ]);

  const byDirection = buildNationalCountyComparison({ direction: "blue_to_red", from, references, to });
  assert.deepEqual(byDirection.rows.map((row) => row.fips), ["01003"]);
  assert.equal(byDirection.summary.selectedCount, 1);
  assert.equal(byDirection.summary.matchedCount, 2);

  const byAlias = buildNationalCountyComparison({ from, query: "alpha", references, state: "al", to });
  assert.deepEqual(byAlias.rows.map((row) => row.fips), ["01001"]);
  assert.equal(byAlias.coverage.matchedCanonicalRows, 2);
  assert.equal(byAlias.coverage.scope, "AL");

  const byFips = buildNationalCountyComparison({ fips: "01003", from, references, to });
  assert.deepEqual(byFips.rows.map((row) => row.jurisdictionTag), ["county:01003"]);
});

test("Kalawao comparisons caveat only a genuinely missing year", () => {
  const kalawaoReference = [{
    aliases: ["Kalawao"],
    caveat: "",
    displayName: "Kalawao County",
    fips: "15005",
    jurisdictionTag: "county:15005",
    state: "HI",
  }];
  const completeFrom = dataset(2020, [
    { fips: "15005", jurisdictionTag: "county:15005", snapshot: snapshot(2020, 23, 1, 24), state: "HI" },
  ]);
  const completeTo = dataset(2024, [
    { fips: "15005", jurisdictionTag: "county:15005", snapshot: snapshot(2024, 15, 3, 18), state: "HI" },
  ]);

  const complete = buildNationalCountyComparison({ from: completeFrom, references: kalawaoReference, state: "HI", to: completeTo });
  assert.doesNotMatch(complete.coverage.caveats.join(" "), /Kalawao County/);

  const missing = buildNationalCountyComparison({ from: dataset(2020, []), references: kalawaoReference, state: "HI", to: completeTo });
  const caveats = missing.coverage.caveats.join(" ");
  assert.match(caveats, /official Hawaii precinct 13-09 assignment/i);
  assert.match(caveats, /missing comparison year is not inferred or allocated/i);
  assert.doesNotMatch(caveats, /not separately reported in the official Hawaii exports/i);
});

test("confidence classification distinguishes exact, derived, proxy, and partial paths", () => {
  const base = {
    demVotes: 50,
    otherVotes: 5,
    repVotes: 45,
    sourceLevel: "county",
    sourceStatus: "loaded",
    totalVotes: 100,
  };
  assert.equal(dataConfidenceForPath({ ...base, sourceParser: "officialCountyWorkbook" }), "exact");
  assert.equal(dataConfidenceForPath({ ...base, sourceParser: "officialPrecinctCountyAggregate" }), "derived");
  assert.equal(dataConfidenceForPath({ ...base, sourceParser: "wikipediaCountyPresidentialTable" }), "proxy");
  assert.equal(dataConfidenceForPath({ ...base, demVotes: null, sourceParser: "officialCountyWorkbook" }), "partial");
  assert.equal(dataConfidenceForPath({ ...base, otherVotes: 1 }), "partial");
  assert.equal(snapshot(2024, 0, 0, 0).winner, "unavailable");
});

test("CSV output preserves stable vote fields and quotes caveats", () => {
  const from = dataset(2020, [
    { fips: "01001", jurisdictionTag: "county:01001", snapshot: snapshot(2020, 40, 60), state: "AL" },
  ]);
  const toSnapshot = makeNationalCountySnapshot({
    caveat: "Certified, reviewed",
    confidence: "derived",
    demVotes: 55,
    otherVotes: 0,
    repVotes: 45,
    sourceId: "official-2024",
    totalVotes: 100,
    year: 2024,
  });
  const to = dataset(2024, [
    { fips: "01001", jurisdictionTag: "county:01001", snapshot: toSnapshot, state: "AL" },
  ]);
  const result = buildNationalCountyComparison({ from, references: references.slice(0, 1), to });
  const csv = nationalCountyComparisonsToCsv(result.rows);

  assert.match(csv, /^state,fips,jurisdiction_tag,county,direction,/);
  assert.match(csv, /AL,01001,county:01001,Alpha County,red_to_blue/);
  assert.match(csv, /"Certified, reviewed"/);
  assert.match(csv, /Joe Biden,40,Donald Trump,60/);
});

test("public flip API exposes the canonical, paginated JSON and CSV contract", () => {
  const route = readFileSync("src/app/api/flips/route.ts", "utf8");
  const service = readFileSync("src/lib/national-county-comparison-data.ts", "utf8");
  const domain = readFileSync("src/lib/national-county-comparison.ts", "utf8");
  const registry = JSON.parse(readFileSync("data/canonical-jurisdictions.json", "utf8"));

  assert.equal(registry.jurisdictions.filter((row) => /^county:\d{5}$/.test(row.jurisdictionTag)).length, 3144);
  assert.match(route, /direction.*red_to_blue.*blue_to_red.*no_flip/);
  assert.match(route, /format.*json.*csv/);
  assert.match(route, /limit.*max\(5000\)/);
  assert.match(route, /X-Total-Count/);
  assert.match(route, /view.*full.*compact/);
  assert.match(route, /Full JSON responses are limited to 1,000 rows/);
  assert.doesNotMatch(route, /format === "csv" \? 5000/);
  assert.match(route, /apiEnvelope\(responseRows/);
  assert.match(route, /coverage: result\.coverage/);
  assert.match(route, /pagination: result\.pagination/);
  assert.match(route, /summary: result\.summary/);
  assert.match(service, /canonicalTagFor/);
  assert.match(service, /Resolution is diagnostic only/);
  assert.match(service, /Comparisons require a persisted canonical tag/);
  assert.match(domain, /Official election-district results are not allocated/);
  assert.match(service, /queryNationalCountyComparisons/);
});

test("county pin links retain order and leading zeroes while dropping duplicates and invalid IDs", () => {
  const pins = countyPins("55025,01001,55025,garbage,123,41067,53033,55079");
  assert.deepEqual(pins, ["55025", "01001", "41067", "53033"]);
  const link = profileReturnLink("WI", "55025", { origin: "compare", from: "2020", pins: pins.join(",") });
  assert.equal(new URL(link.href, "https://example.org").searchParams.get("pins"), pins.join(","));
});

test("same-name county pins resolve by ID, outside the active state, with precise coverage gaps", () => {
  const a = references[0];
  const b = { ...a, fips: "41067", jurisdictionTag: "county:41067", state: "OR" };
  const before = dataset(2020, [{ ...a, snapshot: snapshot(2020, 60, 40) }, { ...b, snapshot: snapshot(2020, 45, 55) }]);
  const after = dataset(2024, [{ ...a, snapshot: snapshot(2024, 55, 45) }, { ...b, snapshot: snapshot(2024, 50, 50) }]);
  const ids = [b.fips, a.fips];
  const filtered = buildNationalCountyComparison({ references: [a, b], from: before, to: after, state: "AL" });
  const result = comparePinnedCounties(ids, [a, b], before, after);
  assert.deepEqual(result.rows.map(row => [row.state, row.marginSwingPct]), [["OR", 10], ["AL", -10]]);
  assert.deepEqual(result.rows[1], filtered.rows[0]);
  assert.equal(filtered.summary.selectedCount, 1);
  const empty = dataset(2024, []);
  const reason = (from, to) => comparePinnedCounties([a.fips], [a], from, to).gaps[0].reason;
  assert.equal(reason(empty, empty), "missing_both");
  assert.equal(reason(before, empty), "missing_to");
  assert.equal(reason(empty, after), "missing_from");
  assert.equal(reason(before, dataset(2024, [{ ...a, snapshot: snapshot(2024, 0, 0) }])), "not_comparable");
  assert.equal(comparePinnedCounties(["99999"], [a], before, after).gaps[0].reason, "unknown");
});

test("pin validation rejects incomplete, stale, conflicting or unrequested results", () => {
  const { params, payload } = comparisonFixture();
  params.set("pins", "01001,01003");
  const gap = { fips: "01003", county: "Beta County", state: "AL", reason: "missing_from" };
  const row = payload.data[0];
  const read = (rows, gaps) => readComparison({ ...payload, meta: { ...payload.meta, pins: { rows, gaps } } }, params);
  assert.throws(() => readComparison(payload, params));
  assert.throws(() => read([row], []));
  assert.throws(() => read([row, row], [gap]));
  assert.throws(() => read([{ ...row, from: row.to }], [gap]));
  assert.throws(() => read([row], [{ ...gap, fips: "99999" }]));
  assert.throws(() => read([row], [{ ...gap, reason: "other" }]));
  assert.throws(() => read([], [gap, { ...gap, fips: row.fips }]));
  assert.equal(read([row], [gap]).pins.gaps[0].reason, "missing_from");
});

test("pin CSV preserves pin order, measured zero, exclusions, vote shares, sources and turnout limits", () => {
  const { payload, params } = comparisonFixture();
  const data = readComparison(payload, params);
  const row = data.rows[0];
  row.from.sourceIndex = 0;
  data.sources.push({ authority: "Fixture", sourceUrl: "https://example.org/official" });
  const rates = { denominatorNote: "Registered voters", level: "county", warningRequired: false };
  row.from.turnout = { ...rates, ballotsCast: 0, registeredVoters: 125, turnoutPct: 0 };
  Object.assign(row.to.turnout, rates);
  data.pins = { rows: [row], gaps: [{ fips: "01003", state: "AL", county: "Beta County", reason: "missing_from" }] };
  const select = () => pinnedComparisons(["01003", row.fips], data, new Map(), 2020, 2024);
  const pins = select();
  assert.equal(pins[1].rateChange, 80);
  const [headers, missing, found] = pinsCsv(pins, 2020, 2024, "public:3").trim().split("\r\n")
    .map(line => line.slice(1, -1).split('","'));
  const field = (line, key) => line[headers.indexOf(key)];
  assert.equal(field(missing, "fips"), "01003");
  assert.equal(field(missing, "unavailable_reason"), "No county match in 2020");
  assert.equal(field(missing, "from_dem_votes"), "");
  assert.equal(field(found, "from_dem_votes"), "0");
  assert.equal(field(found, "from_ballots_cast"), "0");
  assert.equal(field(found, "to_dem_share_pct"), "60");
  assert.equal(field(found, "data_revision"), "public:3");
  assert.equal(field(found, "from_source_url"), "https://example.org/official");
  for (const patch of [{ level: "parish" }, { denominatorNote: "Active voters" }, { registeredVoters: 0 },
    { warningRequired: true }, { turnoutPct: null }]) {
    row.to.turnout = { ...rates, registeredVoters: 150, turnoutPct: 80, ballotsCast: 120, ...patch };
    assert.equal(select()[1].rateChange, null);
  }
});

function comparisonFixture() {
  const from = snapshot(2020, 0, 100);
  const to = snapshot(2024, 60, 40);
  to.turnout = { ballotsCast: 120, registeredVoters: 150, turnoutPct: 80, denominatorNote: "Registered voters" };
  const result = buildNationalCountyComparison({
    from: dataset(2020, [{ ...references[0], snapshot: from }]),
    to: dataset(2024, [{ ...references[0], snapshot: to }]),
    references: references.slice(0, 1),
  });
  const filters = { from: 2020, to: 2024, direction: "all", view: "compact" };
  const pagination = { offset: 0, total: 1, returned: 1, hasMore: false };
  const meta = { filters, pagination, summary: result.summary, coverage: result.coverage };
  return { rows: result.rows, params: new URLSearchParams(filters), payload: { data: result.rows.map(compactComparisonRow), meta } };
}

test("compact API, Compare and CSV preserve signed swing, measured zero and missing turnout", () => {
  const { rows, params, payload } = comparisonFixture();
  const [row] = readComparison(payload, params).rows;
  const [header, values] = nationalCountyComparisonsToCsv(rows).split("\r\n").map(line => line.split(","));
  const csv = Object.fromEntries(header.map((field, i) => [field, values[i]]));
  assert.equal(csv.fips, row.fips);
  assert.equal(csv.direction, row.direction);
  assert.equal(csv.margin_swing_pct, String(row.marginSwingPct));
  assert.equal(csv.total_vote_change, "0");
  assert.equal(row.totalVoteChangePct, 0);
  assert.equal(csv.from_dem_votes, "0");
  assert.equal(csv.from_ballots_cast, "");
  assert.equal(row.from.turnout, null);
  assert.equal(csv.to_ballots_cast, String(row.to.turnout.ballotsCast));
  assert.equal(csv.to_registered_voters, String(row.to.turnout.registeredVoters));
  assert.equal(csv.to_turnout_pct, String(row.to.turnout.turnoutPct));
  assert.equal(csv.to_denominator_note, row.to.turnout.denominatorNote);
  rows[0].to.turnout.denominatorNote = 'Source, "revised"';
  assert.ok(nationalCountyComparisonsToCsv(rows).endsWith('"Source, ""revised"""'));
});

test("Compare rejects malformed, mismatched or incomplete responses instead of inventing zero counts", () => {
  const { params } = comparisonFixture();
  for (const modify of [
    payload => { delete payload.meta.summary; },
    payload => { payload.meta.summary.matchedCount = 0; },
    payload => { payload.meta.summary.redToBlue = 0; payload.meta.summary.blueToRed = 1; },
    payload => { payload.meta.coverage.canonicalRegistryRows = 0; },
    payload => { payload.meta.coverage.missingBothRows = null; },
    payload => { payload.meta.coverage.missingBothRows = 1; },
    payload => { payload.meta.filters.from = 2016; },
    payload => { payload.meta.pagination.hasMore = true; },
    payload => { payload.meta.pagination.total = 2; },
    payload => { payload.meta.sources = [{ authority: {}, sourceUrl: null }]; },
    payload => { payload.meta.dataRevision = {}; },
    payload => { payload.data[0].from.sourceIndex = 0; },
    payload => { payload.data[0].to.turnout.sourceIndex = 0; },
    payload => { payload.data[0].to.sourceLocation = { row: 2 }; },
    payload => { payload.data[0].from.sourceId = {}; },
    payload => { payload.data[0].from.year = 2016; },
    payload => { payload.data[0].to.totalVotes = null; },
    payload => { payload.data[0].to.totalVotes++; },
    payload => { payload.data[0].to.turnout.denominatorNote = {}; },
    payload => { payload.data[0].fips = ""; },
  ]) {
    const { payload } = comparisonFixture();
    modify(payload);
    assert.throws(() => readComparison(payload, params), /incomplete or inconsistent/);
  }
});

test("verification reproduces Compare's four-place rounding before swing, not percent change", () => {
  const ref = references[0];
  const result = buildNationalCountyComparison({
    references: [ref],
    from: dataset(2020, [{ ...ref, snapshot: snapshot(2020, 1, 20) }]),
    to: dataset(2024, [{ ...ref, snapshot: snapshot(2024, 1, 138) }]),
  });
  const [row] = result.rows;
  const [a, b] = comparisonCitations(row, []);
  const start = voteSteps(a, true), end = voteSteps(b, true);
  assert.equal(start.margin, row.from.demMarginPct);
  assert.equal(end.margin, row.to.demMarginPct);
  assert.equal(row.marginSwingPct, -8.085);
  const [swing, votes, turnout] = comparisonSteps(a, b, start.margin, end.margin);
  assert.equal(swing.formula, "−98.5612 − (−90.4762) = −8.0850 pp");
  assert.equal(swing.label, "Swing · 8.09 pp toward R");
  assert.equal(votes.formula, "(139 − 21) ÷ 21 × 100 ≈ +561.9%");
  assert.match(turnout.formula, /not comparable/);
  assert.deepEqual(comparisonSteps(a, { ...b, identifier: "FIPS 99999" }, start.margin, end.margin), []);
});

test("turnout uses its own document, denominator and recorded rates without scattering URLs across compact rows", () => {
  const { rows, payload, params } = comparisonFixture();
  const pair = rows[0];
  const turnout = { ...pair.to.turnout, level: "county", warningRequired: false, sourceUrl: "https://example.org/turnout" };
  pair.from.turnout = { ...turnout, ballotsCast: 0, turnoutPct: 0 };
  pair.to.turnout = turnout;
  pair.from.sourceLocation = "Sheet A · Row 17";
  pair.from.sourceUrl = "https://example.org/result";
  const { data, sources } = compactComparisonPage(rows);
  assert.equal(data[0].from.turnout.sourceIndex, data[0].to.turnout.sourceIndex);
  assert.equal(data[0].from.turnout.sourceUrl, undefined);
  const verified = readComparison({ data, meta: { ...payload.meta, sources } }, params);
  const [a, b] = comparisonCitations(verified.rows[0], verified.sources);
  assert.equal(a.sourceLocation, "Sheet A · Row 17");
  assert.equal(b.sourceLocation, undefined);
  assert.equal(a.turnoutUrl, turnout.sourceUrl);
  assert.equal(a.source.sourceUrl, pair.from.sourceUrl);
  assert.equal(b.source.sourceUrl, null);
  assert.equal(turnoutStep(b.turnout).formula, "120 ÷ 150 × 100 ≈ 80.00%");
  assert.equal(comparisonSteps(a, b, -100, 20).at(-1).formula, "80% − 0% ≈ +80.00 pp");
  for (const change of [{ warningRequired: true }, { denominatorNote: "Active voters" }, { level: "town" }, { registeredVoters: 0 }]) {
    const other = { ...b, turnout: { ...turnout, ...change } };
    assert.match(comparisonSteps(a, other, -100, 20).at(-1).formula, /not comparable/);
  }
  assert.match(turnoutStep({ ...turnout, registeredVoters: 0 }).formula, /Cannot calculate/);
});

test("compact comparisons deduplicate documents without conflating reused IDs across years", () => {
  const { rows, params, payload } = comparisonFixture();
  for (const snapshot of [rows[0].from, rows[0].to]) {
    snapshot.sourceId = "canvass";
    snapshot.sourceUrl = "https://example.org/" + snapshot.year;
    snapshot.sourceAuthority = "Example";
  }
  const { data, sources } = compactComparisonPage([...rows, ...rows]);
  assert.equal(sources.length, 2);
  assert.equal(data[0].from.sourceIndex, data[1].from.sourceIndex);
  const comparison = readComparison({ data: [data[0]], meta: { ...payload.meta, sources, dataRevision: "public:5" } }, params);
  assert.equal(comparison.dataRevision, "public:5");
  for (const snapshot of [comparison.rows[0].from, comparison.rows[0].to]) {
    assert.equal(comparison.sources[snapshot.sourceIndex].sourceUrl, "https://example.org/" + snapshot.year);
  }
});
