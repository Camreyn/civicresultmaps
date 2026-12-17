import assert from "node:assert/strict";
import XLSX from "xlsx";

const layouts = [
  ["PartyCounty", "Party", 67],
  ["Race", "Race", 67],
  ["PartyRace", "Party and Race", 1224],
  ["PrecinctsByParty", "Precinct by Party", 5626],
  ["PartyDistUSR", "Congressional District", 99, 28],
  ["PartyDistSTS", "Senate District", 99, 40],
  ["PartyDistSTR", "House District", 177, 120],
  ["Circuit", "Judicial Circuit", 67, 20],
];

function readTable(bytes, [suffix, title, expected], primary = false) {
  const book = XLSX.read(bytes, { type: "buffer" });
  const sheet = "RegistrationBy" + suffix;
  assert.deepEqual(book.SheetNames, [sheet]);
  const rows = XLSX.utils.sheet_to_json(book.Sheets[sheet], {
    header: 1, raw: true, blankrows: true, defval: null,
  }).map(row => row.map(value => typeof value === "string" ? value.trim() : value));
  assert.equal(rows[3][0], primary ? "2026 Primary Election" : "2026 General Election");
  assert.equal(rows[4][0], "Active Registered Voters by " + title);
  assert.equal(rows[5][0], primary ? "Book Closing: July 20, 2026" : "Book Closing: October 5, 2026");
  assert.equal(rows[6][0], primary ? "Statistics Generated: July 29, 2026" : "Statistics Generated: October 14, 2026");
  const entries = rows.slice(9).filter(row => row.some(cell => cell !== null && cell !== ""));
  const total = suffix === "PartyRace" ? null : entries.pop();
  if (total) assert.equal(total[0], "Total");
  assert.equal(entries.length, expected, sheet);
  return { header: rows[8], entries, total };
}

function count(n) {
  assert(Number.isSafeInteger(n) && n >= 0, "expected a printed registration count");
  return n;
}

function vector(row, start, width) {
  const values = row.slice(start, start + width + 1).map(count);
  assert.equal(values.length, width + 1);
  assert.equal(values.slice(0, -1).reduce((a, b) => a + b, 0), values.at(-1), "registration row total");
  return values;
}

function sum(rows) {
  assert(rows.length > 0, "missing registration rows");
  return rows[0].map((_, i) => rows.reduce((a, row) => a + row[i], 0));
}

function labels(header, size, offset = 1) {
  const names = header.slice(offset, offset + size);
  assert(names.every(Boolean) && new Set(names).size === size, "invalid categories");
  assert.equal(header[offset + size].toUpperCase(), "TOTAL");
  return names;
}

function countyVectors({ entries, total }, width, roster) {
  const byCounty = new Map();
  for (const row of entries) {
    const name = row[0];
    assert(roster.has(name) && !byCounty.has(name), "unexpected/duplicate county " + name);
    byCounty.set(name, vector(row, 1, width));
  }
  assert.equal(byCounty.size, roster.size);
  assert.deepEqual(sum([...byCounty.values()]), vector(total, 1, width), "county table footer");
  return byCounty;
}

// Check both margins of the party-by-race cross-tab, not just its grand total.
function checkCrossTab(table, parties, races, party, race) {
  assert.deepEqual(labels(table.header, races.length, 2), races);
  const margins = new Map([...party.keys()].map(name => [name, []]));
  for (const [index, label] of parties.entries()) {
    const group = table.entries.filter(row => row[0].replace(" & ", " and ") === label.replace(" & ", " and "));
    const footer = group.pop();
    assert.equal(footer?.[1], "Total", label);
    const countyRows = new Map();
    for (const row of group) {
      const name = row[1];
      assert(party.has(name) && !countyRows.has(name), "unexpected/duplicate party-county");
      const values = vector(row, 2, races.length);
      assert.equal(values.at(-1), party.get(name)[index], label + " " + name);
      countyRows.set(name, values);
      margins.get(name).push(values);
    }
    assert.equal(countyRows.size, party.size);
    assert.deepEqual(sum([...countyRows.values()]), vector(footer, 2, races.length), label);
  }
  for (const [name, rows] of margins) assert.deepEqual(sum(rows), race.get(name), name);
}

export function compareRollup(table, layout, parties, party, precinctCounts) {
  const [suffix, title, , districts] = layout;
  const precinct = suffix === "PrecinctsByParty";
  const legislative = suffix === "PartyDistSTS" || suffix === "PartyDistSTR";
  assert.equal(table.header[1].replace(/ +/g, " "), precinct ? "Precinct Number" : "Jurisdiction Number");
  const columns = labels(table.header, parties.length, 2);
  // The House workbook shortens this one heading.
  if (suffix === "PartyDistSTR" && columns[2] === "America First Party") columns[2] += " of Florida";
  assert.deepEqual(columns, parties, title);
  const groups = new Map([...party.keys()].map(name => [name, new Map()]));
  const units = new Set();
  for (const row of table.entries) {
    const [name, unit] = row;
    const group = groups.get(name);
    assert(group && unit != null && unit !== "" && !group.has(String(unit)), "invalid county/unit");
    if (!precinct) {
      assert(count(unit) >= 1 && unit <= districts, title);
      units.add(unit);
    }
    group.set(String(unit), vector(row, 2, parties.length));
  }
  if (!precinct) assert.equal(units.size, districts, title);
  const differences = [];
  const countySums = [];
  for (const [name, group] of groups) {
    if (precinct) assert.equal(group.size, precinctCounts.get(name), name + " precincts");
    const values = sum([...group.values()]);
    countySums.push(values);
    const delta = values.map((n, i) => n - party.get(name)[i]);
    if (delta.some(Boolean)) {
      assert(legislative, title + " does not match county registration: " + name);
      differences.push({ county: name, difference: delta.pop(), byParty: Object.fromEntries(
        parties.map((label, i) => [label, delta[i]]).filter(([, n]) => n !== 0),
      ) });
    }
  }
  const totals = sum(countySums);
  assert.deepEqual(totals, vector(table.total, 2, parties.length), title + " footer");
  return { title, rows: table.entries.length, total: totals.at(-1), differences };
}

export function registration(data, roster) {
  const tables = layouts.map((layout, i) => readTable(data["reg" + (i + 1) + ".xlsx"], layout));
  const [byParty, byRace, cross] = tables;
  const parties = labels(byParty.header, 18);
  const races = labels(byRace.header, 8);
  const party = countyVectors(byParty, parties.length, roster);
  const race = countyVectors(byRace, races.length, roster);
  checkCrossTab(cross, parties, races, party, race);
  const precinctCounts = new Map(byParty.entries.map(row => [row[0], count(row[20])]));
  const rollups = tables.slice(3, 7).map((table, i) =>
    compareRollup(table, layouts[i + 3], parties, party, precinctCounts));
  const circuit = tables[7];
  assert.deepEqual(circuit.header.slice(1, 5), ["Circuit Number", "County Name", "County Code", "Registration"]);
  const counties = new Map();
  const circuits = new Set();
  for (const [, number, name, code, registered, precincts] of circuit.entries) {
    assert(count(number) >= 1 && number <= 20 && /^[A-Z]{3}$/.test(code));
    circuits.add(number);
    assert(!counties.has(name) && roster.has(name), "unexpected circuit county " + name);
    assert.equal(count(registered), party.get(name).at(-1), name);
    assert.equal(count(precincts), precinctCounts.get(name), name);
    counties.set(name, { name, geoid: roster.get(name), code, registered });
  }
  assert.equal(circuits.size, 20);
  assert.equal(new Set([...counties.values()].map(row => row.code)).size, roster.size);
  assert.equal(count(circuit.total[4]), byParty.total[19]);
  const parts = tables[4].entries.map((row, index) => ({
    name: row[0], district: row[1], registered: row[20], sourceRow: index + 10,
  }));
  return { counties, rollups, registered: circuit.total[4], parts };
}

// Scope this comparison to within each reporting date. County and district
// sheets are aggregates, not a way to identify individual registrations.
export function districtSnapshot(data, roster, primary) {
  const prefix = primary ? "primary" : "reg";
  const [base, ...districts] = [1, 5, 6, 7].map(i =>
    readTable(data[prefix + i + ".xlsx"], layouts[i - 1], primary));
  const parties = labels(base.header, 18);
  const party = countyVectors(base, parties.length, roster);
  const [congress, senate, house] = districts.map((table, i) =>
    compareRollup(table, layouts[i + 4], parties, party));
  assert.deepEqual(senate.differences, house.differences, "legislative differences diverge");
  const registered = base.total[19];
  const difference = senate.total - registered;
  assert.equal(house.total - registered, difference);
  assert.equal(senate.differences.reduce((n, row) => n + row.difference, 0), difference);
  return {
    bookClosing: primary ? "2026-07-20" : "2026-10-05", registered, congress: congress.total,
    senate: senate.total, house: house.total, difference,
    differences: senate.differences.map(row => ({
      ...row, registered: party.get(row.county).at(-1),
      legislative: party.get(row.county).at(-1) + row.difference,
    })),
  };
}
