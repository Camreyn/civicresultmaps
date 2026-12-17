import assert from "node:assert/strict";

// Match the export's separate name fields to the full Election Watch labels.
// For a ticket CanNameFirst / CanNameLast are the two surnames, not one name.
function contest(id, code, title, page, choices) {
  return {
    id, code, title, page,
    choices: choices.map(([party, first, middle, last, label]) => ({
      party, first, middle, last,
      label: label ?? [first, middle, last].filter(Boolean).join(" "),
    })),
  };
}

function amendment(id, title) {
  return contest(id, "AMD", title, "amendments", [
    ["NOP", "", "", "Yes for Approval"], ["NOP", "", "", "No for Rejection"],
  ]);
}

export const contests = [
  contest("120000", "USS", "United States Senator", "federal", [
    ["REP", "Ashley", "", "Moody"],
    ["DEM", "Angie", "", "Nixon"],
    ["NPA", "Neil", "J.", "Gillespie"],
  ]),
  contest("160000", "GOV", "Governor and Lieutenant Governor", "state", [
    ["REP", "Donalds", "/", "Avila", "Byron Donalds and Bryan Avila"],
    ["DEM", "Jolly", "/", "Graham", "David Jolly and Gwen Graham"],
    ["LPF", "Jewett", "/", "Skelly", "Scott Eckhard Jewett and Nicole Skelly"],
    ["NPA", "Burkett", "/", "Coto", "Charles Burkett and Ruben A. Coto"],
    ["NPA", "Russo", "/", "Rodriguez", "Frank J. Russo and Rachel Rodriguez"],
    ["NPA", "Dimanche", "/", "Rojas", 'Moliere "Moe" Dimanche and Benjiman Rojas'],
    ["NPA", "Abrams", "/", "Van Vactor", "Dean Ocean Abrams and Joe Van Vactor"],
    ["NPA", "Datto", "/", "Santana", 'Jeffrey Peter "Dr. Jeff" Datto and Juan Santana'],
    ["WRI", "Anderson", "/", "Nokovich", "Kathy Anderson and Daniel Nokovich"],
    ["WRI", "Morris", "/", "Alaways", "Erik Morris and LeRoy Alaways"],
  ]),
  contest("160200", "ATG", "Attorney General", "state", [
    ["REP", "James", "", "Uthmeier"], ["DEM", "Jose", "Javier", "Rodriguez"],
  ]),
  contest("160500", "CFO", "Chief Financial Officer", "state", [
    ["REP", "Blaise", "", "Ingoglia"], ["DEM", "Annette", "", "Taddeo"],
  ]),
  contest("160800", "AGR", "Commissioner of Agriculture", "state", [
    ["REP", "Wilton", "", "Simpson"], ["DEM", "Joey", "", "Mendoza Atkins"],
    ["WRI", "Kyle", '"KC"', "Gibson"],
  ]),
  contest("500001", "SCJ", "Shall Justice Carlos G. Muñiz be retained in Office?", "judicial", [
    ["NOP", "", "", "Yes"], ["NOP", "", "", "No"],
  ]),
  amendment("900001", "Budget Stabilization Fund"),
  amendment("900002", "Exemption of Tangible Personal Property on Agricultural Land From Taxation"),
  amendment("900003", "Increased Homestead Exemption; Lower Cap On Increases In Non-Homestead Property Assessments"),
];

export const exportHeader = "ElectionDate PartyCode PartyName RaceCode RaceName CountyCode CountyName " +
  "Juris1num Juris2num Precincts PrecinctsReporting CanNameLast CanNameFirst CanNameMiddle CanVotes";

const otherCodes = new Set(["USR", "STS", "STR", "DCA", "CTJ", "ECW", "PLB", "SEB", "TOL"]);
const countyName = name => name === "Desoto" ? "DeSoto" : name;
const sum = values => values.reduce((a, b) => a + b, 0);

export function exportRows(text) {
  const [header, ...lines] = text.replace(/\r?\n$/, "").split(/\r?\n/);
  assert.equal(header, exportHeader.replaceAll(" ", "\t"));
  return lines.map((line, index) => {
    const fields = line.split("\t").map(value => value.trim());
    const where = "votes.txt line " + (index + 2);
    assert.equal(fields.length, 15, where);
    const [date, party, , code, title, countyCode, raw, district, group, , , last, first, middle, value] = fields;
    assert.equal(date, "11/03/2026", where);
    return { where, line: index + 2, party, code, title, countyCode, name: countyName(raw), district, group,
      last, first, middle, value };
  });
}

export function parseVotes(text, counties, races = contests) {
  const lines = exportRows(text);
  const results = new Map(races.map(({ id }) => [id, new Map()]));
  for (const { where, line, code, title, party, countyCode, name, district, group, last, first, middle, value } of lines) {
    if (otherCodes.has(code)) continue;
    const race = races.find(item => item.code === code && item.title === title);
    assert(race && !district && group === (code === "SCJ" ? "1" : ""), where + ": contest");
    assert.equal(counties.get(name)?.code, countyCode, where + ": county");
    const choice = race.choices.findIndex(c =>
      c.party === party && c.last === last && c.first === first && c.middle === middle);
    assert(choice >= 0, where + ": choice");
    assert(/^\d+$/.test(value) && Number.isSafeInteger(Number(value)), where + ": invalid votes");
    const rows = results.get(race.id);
    if (!rows.has(name)) rows.set(name, new Map());
    assert(!rows.get(name).has(choice), where + ": duplicate choice");
    rows.get(name).set(choice, { votes: Number(value), line });
  }
  for (const race of races) {
    const rows = results.get(race.id);
    for (const name of counties.keys()) {
      assert.equal(rows.get(name)?.size, race.choices.length, race.title + ": incomplete " + name);
    }
  }
  return { results, rowCount: lines.length };
}

// Only for the fingerprinted Election Watch tables, not arbitrary HTML.
function plain(html) {
  return html.replace(/<[^>]*>/g, " ").replaceAll("&nbsp;", " ").replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'").replaceAll("&#241;", "ñ").replace(/\s+/g, " ").trim();
}

function officialPage(bytes) {
  const html = bytes.toString("utf8");
  assert(plain(html).includes("2026 General Election November 3, 2026 Official Election Results"),
    "unexpected Election Watch event or status");
  return html;
}

export function tableRows(html) {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
    [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => plain(cell)));
}

function integer(text) {
  assert(/^(?:0|[1-9]\d{0,2}(?:,\d{3})*)$/.test(text), "invalid printed count: " + text);
  const value = Number(text.replaceAll(",", ""));
  assert(Number.isSafeInteger(value));
  return value;
}

function countyTable(html, counties, header, totalLabel) {
  const [columns, ...rows] = tableRows(html);
  assert.deepEqual(columns.slice(0, header.length), header);
  const footer = rows.pop();
  assert.equal(footer[0], totalLabel);
  const byCounty = new Map();
  for (const [raw, ...values] of rows) {
    const name = countyName(raw);
    assert(counties.has(name) && !byCounty.has(name), "unknown or duplicate county " + raw);
    assert.equal(values.length, columns.length - 1, name);
    byCounty.set(name, values);
  }
  assert.equal(byCounty.size, counties.size, "incomplete county table");
  return { byCounty, footer: footer.slice(1) };
}

function turnoutRow([voted, denominator, percentage]) {
  const turnout = integer(voted);
  const eligible = integer(denominator);
  assert(eligible > 0 && turnout <= eligible, "invalid turnout");
  assert(/^\d{1,3}(\.\d{1,2})?%$/.test(percentage));
  assert.equal(Number(percentage.slice(0, -1)), Math.round(turnout * 10000 / eligible) / 100,
    "turnout percentage");
  return { turnout, eligible, percentage };
}

export function compareTurnout(bytes, counties) {
  const { byCounty, footer } = countyTable(officialPage(bytes), counties, [
    "County SOE Website", "Voter Turnout", "Eligible Active Registered Voters", "Turnout Percentage",
  ], "TOTAL");
  const total = turnoutRow(footer);
  const rows = [...counties.values()].map(county => {
    const row = turnoutRow(byCounty.get(county.name));
    assert.equal(row.eligible, county.registered, county.name + " book closing vs eligible");
    return { ...county, ...row };
  });
  for (const key of ["turnout", "eligible"]) assert.equal(sum(rows.map(row => row[key])), total[key], key);
  return { total, rows };
}

function checkSummary(html, race, totals) {
  const sections = html.split('href="/ContestResultsByCounty/' + race.id + '"');
  assert.equal(sections.length, 2, race.title + " summary link");
  const table = sections[1].split("</table>")[0];
  const [header, ...rows] = tableRows(table);
  assert.deepEqual(rows.pop(), [""], "expected a blank spacer after the total");
  assert.equal(header[2], "Votes Received");
  for (const [i, { party, label }] of race.choices.entries()) {
    const [name, affiliation, value] = rows[i];
    assert.equal(name, label);
    assert.equal(affiliation, party === "NOP" ? "" : party);
    assert.equal(integer(value), totals[i], label + " summary");
  }
  assert.equal(rows.length, totals.length + 2);
  assert.equal(rows.at(-2)[0], race.sourceNote ?? "", race.title + " status note");
  assert.equal(rows.at(-1)[0], "Total " + sum(totals).toLocaleString("en-US"), race.title);
}

export function compareContest(data, race, votes, counties, turnout) {
  const { id, code, title, choices } = race;
  const html = officialPage(data[id + ".html"]);
  const heading = plain(html.split("<table")[0]).split("Contest Results by County").at(-1);
  const expected = code === "AMD" ? "Amendment No. " + id.at(-1) + " " + title : title;
  assert(heading.includes(expected + " "), "wrong contest: " + title);
  const labels = choices.map(({ label, party }) => party === "NOP" ? label : label + " (" + party + ")");
  const { byCounty, footer } = countyTable(html, counties, ["County", ...labels], "Total:");
  const totals = labels.map(() => 0);
  const rows = turnout.rows.map(({ name, turnout: voted }) => {
    const counts = byCounty.get(name).map(integer);
    const entries = choices.map((_, i) => votes.get(name).get(i));
    assert.deepEqual(counts, entries.map(entry => entry.votes), title + ": " + name);
    counts.forEach((count, i) => { totals[i] += count; });
    const total = sum(counts);
    assert(total <= voted, title + " exceeds turnout in " + name);
    const row = { name, counts, exportLines: entries.map(entry => entry.line), total };
    // Whole-county turnout is only an upper bound for a congressional county part.
    if (code !== "USR") row.turnoutLessVotes = voted - total;
    return row;
  });
  assert.deepEqual(totals, footer.map(integer), title + " column totals");
  checkSummary(officialPage(data[race.page + ".html"]), race, totals);
  return { id, code, title, labels, totals, total: sum(totals), rows };
}
