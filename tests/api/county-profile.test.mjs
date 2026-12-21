import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCountyProfile } from "../../src/lib/county-profile-core.ts";
import {
  findCanonicalCountyByFips,
  searchCanonicalCounties,
  searchCanonicalCountyPage,
} from "../../src/lib/county-search.ts";

import test from "node:test";
import { mapResultIndex } from "../../src/lib/map-selection.ts";
import { countyTrends } from "../../src/lib/county-trends.ts";
import { PRIVACY_SUPPRESSED_TOTAL_LABEL } from "../../src/lib/result-row-summary.ts";
import { resultCoverage } from "../../src/lib/county-readiness.ts";
import { citeCountyYear, formatCitation } from "../../src/lib/result-sharing.ts";
import { turnoutStep } from "../../src/lib/result-verification.ts";
import { countyDetailCoverage, publicationForRequest } from "../../src/lib/county-detail-links.ts";
import { mapProfileHref, profileReturnLink, resultCountyFips } from "../../src/lib/county-navigation.ts";

test("county turnout display does not assume every denominator is all registered voters", () => {
  const countyPage = readFileSync("src/app/county/[fips]/page.tsx", "utf8");
  assert.match(countyPage, /<dt>Turnout denominator<\/dt>/);
  assert.doesNotMatch(countyPage, /<dt>Registered voters<\/dt>/);
});

test("canonical county search ranks exact FIPS, names, and explicit aliases", () => {
  assert.equal(searchCanonicalCounties({ query: "40079" })[0]?.displayName, "Le Flore County");
  assert.equal(searchCanonicalCounties({ query: "Leflore", state: "OK" })[0]?.fips, "40079");
  assert.equal(searchCanonicalCounties({ query: "Saint Louis", state: "MN" })[0]?.fips, "27137");

  const fairfield = searchCanonicalCounties({ query: "Fairfield", state: "SC" });
  assert.deepEqual(fairfield.map((row) => row.fips), ["45039"]);
  assert.equal(searchCanonicalCounties({ state: "DE", limit: 2 }).length, 2);

  const firstPage = searchCanonicalCountyPage({ state: "OK", limit: 1, offset: 0 });
  const secondPage = searchCanonicalCountyPage({ state: "OK", limit: 1, offset: 1 });
  assert.equal(firstPage.total, 77);
  assert.equal(firstPage.results.length, 1);
  assert.equal(secondPage.total, 77);
  assert.equal(secondPage.results.length, 1);
  assert.notEqual(firstPage.results[0]?.fips, secondPage.results[0]?.fips);
});

test("historical county names and retired FIPS resolve without inventing a one-to-one crosswalk", () => {
  assert.equal(searchCanonicalCounties({ query: "46113" })[0]?.fips, "46102");
  assert.equal(searchCanonicalCounties({ query: "Shannon County", state: "SD" })[0]?.fips, "46102");
  assert.equal(searchCanonicalCounties({ query: "02270" })[0]?.fips, "02158");

  const valdezCordova = searchCanonicalCounties({ query: "02261", state: "AK" });
  assert.deepEqual(valdezCordova.map((row) => row.fips), ["02063", "02066"]);
  assert.ok(valdezCordova.every((row) => row.historicalContext?.relationship === "split"));

  const fairfield = searchCanonicalCounties({ query: "09001", state: "CT" });
  assert.deepEqual(fairfield.map((row) => row.fips), ["09120", "09140", "09190"]);
  assert.ok(fairfield.every((row) => row.historicalContext?.relationship === "replaced_by_planning_regions"));
  assert.ok(fairfield.every((row) => row.historicalContext?.sourceUrl.includes("census.gov")));
});

test("FIPS lookup fails closed for malformed or non-registry identifiers", () => {
  assert.equal(findCanonicalCountyByFips("55025")?.displayName, "Dane County");
  assert.equal(findCanonicalCountyByFips("5502"), null);
  assert.equal(findCanonicalCountyByFips("99999"), null);
});

test("county profiles join every family on county jurisdictionTag", () => {
  const county = findCanonicalCountyByFips("55025");
  assert.ok(county);
  const source = {
    authority: "Wisconsin Elections Commission",
    category: "Presidential results",
    confidence: "Official reported result rows.",
    electionYear: 2024,
    id: "official-results",
    localArtifact: "data/results.csv",
    parser: "fixture",
    sourceUrl: "https://example.gov/results",
    state: "WI",
    status: "loaded",
    timestampBasis: "Certified canvass",
    title: "Official results",
  };

  const profile = buildCountyProfile({
    county,
    currentResults: [{
      jurisdictionCode: "WI-DANE",
      jurisdictionName: "Dane County",
      jurisdictionTag: "county:55025",
      level: "county",
      marginPct: 0,
      marginVotes: 0,
      office: "president",
      sourceId: "official-results",
      state: "WI",
      totalVotes: 390,
      votes: { Harris: 220, Other: 10, Trump: 160 },
      winner: "Harris",
      year: 2024,
    }],
    historicalRows: [
      {
        demVotes: 200,
        electionYear: 2016,
        id: "wi-2016-dane",
        jurisdictionCode: "WI-DANE",
        jurisdictionName: "Dane County",
        jurisdictionTag: "county:55025",
        localUnit: "Dane County",
        metrics: { sourceUrl: "https://example.gov/results/2016" },
        otherVotes: 20,
        repVotes: 120,
        rowMethod: "officialCountyAggregate",
        sourceDocumentId: "official-results",
        sourceId: "official-results",
        sourceLevel: "county",
        state: "WI",
        totalVotes: 340,
      },
      {
        demVotes: 240,
        electionYear: 2020,
        id: "wi-2020-dane",
        jurisdictionCode: "WI-DANE",
        jurisdictionName: "Dane County",
        jurisdictionTag: "county:55025",
        localUnit: "Dane County",
        metrics: {},
        otherVotes: 10,
        repVotes: 150,
        rowMethod: "officialCountyRow",
        sourceDocumentId: "official-results",
        sourceId: "official-results",
        sourceLevel: "county",
        state: "WI",
        totalVotes: 400,
      },
    ],
    turnoutRows: [{
      ballotsCast: 410,
      denominatorNote: "Registered voters on Election Day.",
      electionYear: 2024,
      id: "turnout-dane",
      jurisdictionCode: "WI-DANE",
      jurisdictionName: "Dane County",
      jurisdictionTag: "county:55025",
      level: "county",
      registeredVoters: 500,
      sourceId: "official-results",
      state: "WI",
      turnoutPct: 82,
      warningRequired: false,
    }],
    sources: [source],
    equipmentRows: [{
      absenteeSystem: "Central count",
      accessibleSystem: "Accessible ballot marker",
      configurationSignals: [],
      electionYear: 2024,
      equipmentType: "Optical scanner",
      id: "equipment-dane",
      jurisdictionCode: "WI-DANE",
      jurisdictionName: "Dane County",
      jurisdictionTag: "county:55025",
      level: "county",
      metrics: {},
      paperRecord: "Yes",
      pollingPlaces: 90,
      pollBookSystem: "Electronic poll book",
      precincts: 100,
      registeredVoters: 500,
      sourceGranularity: "county",
      sourceId: "equipment-source",
      sourceUrl: "https://example.org/equipment",
      standardSystem: "Scanner",
      state: "WI",
      systemName: "Example scanner",
      tabulation: "Precinct and central",
      uniformityNote: "County context; local configurations may differ.",
      uniformityWarningRequired: true,
      usage: "Standard",
      vendor: "Example vendor",
    }],
    voteMethodRows: [{
      county: "Dane County",
      electionYear: 2024,
      id: "method-dane-mail",
      jurisdictionCode: "WI-DANE",
      jurisdictionName: "Dane County",
      level: "county",
      localUnit: "Dane County",
      method: "mail",
      methodLabel: "By mail",
      methodSharePct: 25,
      sourceField: "EAVS F2a",
      sourceId: "EAC survey",
      sourceStatus: "loaded",
      sourceUrl: "https://eac.gov/data",
      state: "WI",
      totalVoters: 400,
      valueStatus: "reported",
      voters: 100,
    }, {
      county: "Dane County",
      electionYear: 2024,
      id: "method-madison-mail",
      jurisdictionCode: "WI-MADISON",
      jurisdictionName: "CITY OF MADISON - DANE COUNTY",
      level: "jurisdiction",
      localUnit: "CITY OF MADISON - DANE COUNTY",
      method: "mail",
      methodLabel: "By mail",
      methodSharePct: 25,
      sourceField: "EAVS F2a",
      sourceId: "EAC survey",
      sourceStatus: "loaded",
      sourceUrl: "https://eac.gov/data",
      state: "WI",
      totalVoters: 200,
      valueStatus: "reported",
      voters: 50,
    }],
    indicators: [{
      detail: "Fixture calculation detail.",
      electionYear: 2024,
      id: "indicator-dane",
      jurisdictionCode: "WI-DANE",
      jurisdictionName: "Dane County",
      jurisdictionTag: "county:55025",
      label: "Review fixture",
      level: "county",
      metrics: {},
      severity: 0.5,
      state: "WI",
      summary: "A source-review prompt, not a finding.",
      type: "vote_share_pattern",
    }],
  });

  assert.deepEqual(profile.history.map((row) => row.year), [2016, 2020, 2024]);
  assert.deepEqual(profile.history.map((row) => row.available), [true, true, true]);
  assert.equal(profile.history[0].candidateLabels.dem, "Hillary Clinton");
  assert.equal(profile.history[0].source?.sourceUrl, "https://example.gov/results/2016");
  assert.equal(profile.history[1].leader, "Democratic");
  assert.equal(profile.history[2].marginVotes, 60);
  assert.equal(profile.history[2].otherVotes, 10);
  assert.equal(profile.turnout.turnoutPct, 82);
  assert.equal(profile.equipment.length, 1);
  assert.equal(profile.voteMethods[0].jurisdictionTag, "county:55025");
  assert.equal(profile.voteMethods.length, 1);
  assert.equal(profile.voteMethods[0].voters, 150);
  assert.equal(profile.voteMethods[0].methodSharePct, 25);
  assert.equal(profile.voteMethods[0].confidence.level, "derived");
  assert.equal(profile.advisoryIndicators.length, 1);
  assert.equal(profile.confidence.level, "derived");
});

test("Alaska profiles remain unavailable without a reviewed reporting-unit crosswalk", () => {
  const county = findCanonicalCountyByFips("02020");
  assert.ok(county);
  const profile = buildCountyProfile({
    county,
    currentResults: [],
    equipmentRows: [],
    historicalRows: [],
    indicators: [],
    sources: [],
    turnoutRows: [],
    voteMethodRows: [],
  });

  assert.equal(profile.confidence.level, "unavailable");
  assert.equal(profile.history.every((row) => !row.available), true);
  assert.equal(profile.caveats.some((caveat) => /no county-equivalent vote allocation is inferred/i.test(caveat)), true);
});

test("Kalawao profiles preserve the official result assignment without inventing turnout", () => {
  const county = findCanonicalCountyByFips("15005");
  assert.ok(county);
  const profile = buildCountyProfile({
    county,
    currentResults: [],
    equipmentRows: [],
    historicalRows: [],
    indicators: [],
    sources: [],
    turnoutRows: [],
    voteMethodRows: [],
  });
  const caveats = profile.caveats.join(" ");

  assert.match(caveats, /official Hawaii precinct 13-09 assignment/i);
  assert.match(caveats, /does not report a separate Kalawao denominator/i);
  assert.doesNotMatch(caveats, /Kalawao County is not separately reported/i);
});

const dane = findCanonicalCountyByFips("55025");
const identity = { state: "WI", jurisdictionTag: dane.jurisdictionTag, jurisdictionName: "Dane", jurisdictionCode: dane.fips };
const countyInput = {
  county: dane, currentResults: [], equipmentRows: [], historicalRows: [], indicators: [], sources: [],
  turnoutRows: [], voteMethodRows: [],
};
function participation(electionYear, fields = {}) {
  return { ...identity, electionYear, level: "county", ballotsCast: 60, registeredVoters: 100,
    denominatorNote: "Registered voters", warningRequired: false, sourceId: "canvass", ...fields };
}

test("county verification keeps historical references and turnout documents attached to their own year", () => {
  const profile = buildCountyProfile({
    ...countyInput,
    historicalRows: [{ ...identity, electionYear: 2020, sourceLevel: "county", sourceId: "canvass",
      demVotes: 30, repVotes: 15, otherVotes: 5, totalVotes: 50, metrics: { sourcePage: 8, row: 11 } }],
    turnoutRows: [participation(2020, { sourceId: "participation" }), participation(2024)],
    sources: ["canvass", "participation"].map(id => ({ id, state: "WI", electionYear: 2020,
      title: id, sourceUrl: "https://example.gov/" + id, authority: "Test", status: "loaded" })),
  });
  const year = citeCountyYear(profile, profile.history[1]);
  assert.equal(year.sourceLocation, "Page 8 · Row 11");
  assert.equal(year.source.sourceUrl, "https://example.gov/canvass");
  assert.equal(year.turnoutUrl, "https://example.gov/participation");
  assert.equal(turnoutStep(year.turnout).formula, "60 ÷ 100 × 100 ≈ 60.00%");
  assert.doesNotMatch(formatCitation([citeCountyYear(profile, profile.history[2])]), /Page 8|example.gov/);
});

test("county coverage keeps a withheld total separate from missing fields and votes for Other", () => {
  for (const record of [
    { votes: { [PRIVACY_SUPPRESSED_TOTAL_LABEL]: 8 } },
    { votes: { Harris: 3, Trump: 5 }, resultStatus: "candidate_detail_suppressed" },
  ]) {
    const profile = buildCountyProfile({
      ...countyInput, currentResults: [{ ...identity, level: "county", office: "president", year: 2024,
        sourceId: "canvass", totalVotes: 8, ...record }],
      historicalRows: [{ ...identity, electionYear: 2020, sourceLevel: "county", sourceId: "canvass",
        totalVotes: 8, demVotes: 4, repVotes: 4, otherVotes: 0, metrics: { resultStatus: "candidate_detail_suppressed" } }],
    });
    for (const row of profile.history.slice(-2)) {
      assert.equal(resultCoverage(row, !!row.leader), "Candidate detail withheld");
      assert.equal(row.totalVotes, 8);
      assert.deepEqual([row.demVotes, row.repVotes, row.otherVotes, row.leader], [null, null, null, null]);
      assert.equal(row.available, false);
    }
    assert.deepEqual(countyTrends(profile).voteChanges, []);
  }
});

test("county history preserves the actual interval and distinguishes year-specific documents with identical IDs", () => {
  const sources = [2024, 2016].map(electionYear => ({
    electionYear, state: "WI", id: "canvass", title: String(electionYear), status: "loaded",
    sourceUrl: "https://example.gov/" + electionYear, confidence: "Official", authority: "Fixture",
  }));
  const profile = buildCountyProfile({
    ...countyInput, sources,
    historicalRows: [{ ...identity, electionYear: 2016, sourceLevel: "county", sourceId: "canvass",
      demVotes: 40, repVotes: 50, otherVotes: 10, totalVotes: 100, metrics: {} }],
    currentResults: [{ ...identity, level: "county", office: "president", sourceId: "canvass",
      year: 2024, votes: { Harris: 50, Trump: 50 }, totalVotes: 100 }],
    turnoutRows: [participation(2024, { ballotsCast: 0 }), participation(2016)],
  });
  assert.deepEqual(profile.history.map(row => row.source?.title), ["2016", undefined, "2024"]);
  assert.deepEqual(profile.sources.map(row => row.sourceUrl), ["https://example.gov/2016", "https://example.gov/2024"]);
  assert.deepEqual(profile.turnoutHistory.map(row => row.turnoutPct), [60, null, 0]);
  assert.deepEqual(profile.turnout, profile.turnoutHistory[2]);
  assert.deepEqual(countyTrends(profile), {
    voteChanges: [{ from: 2016, to: 2024, dem: 10, rep: 0 }],
    turnoutChanges: [{ from: 2016, to: 2024, ballots: -60, rate: -60 }],
  });
});

test("do not sum duplicate counties, local rows, or other years into a county-wide turnout value", () => {
  const profile = buildCountyProfile({ ...countyInput, turnoutRows: [
    participation(2016, { level: "town" }), participation(2016, { state: "MN" }),
    participation(2016, { jurisdictionTag: "county:55133" }),
    participation(2020), participation(2020, { ballotsCast: 80 }),
    participation(2024, { level: "precinct" }), participation(2024), participation(2012),
  ] });
  assert.deepEqual(profile.turnoutHistory.map(row => row.ballotsCast), [null, null, 60]);
  assert.equal(profile.turnoutHistory[1].rowCount, 2);
  assert.match(profile.turnoutHistory[1].denominatorNotes[0], /not been added/);
  assert.deepEqual(countyTrends(profile).turnoutChanges, []);
});

test("only compare compatible documented turnout rates; ballots are independent of denominators", () => {
  for (const fields of [
    { warningRequired: true }, { registeredVoters: null, turnoutPct: 80 }, { registeredVoters: 0 },
    { denominatorNote: "Voting-age population" }, { level: "county_equivalent" }, { denominatorNote: "" },
  ]) {
    const profile = buildCountyProfile({ ...countyInput,
      turnoutRows: [participation(2020), participation(2024, { ballotsCast: 80, ...fields })],
    });
    assert.deepEqual(countyTrends(profile).turnoutChanges, [{ from: 2020, to: 2024, ballots: 20, rate: null }]);
  }
});

test("profile return navigation is bounded to the selected county and known views", () => {
  const query = new URL(mapProfileHref("55025", 2020, "votes-3d", "comparison:U.S. Senate"), "https://example.org");
  const back = profileReturnLink("WI", "55025", { ...Object.fromEntries(query.searchParams), state: "CA", fips: "00000" });
  assert.equal(back.href, "/?state=WI&year=2020&tab=map&mode=votes-3d&race=comparison%3AU.S.+Senate&fips=55025");
  assert.equal(profileReturnLink("WI", "55025", { origin: "//example.org" }), null);
  assert.equal(profileReturnLink("WI", "55025", {
    origin: "compare", state: "AL", fips: "01001", q: "Dane & others", unrelated: "ignore", page: "2",
  }).href, "/compare?page=2&q=Dane+%26+others&fips=55025");
  assert.equal(resultCountyFips({ state: "AL", level: "county", jurisdictionCode: "01001" }), "01001");
  assert.equal(resultCountyFips({ state: "WI", level: "county", jurisdictionCode: "01001" }), undefined);
  assert.equal(resultCountyFips({ level: "town", jurisdictionTag: "county:01001" }), undefined);
});

test("local detail requires one eligible, published county-parent layer for the same event", async () => {
  const profile = { state: "WI", fips: "55025", history: [{ year: 2024, available: true }] };
  const layer = {
    eligible: true, state: "WI", election: { year: 2024, date: "2024-11-05", office: "president", type: "general" },
    geography: { level: "local_reporting_unit", parentLevel: "county", boundaryVintage: "2024" }, delivery: { format: "parent_scoped_geojson" },
  };
  const yes = async () => true;
  const countyDetailLinks = async (...args) => (await countyDetailCoverage(...args)).filter(row => row.href);
  assert.deepEqual(await countyDetailLinks(profile, [layer], yes), [{
    year: 2024, label: "local reporting unit", boundaryVintage: "2024", href: "/?state=WI&year=2024&tab=map&fips=55025#local-detail",
  }]);
  for (const layers of [[layer, layer], [{ ...layer, eligible: false }], [{ ...layer, state: "MN" }],
    [{ ...layer, geography: { ...layer.geography, parentLevel: "house_district" } }],
    [{ ...layer, election: { ...layer.election, year: 2020 } }]]) {
    assert.deepEqual(await countyDetailLinks(profile, layers, yes), []);
  }
  assert.deepEqual(await countyDetailLinks(profile, [layer], async () => false), []);
  assert.deepEqual(await countyDetailLinks({ ...profile, fips: "27137" }, [layer], yes), []);
});

test("boundary identifiers outrank display names and ambiguous names do not resolve", () => {
  const first = { ...identity, level: "county", jurisdictionName: "Same" };
  const second = { ...first, jurisdictionTag: "county:55133", jurisdictionCode: "55133" };
  const lookup = mapResultIndex([first, second]);
  assert.equal(lookup({ name: "Same" }), undefined);
  assert.equal(lookup({ name: "Alternate label", tag: "county:55025" }), first);
  assert.equal(lookup({ name: "Same", tag: "county:55133" }), second);
  assert.equal(mapResultIndex([first])({ name: "Same", tag: "county:55133" }), undefined);
  assert.equal(mapResultIndex([first])({ name: "Same County" }), first);
  assert.equal(mapResultIndex([first, first])({ name: "Same", tag: "county:55025" }), undefined);
});

test("extended history uses 2012 candidates, preserves gaps and reports non-comparable units", () => {
  const early = { ...identity, electionYear: 2012, sourceLevel: "county", sourceId: "canvass",
    demVotes: 55, repVotes: 40, otherVotes: 5, totalVotes: 100, metrics: {} };
  const input = { ...countyInput,
    historicalRows: [early, { ...early, electionYear: 2020, demVotes: 50, repVotes: 45 },
      { ...early, state: "MN" }, { ...early, sourceLevel: "town" }],
    turnoutRows: [participation(2012, { ballotsCast: 0 }), participation(2012, { level: "town" })],
  };
  assert.deepEqual(buildCountyProfile(input).history.map(row => row.year), [2016, 2020, 2024]);
  const profile = buildCountyProfile(input, "all");
  assert.deepEqual(profile.history.map(row => row.available), [true, false, true, false]);
  assert.deepEqual(profile.history[0].candidateLabels, { dem: "Barack Obama", rep: "Mitt Romney" });
  assert.deepEqual(profile.turnoutHistory.map(row => row.ballotsCast), [0, null, null, null]);
  assert.deepEqual(countyTrends(profile).voteChanges, [{ from: 2012, to: 2020, dem: -5, rep: 5 }]);
  for (const [historicalRows, reason] of [
    [[{ ...early, sourceLevel: "town" }], /not county totals/],
    [[early, early], /Multiple county results/],
    [[{ ...early, jurisdictionTag: null }], /No presidential result/],
  ]) {
    const row = buildCountyProfile({ ...countyInput, historicalRows }, "all").history[0];
    assert.equal(row.available, false);
    assert.match(row.caveats[0], reason);
  }
});

test("county coverage shares publication checks only within a single request and layer", async () => {
  const calls = [];
  const check = publicationForRequest(async layer => {
    calls.push(layer.id);
    if (layer.id === "unverified") throw new Error("offline");
    return true;
  });
  const checked = await Promise.allSettled(["current", "current", "unverified", "unverified"].map(id => check({ id })));
  assert.deepEqual(calls, ["current", "unverified"]);
  assert.deepEqual(checked.map(item => item.status), ["fulfilled", "fulfilled", "rejected", "rejected"]);
  assert.equal(await publicationForRequest(async () => false)({ id: "current" }), false);
});

test("county map coverage checks the election's reviewed level and isolates publication failures", async () => {
  const profile = { state: "NC", fips: "37001", history: [2012, 2016, 2020, 2024].map(year => ({ year, available: year !== 2024 })) };
  const layer = (year, date, level) => ({
    state: "NC", eligible: true, election: { year, date, type: "general", office: "president" },
    geography: { level, parentLevel: "county", boundaryVintage: String(year) },
    delivery: { format: "parent_scoped_geojson" },
  });
  const layers = [layer(2012, "2012-11-06", "vtd"), layer(2016, "2016-11-08", "precinct"),
    layer(2020, "2020-11-03", "precinct"), layer(2024, "2024-11-05", "precinct")];
  const checked = [];
  const coverage = await countyDetailCoverage(profile, layers, async ({ election }) => {
    checked.push(election.year);
    if (election.year === 2016) throw new Error("unavailable");
    return election.year === 2012;
  });
  assert.deepEqual(checked, [2012, 2016, 2020]);
  assert.deepEqual(coverage[0], { year: 2012, label: "VTD", boundaryVintage: "2012",
    href: "/?state=NC&year=2012&tab=map&fips=37001#local-detail" });
  assert.match(coverage[1].reason, /could not be verified/);
  assert.match(coverage[2].reason, /not published/);
  assert.match(coverage[3].reason, /No comparable county/);
  const wrongLevel = [layer(2012, "2012-11-06", "precinct")];
  const noMatch = await countyDetailCoverage(profile, wrongLevel, async () => true);
  assert.ok(noMatch.every(row => row.href === null));
  assert.match(noMatch[0].reason, /No matching reviewed county layer/);
  const alaska = await countyDetailCoverage({ ...profile, state: "AK", fips: "02020" }, [], async () => true);
  assert.match(alaska[0].reason, /reporting parent/);
});
