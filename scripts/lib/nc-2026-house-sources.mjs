import assert from "node:assert/strict";
import { readRow, submissionVector } from "./nc-2026-common.mjs";

// Explicit crosswalk for the November 3 general election, not state House
// seat numbers. Preserve leading zeros and both unpartied CD02 choices.
export const offices = {
  "01": "1369", "02": "1370", "03": "1371", "04": "1372", "05": "1373", "06": "1374", "07": "1375",
  "08": "1376", "09": "1377", "10": "1378", "11": "1379", "12": "1380", "13": "1381", "14": "1382",
};
export const districts = Object.keys(offices).sort();
const writeIns = ["Brian McGinnis (Write-In)", "Write-In (Miscellaneous)"];

function add(rows, district, entry) {
  const { name, party } = entry;
  if (writeIns.includes(name)) assert(district === "02" && party === "", "Unexpected write-in scope");
  else assert(name && !/write-in/i.test(name) && /^(DEM|REP|LIB|GRE)$/.test(party), "Unknown House choice");
  // Use a stable display-safe ID; keep exact spelling and party for reconciliation.
  const id = (party + " " + name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  assert(!rows.has(id), "Duplicate House choice in district " + district);
  rows.set(id, entry);
}

export function parseSubmission(rows, county) {
  const groups = new Map();
  const ids = Object.values(offices);
  for (const [row, r] of rows.entries()) {
    if (!ids.includes(r.gid) && !ids.includes(r.lid) && !r.cnm.startsWith("US HOUSE")) continue;
    const district = /^US HOUSE OF REPRESENTATIVES DISTRICT (\d\d) \(VOTE FOR 1\)$/.exec(r.cnm)?.[1];
    assert(district && offices[district] && r.gid === offices[district] && r.lid === r.gid &&
      r.cid === county.cid && r.vfr === "1" && r.ogl === "FED", "Unexpected House contest or jurisdiction");
    // A split county's reporting denominator belongs to this district only.
    assert(/^[1-9]\d*$/.test(r.ptl) && r.prt === r.ptl && Number(r.ptl) <= Number(county.ptl),
      "Incomplete House submission");
    if (!groups.has(district)) groups.set(district, new Map());
    const group = groups.get(district);
    if (group.size) assert.equal(group.values().next().value.reporting, r.ptl, "Reporting coverage changed");
    add(group, district, { name: r.bnm, party: r.pty, values: submissionVector(r), row, reporting: r.ptl });
  }
  return groups;
}

// Both abstracts repeat the county/contest on continuation pages. A House
// district starts a new group even when the county column is blank.
export function parseAbstract(pages, kind) {
  const byCounty = kind === "County";
  const groups = new Map();
  for (const { num, text } of pages) {
    const lines = text.split(/\r?\n/).map(line => line.trim());
    assert(lines.includes("November 03, 2026 General Election Results by " + kind) &&
      lines.includes("Tuesday, November 24, 2026"), "Unexpected canvass edition");
    let county, district;
    for (const line of lines) {
      if (!line) continue;
      if (line === "NORTH CAROLINA STATE BOARD OF ELECTIONS") break;
      const start = byCounty
        ? /^(?:(.+?) )?US HOUSE OF REPRESENTATIVES DISTRICT (\d\d) (.+)$/.exec(line)
        : /^(.+)\tUS HOUSE OF REPRESENTATIVES DISTRICT (\d\d)$/.exec(line);
      let data = line;
      if (start) {
        district = start[2];
        assert(offices[district], "Unexpected House district: " + district);
        if (byCounty) county = start[1] ?? county;
        assert(!byCounty || county, "Missing county on House row");
        data = byCounty ? start[3] : start[1];
      } else {
        assert(!line.includes("US HOUSE OF REPRESENTATIVES"), "Malformed House heading");
        const senate = /^(.+?) US SENATE /.exec(line);
        if (senate) county = senate[1];
        if (senate || line.includes("NC SUPREME COURT ASSOCIATE JUSTICE")) district = undefined;
        if (!district) continue;
      }
      if (!groups.has(district)) groups.set(district, new Map());
      const units = groups.get(district);
      const key = byCounty ? county.toUpperCase() : "DISTRICT";
      if (!units.has(key)) units.set(key, new Map());
      add(units.get(key), district, { ...readRow(data, !byCounty), page: num });
    }
  }
  return groups;
}
