import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const src = new URL("src/", root);
const fixtureCache = "data:text/javascript," + encodeURIComponent(`
  export const entries = new Map();
  export const waitUntil = () => {};
  export let offline = false;
  export function setOffline(value) { offline = value; }
  export const getCache = () => ({
    async get(key) {
      if (offline) throw new Error("unavailable");
      return structuredClone(entries.get(key)?.value);
    },
    async set(key, value, options) {
      if (offline) throw new Error("unavailable");
      entries.set(key, structuredClone({ value, options }));
    },
  });
`);
const fixtureDriver = "data:text/javascript," + encodeURIComponent(`
  let sql, reusable;
  export function useSql(value, reuse = true) { sql = value; reusable = reuse; }
  export const hasReadableDatabase = () => Boolean(sql);
  export const canReusePublicReads = () => Boolean(sql) && reusable;
  export const getReadSql = () => sql;
  export function rethrowReadErrorIfStrict() {}
`);

// Run the actual Next route handlers without a dev server. Resolve the same
// source aliases, extensionless imports, and JSON imports as the app bundler.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@vercel/functions") return nextResolve(fixtureCache, context);
    // Each simulated worker gets fresh process-local storage, but shares the regional fixture.
    if (specifier === "./county-profile-cache" && context.parentURL?.includes("county-profile.ts?worker=")) {
      return nextResolve(new URL("lib/county-profile-cache.ts" + new URL(context.parentURL).search, src).href, context);
    }
    if (specifier === "@/db/read-sql") return nextResolve(fixtureDriver, context);
    if (specifier === "next/cache") {
      // No Next server cache exists in this process; run the underlying read.
      return nextResolve("data:text/javascript,export const unstable_cache = (read) => read;", context);
    }
    if (specifier === "next/server") {
      return nextResolve(`${specifier}.js`, context);
    }
    const path = specifier.startsWith("@/") ? new URL(specifier.slice(2), src)
      : specifier.startsWith(".") && context.parentURL?.startsWith(src.href)
        ? new URL(specifier, context.parentURL) : null;
    if (path) {
      const ts = new URL(`${path.href}.ts`);
      return nextResolve(existsSync(fileURLToPath(ts)) ? ts.href : path.href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith(root.href) && url.endsWith(".json") && !context.importAttributes?.type) {
      return nextLoad(url, { ...context, importAttributes: { type: "json" } });
    }
    return nextLoad(url, context);
  },
});

// Positive cases use the built-in fixtures, never a configured database.
for (const key of Object.keys(process.env)) {
  if (/^(?:CRM_DATABASE_|DATABASE_URL|POSTGRES|CRM_URL)/i.test(key)) delete process.env[key];
}
test.after(() => hooks.deregister());

const { NextRequest } = await import("next/server");
const routes = Object.fromEntries(await Promise.all(
  ["admin-sources", "completeness", "coverage", "flips", "results", "sources", "turnout-sources"].map(async (name) => [
    name, (await import(`../../src/app/api/${name}/route.ts`)).GET,
  ]),
));

function request(route, query = "") {
  return routes[route](new NextRequest(`http://localhost/api/${route}${query}`));
}

const invalid = [
  ["admin-sources", "?year=not-a-year", ["year"]],
  ["admin-sources", "?state=ZZ&status=unknown", ["state", "status"]],
  ["completeness", "?year=not-a-year", ["year"]],
  ["completeness", "?year=2024.5", ["year"]],
  ["results", "", ["state"]],
  ["results", "?state=WI&year=not-a-year&level=planet", ["year", "level"]],
  ["results", "?state=WI&office=%20", ["office"]],
  ["sources", "", ["state"]],
  ["sources", "?state=Wisconsin&year=not-a-year", ["state", "year"]],
  ["turnout-sources", "?year=not-a-year", ["year"]],
  ["turnout-sources", "?state=&status=unknown", ["state", "status"]],
];

for (const [route, query, fields] of invalid) {
  test(`${route} rejects ${fields.join(", ")} with a safe, non-cacheable 400`, async () => {
    const response = await request(route, query);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    for (const header of ["cache-control", "cdn-cache-control", "vercel-cdn-cache-control"]) {
      assert.equal(response.headers.get(header), "no-store");
    }
    const body = await response.json();
    assert.equal(body.data, null);
    assert.equal(body.error.code, "invalid_query");
    assert.deepEqual(body.error.issues.map(({ field }) => field), fields);
    assert.doesNotMatch(JSON.stringify(body.error), /not-a-year|planet|unknown|Wisconsin|ZodError/);
  });
}

test("valid source-status requests retain omitted defaults and apply supplied filters", async () => {
  for (const route of ["admin-sources", "turnout-sources"]) {
    const defaults = await request(route);
    assert.equal(defaults.status, 200);
    const { state, status, year } = (await defaults.json()).meta;
    assert.deepEqual({ state, status, year }, { state: null, status: null, year: 2024 });

    const filtered = await request(route, "?state=wi&status=loaded&year=2020");
    assert.equal(filtered.status, 200);
    const { meta } = await filtered.json();
    assert.deepEqual([meta.state, meta.status, meta.year], ["WI", "loaded", 2020]);
  }
});

test("valid completeness, results, and sources retain the 2024 default", async () => {
  for (const [route, query] of [["completeness", "?"], ["results", "?state=wi&"], ["sources", "?state=wi&"]]) {
    const defaults = await request(route, query);
    const explicit = await request(route, `${query}year=2024`);
    assert.equal(defaults.status, 200);
    assert.equal(explicit.status, 200);
    const { data, meta } = await defaults.json();
    assert.ok(data.length > 0, `${route} should return seeded data`);
    assert.deepEqual(data, (await explicit.json()).data);
    if (route === "completeness") assert.equal(meta.year, 2024);
    if (route === "results") {
      assert.ok(data.every((row) => row.year === 2024 && row.state === "WI" && row.level === "county"));
      assert.ok(Object.hasOwn(meta, "dataRevision"));
    }
  }
});

test("results accepts and applies the normalized optional office filter", async () => {
  const president = await request("results", "?state=WI&office=%20PRESIDENT%20");
  assert.equal(president.status, 200);
  const rows = (await president.json()).data;
  assert.ok(rows.length > 0 && rows.every((row) => row.office === "president"));
  for (const row of rows) {
    assert.equal(row.marginPct, Number((row.marginVotes / row.totalVotes * 100).toFixed(2)));
  }

  const otherOffice = await request("results", "?state=WI&office=governor");
  assert.equal(otherOffice.status, 200);
  assert.deepEqual((await otherOffice.json()).data, []);
});

test("coverage explicitly labels built-in samples, and database failures never substitute them", async () => {
  const sample = await (await request("coverage", "?state=WA")).json();
  assert.equal(sample.meta.source, "seed-fallback");
  assert.equal(sample.data.validation.status, "sample");
  assert.equal(sample.data.validation.passed, false);
  const { useSql } = await import(fixtureDriver);
  useSql(async strings => {
    if (strings.join("").includes("public_data_revisions")) return [{ revision: "7" }];
    throw new Error("simulated query failure");
  });
  try {
    for (const route of ["results", "coverage", "flips"]) {
      const response = await request(route, "?state=WA");
      assert.equal(response.status, 503);
      const body = await response.json();
      assert.equal(body.data, null);
      assert.equal(body.meta.source, "unavailable");
      assert.doesNotMatch(JSON.stringify(body), /simulated query failure/);
    }
  } finally {
    useSql(undefined);
  }
});

test("2026 release API accepts only one selector and preserves version-specific provenance", async () => {
  const { fixtureReports } = await import("../fixtures/midterm-results.ts");
  const { GET } = await import("../../src/app/api/v1/elections/2026/releases/route.ts");
  const { buildOpenApiDocument } = await import("../../src/lib/openapi.ts");
  const { midtermReleasePath, readMidtermReleases, midtermEvent } = await import("../../src/lib/midterm-releases.ts");
  assert.ok(buildOpenApiDocument().paths[midtermReleasePath].get);
  const request = (query = "") => GET(new Request("https://example.org" + midtermReleasePath + query));
  for (const invalid of ["?view=all", "?view=current&view=history", "?releaseId=", "?view=history&releaseId=id", "?year=2024"]) {
    assert.equal(request(invalid).status, 400);
  }
  assert.equal(request("?releaseId=no-such-fixture").status, 404);
  const { publicMidtermReleases } = await import("../../src/lib/public-midterm-releases.ts");
  const original = publicMidtermReleases.slice();
  const time = "2026-11-06T00:00:00.000Z";
  const release = {
    id: "test-1", state: "WI", contestId: "example", contestTitle: "Fixture", reportingGrain: "county",
    certificationStatus: "unofficial", statusCheckedAt: time, statusSourceUrl: "https://example.org/status",
    certificationEvidenceUrl: null, correctionNote: null, coverageNote: "Example", publishedAt: time,
    supersedes: null, publicationEligible: true, sourceRevisions: [{
      sourceId: "fixture", authority: "Fixture", sourceUrl: "https://example.org/results",
      parser: "fixture", sourceSha256: "a".repeat(64), retrievedAt: time, sourceUpdatedAt: null,
    }],
  };
  const revisions = readMidtermReleases({ eventId: midtermEvent.id, releases: [release,
    { ...release, id: "test-2", supersedes: "test-1", publishedAt: "2026-11-07T00:00:00.000Z", correctionNote: "Corrected fixture" },
  ] });
  try {
    publicMidtermReleases.splice(0, original.length, revisions[1], revisions[0]);
    assert.deepEqual((await request().json()).data, [revisions[1]]);
    assert.deepEqual((await request("?view=history").json()).data, revisions.toReversed());
    const pinned = await request("?releaseId=test-1").json();
    assert.equal(pinned.meta.releaseId, "test-1");
    assert.deepEqual(pinned.data, [revisions[0]]);
    assert.equal(pinned.data[0].results, undefined);

    const [first, correction] = fixtureReports();
    publicMidtermReleases.splice(0, publicMidtermReleases.length, correction, first);
    assert.deepEqual((await request().json()).data, [correction]);
    const historical = await request("?releaseId=" + first.id).json();
    assert.deepEqual(historical.data, [first]);
    assert.equal(historical.data[0].results.totalVotes, 100);
    assert.equal(historical.meta.releaseId, first.id);
    assert.deepEqual((await request("?view=history").json()).data, [correction, first]);
  } finally {
    publicMidtermReleases.splice(0, publicMidtermReleases.length, ...original);
  }
});

test("2012 Compare requires stored county tags and one county turnout row, even for zero ballots", async () => {
  const { useSql } = await import(fixtureDriver);
  const county = { state: "WI", jurisdictionTag: "county:55025", jurisdictionCode: "55025", jurisdictionName: "Dane",
    sourceId: "fixture", sourceStatus: "loaded", level: "county", sourceLevel: "county", sourceAuthority: "Test" };
  const turnout = { ...county, ballotsCast: 0, denominatorNote: "Registered voters", registeredVoters: 50, turnoutPct: 0 };
  let turnouts = [{ ...turnout, level: "town" }, turnout];
  let tag = county.jurisdictionTag;
  useSql(async strings => {
    const sql = strings.join("");
    if (sql.includes("public_data_revisions")) return [{ revision: "73" }];
    if (sql.includes("from turnout_rows")) return turnouts;
    if (sql.includes("from historical_result_rows")) return [
      { ...county, jurisdictionTag: tag, demVotes: 60, repVotes: 40, otherVotes: 0, totalVotes: 100 },
    ];
    return [
      { ...county, candidateName: "Harris", party: "DEM", votes: 40 },
      { ...county, candidateName: "Trump", party: "REP", votes: 60 },
    ];
  });
  try {
    const read = async () => (await request("flips", "?from=2012&to=2024&view=compact&state=WI")).json();
    const { data, meta } = await read();
    assert.equal(data.length, 1);
    assert.match(meta.coverage.caveats.join(" "), /2012 coverage is limited/);
    assert.equal(data[0].from.demCandidate, "Barack Obama");
    assert.equal(data[0].from.repCandidate, "Mitt Romney");
    assert.equal(data[0].from.turnout.ballotsCast, 0);
    for (turnouts of [[{ ...turnout, level: "town" }], [turnout, turnout]]) {
      assert.equal((await read()).data[0].from.turnout, null);
    }
    tag = null;
    const missing = await read();
    assert.deepEqual(missing.data, []);
    assert.equal(missing.meta.coverage.missingFromRows, 1);
  } finally {
    useSql(undefined);
  }
});

test("compact comparison source indices and revision agree with the API contract", async () => {
  const { buildOpenApiDocument } = await import("../../src/lib/openapi.ts");
  const { schemas } = buildOpenApiDocument().components;
  assert.equal(schemas.ElectionSnapshot.properties.sourceIndex.minimum, 0);
  assert.equal(schemas.ComparisonEnvelope.properties.meta.allOf[1].properties.sources.type, "array");
  assert.equal(schemas.CountyProfile.properties.dataRevision.type, "string");

  const { useSql } = await import(fixtureDriver);
  const county = { state: "WI", jurisdictionTag: "county:55025", jurisdictionCode: "55025", jurisdictionName: "Dane",
    sourceId: "canvass", sourceStatus: "loaded", level: "county", sourceLevel: "county", sourceAuthority: "Test" };
  useSql(async strings => {
    const sql = strings.join("");
    if (sql.includes("public_data_revisions")) return [{ revision: "73" }];
    if (sql.includes("from turnout_rows")) return [];
    if (sql.includes("from historical_result_rows")) return [
      { ...county, sourceUrl: "https://example.org/2020", demVotes: 60, repVotes: 40, otherVotes: 0, totalVotes: 100 },
    ];
    return [
      { ...county, sourceUrl: "https://example.org/2024", candidateName: "Harris", party: "DEM", votes: 40 },
      { ...county, sourceUrl: "https://example.org/2024", candidateName: "Trump", party: "REP", votes: 60 },
    ];
  });
  try {
    const response = await request("flips", "?state=WI&view=compact");
    assert.equal(response.status, 200);
    const { data, meta } = await response.json();
    assert.equal(meta.dataRevision, "public:73");
    assert.equal(data.length, 1);
    for (const snapshot of [data[0].from, data[0].to]) {
      assert.deepEqual(meta.sources[snapshot.sourceIndex], {
        authority: "Test", sourceUrl: "https://example.org/" + snapshot.year,
      });
    }
  } finally {
    useSql(undefined);
  }
});

test("results, coverage and comparisons reject a revision change during a read", async () => {
  const { useSql } = await import(fixtureDriver);
  let revision = 1;
  useSql(async strings => strings.join("").includes("public_data_revisions") ? [{ revision: String(revision++) }] : []);
  try {
    for (const route of ["results", "coverage", "flips"]) {
      const response = await request(route, "?state=WI");
      assert.equal(response.status, 409, route);
      const body = await response.json();
      assert.equal(body.data, null);
      assert.equal(body.error, "data_revision_changed");
    }
  } finally {
    useSql(undefined);
  }
});

test("a missing party or a tagged subcounty row cannot determine a national comparison", async () => {
  const { useSql } = await import(fixtureDriver);
  const { loadNationalYearDataset } = await import("../../src/lib/national-county-comparison-data.ts");
  const county = { state: "WI", jurisdictionTag: "county:55025", jurisdictionCode: "55025", jurisdictionName: "Dane",
    sourceId: "official", sourceStatus: "loaded", level: "county", sourceLevel: "county" };
  useSql(async strings => {
    const sql = strings.join("");
    if (sql.includes("from turnout_rows")) return [];
    if (sql.includes("from historical_result_rows")) return [
      { ...county, demVotes: 40, repVotes: 60, otherVotes: 0, totalVotes: 100 },
      { ...county, sourceLevel: "precinct", demVotes: 80, repVotes: 0, otherVotes: 0, totalVotes: 80 },
    ];
    return [
      { ...county, candidateName: "Harris", party: "DEM", votes: 40 },
      { ...county, level: "precinct", candidateName: "Trump", party: "REP", votes: 60 },
    ];
  });
  try {
    const current = await loadNationalYearDataset(2024);
    assert.equal(current.snapshots[0].snapshot.repVotes, null);
    assert.equal(current.snapshots[0].snapshot.winner, "unavailable");
    assert.equal(current.coverage.comparableRows, 0);
    const history = await loadNationalYearDataset(2020);
    assert.equal(history.snapshots[0].snapshot.winner, "red");
  } finally {
    useSql(undefined);
  }
});

test("coverage verifies only one matching presidential import, never an unrelated office or mixed runs", async () => {
  const { useSql } = await import(fixtureDriver);
  const report = { passed: true, errors: [], warnings: [], metrics: { expectedJurisdictions: 1, nativeResultTotalVotes: 30 } };
  let reports = [report];
  let expectedReview = 0;
  let sourceReads = 0;
  const displayReads = [];
  useSql(async (strings, ...params) => {
    const sql = strings.join("");
    if (sql.includes("public_data_revisions")) return [{ revision: "7" }];
    if (sql.includes("with result_counts as")) return [{ code: "WI", reviewRowCount: expectedReview }];
    if (sql.includes("from states")) return [{ code: "WI" }];
    if (sql.includes("from capability_flags")) return [{ certifiedResults: true }];
    if (sql.includes("from source_documents")) {
      sourceReads++;
      return [{ slug: "certified", status: "loaded", sourceUrl: "https://example.org" }];
    }
    if (sql.includes("validation_reports")) {
      assert.match(sql, /lower\(e.office\) = 'president'/);
      assert.match(sql, /i.id = rr.import_run_id and i.status = 'promoted'/);
      assert.deepEqual(params, ["WI", 2024, "WI", 2024]);
      return reports;
    }
    if (sql.includes("from historical_result_rows")) return [];
    if (/from (review_rows|analysis_indicators|equipment_rows)/.test(sql)) return [];
    if (sql.includes("from result_rows")) {
      assert.match(sql, /result_rows.level = any\(string_to_array/);
      assert.match(sql, /::boolean and result_rows.level = 'county'/);
      assert.doesNotMatch(sql, /reporting_units|gate_crosswalk/);
      displayReads.push(params);
      const county = { stateCode: "WI", level: "county", jurisdictionCode: "55025", jurisdictionTag: "county:55025",
        jurisdictionName: "Dane", sourceSlug: "certified" };
      return [
        ...(params[5] ? [{ ...county, office: "senate", candidateName: "Another candidate", votes: 300 }] : []),
        { ...county, office: "president", candidateName: "Trump", votes: 10 },
        { ...county, office: "president", candidateName: "Harris", votes: 20 },
        { ...county, level: "city", office: "president", candidateName: "Harris", votes: 999 },
      ];
    }
    assert.fail("Unexpected query");
  });
  try {
    for (const [runs, status] of [[[report], "verified"], [[report, report], "unverified"], [[], "unverified"],
      [[{ ...report, passed: false }], "partial"]]) {
      reports = runs;
      const response = await request("coverage", "?state=WI");
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.equal(data.validation.status, status);
      assert.equal(data.validation.passed, status === "verified");
      assert.equal(data.resultRows, 1);
    }
    const { loadWorkspaceData } = await import("../../src/lib/workspace-data.ts");
    reports = [report];
    const coverage = (await (await request("coverage", "?state=WI")).json()).data;
    const displayParams = ["WI", "county,city,city_town,town,state,federal_precincts,non_geographic", 2024, "president", "president"];
    assert.deepEqual(displayReads.at(-1), [...displayParams, false]);
    displayReads.length = 0;
    sourceReads = 0;
    const workspace = await loadWorkspaceData("WI", 2024, "map");
    assert.equal(sourceReads, 1);
    assert.deepEqual(displayReads, [[...displayParams, true]]);
    assert.deepEqual(workspace.coverage.validation, coverage.validation);
    assert.equal(workspace.display.summary.totalVotes, 30);
    assert.deepEqual(workspace.display.summary.candidateTotals, [["Harris", 20], ["Trump", 10]]);
    assert.ok(workspace.display.raceResults.some(row => row.office === "senate"));
    assert.deepEqual(workspace.display.raceResults.map(row => row.level), ["county", "county"]);
    expectedReview = 1;
    await assert.rejects(loadWorkspaceData("WI", 2024, "map"), /incomplete_workspace_rows/);
    const { loadPresidentialDisplay } = await import("../../src/lib/election-data.ts");
    const history = await loadPresidentialDisplay({ state: "WI", year: 2020 }, async () => [
      { office: "President" }, { office: "senate" },
    ], true);
    assert.deepEqual(history.raceResults, [{ office: "senate" }]);
    const summaryOnly = await loadPresidentialDisplay({ state: "WI", year: 2020 }, async () =>
      assert.fail("historical coverage should not fetch other offices"));
    assert.deepEqual(summaryOnly.raceResults, []);
  } finally {
    useSql(undefined);
  }
});

test("2024 maps reuse only complete scoped rows, with fresh counts and revision fences", async (t) => {
  const { loadWorkspaceData } = await import("../../src/lib/workspace-data.ts");
  const { useSql } = await import(fixtureDriver);
  t.after(() => useSql(undefined));
  let revision = 850, expected = 1, failAt, fault, extra;
  let checks, review, equipment;
  const driver = async (strings, ...params) => {
    const query = strings.join("");
    if (query.includes("public_data_revisions")) {
      return [{ revision: String(revision + Number(++checks === failAt)) }];
    }
    const states = [{ code: "HI" }, { code: "AK" }];
    if (query.includes("with result_counts as")) {
      return states.map(row => ({ ...row, reviewRowCount: expected, equipmentRowCount: 1 }));
    }
    if (query.includes("from states")) return states;
    const state = params.includes("AK") ? "AK" : "HI";
    const county = { state, jurisdictionTag: state === "AK" ? "county:02020" : "county:15005" };
    if (query.includes("from review_rows")) {
      review++;
      if (fault) throw new Error("review unavailable");
      return [{ ...county, id: "review", metrics: { marker: revision, extra }, demVotes: null }];
    }
    if (query.includes("from equipment_rows")) {
      equipment++;
      return [{ ...county, id: "equipment", metrics: { marker: revision } }];
    }
    return [];
  };
  useSql(driver);
  function load(state = "HI", tab = "map", year = 2024) {
    checks = review = equipment = 0;
    return loadWorkspaceData(state, year, tab);
  }
  const first = await load();
  const missChecks = checks;
  assert.deepEqual([review, equipment], [1, 1]);
  first.reviewRows[0].metrics.marker = 0;
  first.equipmentRows.length = 0;
  const warm = await load();
  // React does not coalesce the other readers' initial checks outside a render.
  const warmChecks = checks;
  assert.ok(warmChecks >= 2 && warmChecks < missChecks);
  assert.deepEqual([review, equipment], [0, 0]);
  assert.equal(warm.reviewRows[0].metrics.marker, revision);
  assert.equal(warm.reviewRows[0].demVotes, null);
  assert.equal(warm.equipmentRows[0].metrics.marker, revision);
  expected = 2;
  await assert.rejects(load(), /incomplete_workspace_rows/);
  expected = 1;
  failAt = warmChecks;
  await assert.rejects(load(), /data_revision_changed/);
  failAt = undefined;
  assert.equal((await load("AK")).reviewRows[0].state, "AK");
  assert.deepEqual([review, equipment], [1, 1]);
  await load("HI", "exports");
  assert.deepEqual([review, equipment], [1, 1]);
  await load("HI", "map", 2020);
  assert.deepEqual([review, equipment], [1, 0]);
  revision++;
  failAt = missChecks;
  await assert.rejects(load(), /data_revision_changed/);
  failAt = undefined;
  expected = 2;
  await assert.rejects(load(), /incomplete_workspace_rows/);
  assert.deepEqual([review, equipment], [1, 1]);
  expected = 1;
  fault = true;
  await assert.rejects(load(), /database_read_unavailable/);
  fault = false;
  assert.equal((await load()).reviewRows[0].metrics.marker, revision);
  assert.deepEqual([review, equipment], [1, 1]);
  await load();
  assert.deepEqual([checks, review, equipment], [warmChecks, 0, 0]);
  useSql(driver, false);
  await load();
  assert.deepEqual([review, equipment], [1, 1]);
  useSql(driver);
  revision++;
  extra = "a".repeat(8 * 1024 * 1024);
  for (let i = 0; i < 2; i++) {
    assert.equal((await load()).reviewRows[0].metrics.extra.length, extra.length);
    assert.deepEqual([review, equipment], [1, 1]);
  }
});

test("History retains matching reporting-unit identities beyond 20,000 review and turnout rows", async () => {
  const { loadWorkspaceData } = await import("../../src/lib/workspace-data.ts");
  const { useSql } = await import(fixtureDriver);
  useSql(async (strings, ...params) => {
    const sql = strings.join("");
    if (sql.includes("public_data_revisions")) return [{ revision: "7" }];
    if (!/from (review_rows|turnout_rows)/.test(sql) || sql.includes("with result_counts as")) return [];
    const [limit, offset] = params.slice(-2);
    return Array.from({ length: Math.min(limit, 20001 - offset) }, (_, index) => ({
      id: String(offset + index), reportingUnitId: "unit-" + (offset + index),
      state: "WI", jurisdictionTag: "county:55025", jurisdictionName: "Example", metrics: {},
    }));
  });
  try {
    const { reviewRows, turnoutRows } = await loadWorkspaceData("WI", 2020, "history");
    for (const rows of [reviewRows, turnoutRows]) {
      assert.equal(rows.length, 20001);
      assert.equal(rows.at(-1).reportingUnitId, "unit-20000");
    }
  } finally {
    useSql(undefined);
  }
});

test("the map and other tabs omit full EAC records while exports retain the complete state file", async () => {
  const { loadWorkspaceData } = await import("../../src/lib/workspace-data.ts");
  const map = await loadWorkspaceData("WI", 2024, "map");
  const history = await loadWorkspaceData("WI", 2024, "history");
  const files = await loadWorkspaceData("WI", 2024, "exports");
  assert.ok(files.voteMethodRows.length > 5000);
  assert.equal(map.voteMethodRows.length, 0);
  assert.ok(map.selectedCompleteness && "latestImportSummary" in map.selectedCompleteness);
  assert.ok(map.completenessReport.length > 0);
  assert.ok(map.completenessReport.every(row => !("latestImportSummary" in row) && !("latestNativeImportSummary" in row)));
  assert.equal(map.voteMethodCount, files.voteMethodRows.length);
  assert.ok(map.voteMethodLayers.length > 0);
  const totals = map.voteMethodLayers.flatMap(layer => layer.counties.map(([, stats]) => stats));
  assert.equal(totals.reduce((sum, r) => sum + r.reportedRows + r.unavailableRows, 0), files.voteMethodRows.length);
  assert.equal(totals.reduce((sum, r) => sum + r.voters, 0),
    files.voteMethodRows.reduce((sum, r) => sum + (r.valueStatus === "reported" ? r.voters ?? 0 : 0), 0));
  assert.equal(history.voteMethodCount, map.voteMethodCount);
  assert.deepEqual(history.voteMethodLayers, []);
  assert.deepEqual(history.voteMethodRows, []);
  assert.deepEqual(files.voteMethodLayers, []);
  assert.ok(JSON.stringify(map.voteMethodLayers).length < JSON.stringify(files.voteMethodRows).length / 10);
  const older = await loadWorkspaceData("WI", 2020, "map");
  assert.equal(older.voteMethodCount, 0);
  assert.deepEqual(older.voteMethodLayers, []);
});

test("a missing revision stops the workspace before it starts its family reads", async () => {
  const { loadWorkspaceData } = await import("../../src/lib/workspace-data.ts");
  const { useSql } = await import(fixtureDriver);
  const queries = [];
  useSql(async strings => { queries.push(strings.join("")); return []; });
  try {
    await assert.rejects(loadWorkspaceData("WI", 2024, "map"), /database_revision_unavailable/);
    assert.equal(queries.length, 1);
    assert.match(queries[0], /public_data_revisions/);
  } finally {
    useSql(undefined);
  }
});

test("county profile API rejects a change between otherwise stable family reads", async () => {
  const { GET } = await import("../../src/app/api/counties/[fips]/route.ts");
  const { useSql } = await import(fixtureDriver);
  let revision = "7";
  useSql(async strings => {
    const sql = strings.join("");
    if (sql.includes("public_data_revisions")) return [{ revision }];
    if (sql.includes("from result_rows")) revision = "8";
    return [];
  });
  try {
    const response = await GET(new Request("http://localhost/api/counties/55025"), { params: Promise.resolve({ fips: "55025" }) });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "data_revision_changed");
  } finally {
    useSql(undefined);
  }
});

test("public projection reuse excludes development, local clones and strict reads", async () => {
  // Direct path deliberately bypasses the fixture's @/db/read-sql alias.
  const { canReusePublicReads } = await import("../../src/db/read-sql.ts");
  const original = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "development";
    assert.equal(canReusePublicReads(), false);
    process.env.NODE_ENV = "production";
    assert.equal(canReusePublicReads(), true);
    process.env.CRM_DATABASE_DRIVER = "postgres";
    assert.equal(canReusePublicReads(), false);
    process.env.CRM_DATABASE_DRIVER = "neon-http";
    process.env.CRM_DATABASE_STRICT = "true";
    assert.equal(canReusePublicReads(), false);
  } finally {
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
    delete process.env.CRM_DATABASE_DRIVER;
    delete process.env.CRM_DATABASE_STRICT;
  }
});

test("page probes share queued checks but never join SQL already in progress or another snapshot", async () => {
  const { createPageRevisionProbe } = await import("../../src/lib/complete-rows.ts");
  const { useSql } = await import(fixtureDriver);
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  let reads = 0;
  useSql(async () => {
    const revision = String(++reads);
    if (reads === 1) {
      started.resolve();
      await gate.promise;
    }
    return [{ revision }];
  });
  try {
    const probe = createPageRevisionProbe();
    const first = probe();
    assert.equal(probe(), first);
    await started.promise;
    const after = probe();
    assert.notEqual(after, first);
    const other = createPageRevisionProbe()();
    gate.resolve();
    assert.deepEqual(await Promise.all([first, after, other]), ["public:1", "public:2", "public:3"]);
    assert.equal(await probe(), "public:4");
  } finally {
    gate.resolve();
    useSql(undefined);
  }
});

test("a late page cannot borrow a sibling's already-started after check", async () => {
  const { createPageRevisionProbe, listAllReviewRows, listAllEquipmentRows } = await import("../../src/lib/complete-rows.ts");
  const { useSql } = await import(fixtureDriver);
  const releaseReview = Promise.withResolvers();
  const releaseCheck = Promise.withResolvers();
  const checking = Promise.withResolvers();
  let revision = "21";
  let checks = 0;
  useSql(async strings => {
    const sql = strings.join("");
    if (sql.includes("public_data_revisions")) {
      const observed = revision;
      if (++checks === 2) {
        checking.resolve();
        await releaseCheck.promise;
      }
      return [{ revision: observed }];
    }
    if (sql.includes("from review_rows")) await releaseReview.promise;
    return [];
  });
  try {
    const scope = { state: "WI", year: 2024 };
    const probe = createPageRevisionProbe();
    const rejected = assert.rejects(listAllReviewRows(scope, probe), /data_revision_changed/);
    const equipment = listAllEquipmentRows(scope, probe);
    await checking.promise;
    revision = "22";
    releaseReview.resolve();
    await new Promise(resolve => setImmediate(resolve));
    releaseCheck.resolve();
    assert.deepEqual(await equipment, []);
    await rejected;
    assert.equal(checks, 3);
  } finally {
    releaseReview.resolve();
    releaseCheck.resolve();
    useSql(undefined);
  }
});

test("county cache separates scopes and FIPS, rechecks hits and publishes only verified projections", async () => {
  const { GET } = await import("../../src/app/api/counties/[fips]/route.ts");
  const { useSql } = await import(fixtureDriver);
  let revision = 610;
  let revisions, reads, failAt, fault;
  useSql(async (strings, ...params) => {
    const sql = strings.join("");
    if (sql.includes("public_data_revisions")) {
      revisions++;
      if (fault === "offline") return [];
      return [{ revision: String(revision + Number(revisions === failAt)) }];
    }
    reads++;
    if (sql.includes("from equipment_rows")) {
      if (fault === "error") throw new Error("fixture unavailable");
      if (fault === "short" || fault === "duplicate") {
        const offset = params.at(-1);
        const count = offset === 0 ? 1001 : Number(fault === "duplicate");
        return Array.from({ length: count }, (_, i) => ({ id: String(i), state: "HI", metrics: {} }));
      }
    }
    return [];
  });
  async function request(status, fips = "15005", history = "standard") {
    revisions = reads = 0;
    const response = await GET(new Request("http://localhost/api/counties/" + fips + "?history=" + history),
      { params: Promise.resolve({ fips }) });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  }
  try {
    const first = await request(200);
    assert.ok(reads > 0);
    const missRevisions = revisions;
    assert.deepEqual((await request(200)).data, first.data);
    assert.equal(reads, 0);
    assert.equal(revisions, 2);
    assert.equal((await request(200, "15005", "all")).data.history[0].year, 2012);
    assert.ok(reads > 0);
    assert.equal((await request(200, "09110")).data.fips, "09110");
    assert.ok(reads > 0);
    failAt = 2;
    assert.equal((await request(409)).error, "data_revision_changed");
    assert.equal(reads, 0);
    fault = "offline";
    await request(503);
    fault = undefined;
    revision++;
    failAt = missRevisions;
    await request(409);
    failAt = undefined;
    assert.equal((await request(200)).data.dataRevision, "public:611");
    assert.ok(reads > 0, "a torn result must not be cached");
    for (const problem of ["error", "short", "duplicate"]) {
      revision++;
      fault = problem;
      const { error } = await request(503);
      assert.equal(error, { error: "database_read_unavailable", short: "incomplete_public_rows",
        duplicate: "missing_or_duplicate_row" }[problem]);
      fault = undefined;
      await request(200);
      assert.ok(reads > 0);
      await request(200);
      assert.equal(reads, 0);
    }
  } finally {
    useSql(undefined);
  }
});

test("fresh county workers share only verified, intact profiles for the same deployment and revision", async (t) => {
  const { entries, setOffline } = await import(fixtureCache);
  const { useSql } = await import(fixtureDriver);
  const env = process.env;
  process.env = { ...env, VERCEL: "1", VERCEL_DEPLOYMENT_ID: "deployment-a" };
  t.after(() => { process.env = env; useSql(undefined); entries.clear(); setOffline(false); });
  let worker = 0, revision = 713, checks, reads, changeAt;
  useSql(async strings => {
    if (strings.join("").includes("public_data_revisions")) {
      return [{ revision: String(revision + Number(++checks === changeAt)) }];
    }
    reads++;
    return [];
  });
  async function render(range = "all", fips = "15005") {
    checks = reads = 0;
    const { loadCountyProfile } = await import("../../src/lib/county-profile.ts?worker=" + ++worker);
    return loadCountyProfile(fips, range);
  }
  const first = await render();
  assert.ok(reads > 0);
  const missChecks = checks;
  assert.equal(entries.size, 1);
  const [[key, stored]] = entries;
  assert.ok(stored.options.ttl > 0 && stored.options.ttl <= 900);
  const warm = await render();
  assert.deepEqual(JSON.parse(JSON.stringify(warm)), JSON.parse(JSON.stringify(first)));
  assert.deepEqual([checks, reads], [2, 0]);
  warm.history.length = 0;
  assert.equal((await render()).history.length, 4);
  changeAt = 2;
  await assert.rejects(render(), /data_revision_changed/);
  assert.equal(reads, 0);
  changeAt = undefined;
  assert.equal((await render("standard")).history.length, 3);
  assert.ok(reads > 0);
  assert.equal((await render("all", "09110")).fips, "09110");
  assert.ok(reads > 0);
  process.env.VERCEL_DEPLOYMENT_ID = "deployment-b";
  await render();
  assert.ok(reads > 0);
  process.env.VERCEL_DEPLOYMENT_ID = "deployment-a";
  for (const change of [{ json: "{}" }, { expires: 0 }, { json: "x".repeat(65537) }]) {
    entries.set(key, { value: { ...stored.value, ...change } });
    assert.equal((await render()).history.length, 4);
    assert.ok(reads > 0);
  }
  revision++;
  entries.clear();
  changeAt = missChecks;
  await assert.rejects(render(), /data_revision_changed/);
  assert.equal(entries.size, 0);
  changeAt = undefined;
  assert.equal((await render()).dataRevision, "public:714");
  assert.ok(reads > 0);
  setOffline(true);
  assert.equal((await render()).history.length, 4);
  assert.ok(reads > 0);
  setOffline(false);
  delete process.env.VERCEL_DEPLOYMENT_ID;
  entries.clear();
  await render();
  assert.equal(entries.size, 0);
});

test("workspace review, turnout, historical and equipment loaders consume all SQL pages in order", async () => {
  const { useSql } = await import(fixtureDriver);
  const readers = await import("../../src/lib/complete-rows.ts");
  const offsets = [];
  useSql(async (strings, ...params) => {
    const sql = strings.join("");
    if (sql.includes("public_data_revisions")) return [{ revision: "7" }];
    assert.match(sql, /order by[^;]+\.id\s+limit\s+offset/i);
    const [limit, offset] = params.slice(-2);
    offsets.push(offset);
    return Array.from({ length: Math.min(limit, 5001 - offset) }, (_, i) => ({
      id: String(i + offset), state: "WI", jurisdictionTag: "county:55025", metrics: {},
    }));
  });
  try {
    for (const read of [readers.listAllReviewRows, readers.listAllTurnoutRows, readers.listAllHistoricalRows, readers.listAllEquipmentRows]) {
      offsets.length = 0;
      const rows = await read({ state: "WI", year: 2024 });
      assert.equal(rows.length, 5001);
      assert.equal(rows.at(-1).id, "5000");
      assert.deepEqual(offsets, [0, 1000, 2000, 3000, 4000, 5000]);
    }
  } finally {
    useSql(undefined);
  }
});
