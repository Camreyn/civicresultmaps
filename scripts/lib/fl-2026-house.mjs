import assert from "node:assert/strict";
import { compareContest, exportRows, tableRows } from "./fl-2026-statewide.mjs";

const title = district => "Representative in Congress, District " + district;
const contestId = district => String(140000 + district * 10);

// Election Watch omits a ballot contest for FL-10. Absence alone is not a disposition.
export function candidateRoster(html) {
  assert(html.includes("Candidate Listing for 2026 General Election"));
  const sections = html.split('<table class="results"');
  assert.equal(sections.length, 2);
  assert.match(sections[0], /United States Representative\s*<\/b>/i);
  const [header, ...rows] = tableRows(sections[1].split("</table>")[0]);
  assert.deepEqual(header, ["District", "Candidate", "Status", "Primary", "General"]);
  const position = rows.findIndex(row => row[0] === "10");
  assert.equal(rows.filter(row => row[0] === "10").length, 1);
  assert.deepEqual(rows[position], [
    "10", "Frost , Maxwell Alejandro (DEM) *Incumbent", "Elected", "Unopposed", "Unopposed",
  ]);
  // Following candidates in the same district have an empty first cell.
  assert.equal(rows[position + 1]?.[0], "11");
  assert.equal(rows.filter(row => row[4] === "Unopposed").length, 1);
  const byDistrict = new Map();
  let district;
  for (const [number, name, , , general] of rows) {
    if (number) {
      district = Number(number);
      assert(district >= 1 && district <= 28 && !byDistrict.has(district));
      byDistrict.set(district, new Map());
    }
    // The list includes people eliminated in the primary with no general result.
    if (!general || district === 10) continue;
    assert(["Won", "Eliminated"].includes(general), "unknown general election disposition");
    const match = name.match(/^(.+) , (.+) (\([A-Z]{3}\))(?: \*Incumbent)?$/);
    assert(match, "unrecognized general candidate " + name);
    const label = match[2] + " " + match[1] + " " + match[3];
    assert(!byDistrict.get(district).has(label), "duplicate listed candidate");
    byDistrict.get(district).set(label, general);
  }
  assert.equal(byDistrict.size, 28);
  return { byDistrict, unopposed: { district: 10, title: title(10), disposition: "elected_unopposed",
    candidate: "Maxwell Alejandro Frost", party: "DEM", total: null, source: "candidates.html" } };
}

function choiceLabel({ first, middle, last, party }, district) {
  const name = [first, middle, last].filter(Boolean).join(" ");
  assert(name && party, "empty House name or party");
  if (district === 14 && party === "WRI" && name === "Salomon Hernandez") return name + " Sr.";
  if (district === 24 && party === "DEM" && name === "Oliver G. Gilbert") return name + " III";
  return name;
}

export function parseHouse(text, counties, parts) {
  const districts = new Map();
  for (const { name, district } of parts) {
    assert(counties.has(name) && Number.isInteger(district) && district >= 1 && district <= 28);
    if (!districts.has(district)) districts.set(district, new Map());
    const group = districts.get(district);
    assert(!group.has(name), "duplicate congressional county part");
    group.set(name, new Map());
  }

  const rows = exportRows(text);
  for (const row of rows) {
    if (row.code !== "USR") continue;
    const { name, countyCode, where, value, line, party } = row;
    const district = Number(row.district);
    assert(/^\d{3}$/.test(row.district) && row.title === title(district) && !row.group, where + ": district");
    assert.notEqual(district, 10, "unexpected vote row for unopposed FL-10");
    const choices = districts.get(district)?.get(name);
    assert(choices && counties.get(name).code === countyCode, where + ": wrong congressional county part");
    assert(/^\d+$/.test(value) && Number.isSafeInteger(Number(value)), where + ": invalid votes");
    const label = choiceLabel(row, district);
    const key = label + " (" + party + ")";
    assert(!choices.has(key), where + ": duplicate choice");
    choices.set(key, { label, party, votes: Number(value), line });
  }
  return { districts, rowCount: rows.length };
}

export function compareHouse(data, counties, parts, turnout) {
  const { unopposed, byDistrict } = candidateRoster(data["candidates.html"].toString("latin1"));
  const { districts, rowCount } = parseHouse(data["votes.txt"].toString("utf8"), counties, parts);
  assert.equal(districts.size, 28);
  assert.deepEqual([...districts.get(10).keys()], ["Orange"]);
  const roster = new Map(parts.map(part => [part.district + ":" + part.name, part.sourceRow]));
  unopposed.countyPart = { name: "Orange", geoid: counties.get("Orange").geoid,
    registrationRow: roster.get("10:Orange") };
  const summary = data["federal.html"].toString("utf8");
  const linked = [...summary.matchAll(/href="\/ContestResultsByCounty\/(14\d{4})"/g)].map(m => m[1]);
  const comparisons = [];
  const used = new Map(turnout.rows.map(row => [row.name, 0]));
  for (const [district, group] of districts) {
    if (district === 10) continue;
    // First county defines the export order. The detail header and district
    // summary must independently contain exactly those names and parties.
    const first = group.values().next().value;
    assert(first.size > 1, title(district) + ": missing choices");
    const choices = [...first.values()].map(({ label, party }) => ({ label, party }));
    const votes = new Map();
    for (const [name, entries] of group) {
      assert.equal(entries.size, first.size, name + ": incomplete district");
      const ordered = new Map();
      for (const [i, key] of [...first.keys()].entries()) {
        assert(entries.has(key), name + ": missing " + key);
        ordered.set(i, entries.get(key));
      }
      votes.set(name, ordered);
    }
    const race = { id: contestId(district), code: "USR", title: title(district), page: "federal", choices };
    if (district === 27) race.sourceNote = "Machine Recount Completed";
    const rows = turnout.rows.filter(row => group.has(row.name));
    assert.equal(rows.length, group.size);
    const result = compareContest(data, race, votes, group, { rows });
    const listed = byDistrict.get(district);
    assert.deepEqual([...listed.keys()].sort(), [...result.labels].sort(), race.title + ": general candidates");
    const max = Math.max(...result.totals);
    assert.equal(result.totals.filter(n => n === max).length, 1, race.title + ": tied result");
    for (const [i, label] of result.labels.entries()) {
      assert.equal(listed.get(label), result.totals[i] === max ? "Won" : "Eliminated", label + ": disposition");
    }
    result.listedWinner = result.labels[result.totals.indexOf(max)];
    for (const row of result.rows) {
      used.set(row.name, used.get(row.name) + row.total);
      row.geoid = counties.get(row.name).geoid;
      row.registrationRow = roster.get(district + ":" + row.name);
    }
    comparisons.push({ district, sourceNote: race.sourceNote ?? null, ...result });
  }
  assert.deepEqual(linked.sort(), comparisons.map(row => row.id).sort(), "House summary roster");
  for (const row of turnout.rows) {
    assert(used.get(row.name) <= row.turnout, "combined House votes exceed county turnout: " + row.name);
  }
  return { comparisons, unopposed, rowCount };
}
