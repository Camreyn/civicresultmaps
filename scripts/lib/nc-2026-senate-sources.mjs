import assert from "node:assert/strict";
import { PDFParse } from "pdf-parse";

// Reviewed identities, not a ranking or a position in either file.
export const choices = [
  { id: "1", name: "Michael Dublin", party: "GRE" },
  { id: "2", name: "Michael Whatley", party: "REP" },
  { id: "3", name: "Roy Cooper", party: "DEM" },
  { id: "4", name: "Shannon W. Bray", party: "LIB" },
];
export const columns = ["total", "electionDay", "earlyVoting", "absenteeByMail", "provisional"];

export function checkVector(values) {
  assert(values.length === columns.length && values.every(n => Number.isSafeInteger(n) && n >= 0),
    "Missing or invalid vote count");
  assert.equal(values[0], values.slice(1).reduce((a, b) => a + b, 0), "Voting methods disagree");
  return values;
}

// pdf-parse reads the five numeric cells right-to-left in BOTH pinned
// abstracts. The county file prints the name first; the contest file last.
function readRow(line, statewide) {
  const cells = line.split("\t");
  if (statewide) cells.unshift(cells.pop());
  else {
    const split = cells[0].lastIndexOf(" ");
    cells.splice(0, 1, cells[0].slice(0, split), cells[0].slice(split + 1));
  }
  const name = cells.shift();
  const party = cells.pop();
  const choice = choices.find(c => c.name === name && c.party === party);
  assert(choice, "Unexpected Senate candidate or party: " + name);
  const values = cells.reverse().map(cell => {
    assert.match(cell, /^(?:0|[1-9]\d{0,2}(?:,\d{3})*)$/, "Invalid printed count");
    return Number(cell.replaceAll(",", ""));
  });
  return [choice.id, checkVector(values)];
}

export function parseAbstract(pages, kind) {
  const statewide = kind === "Contest";
  const results = new Map();
  for (const { text, num } of pages) {
    const lines = text.split(/\r?\n/).map(l => l.trim());
    assert(lines.includes("November 03, 2026 General Election Results by " + kind) &&
      lines.includes("Tuesday, November 24, 2026"), "Unexpected canvass edition");
    let key;
    for (const line of lines) {
      const start = statewide ? line.endsWith("\tUS SENATE") : line.includes(" US SENATE ");
      if (start) {
        key = statewide ? "STATE" : line.split(" US SENATE ")[0];
        if (!results.has(key)) results.set(key, new Map());
      }
      if (!key || !line) continue;
      if (line === "NORTH CAROLINA STATE BOARD OF ELECTIONS") break;
      const rows = results.get(key);
      if (line.includes("US HOUSE OF REPRESENTATIVES")) {
        assert.equal(rows.size, choices.length, "Missing Senate choice before House contest");
        key = undefined;
        continue;
      }
      const data = !start ? line : statewide ? line.slice(0, -"\tUS SENATE".length) : line.split(" US SENATE ")[1];
      const [id, values] = readRow(data, statewide);
      assert(!rows.has(id), "Duplicate Senate row: " + key);
      rows.set(id, { values, page: num });
    }
  }
  for (const rows of results.values()) assert.equal(rows.size, choices.length, "Missing Senate choice");
  return results;
}

export async function readAbstract(bytes, kind) {
  const pdf = new PDFParse({ data: bytes });
  try {
    const { pages } = await pdf.getText();
    assert.equal(pages.length, kind === "County" ? 105 : 18, "Unexpected page count");
    return parseAbstract(pages, kind);
  } finally {
    await pdf.destroy();
  }
}

export function parseSubmission(rows, county) {
  const result = new Map();
  const title = "US SENATE (VOTE FOR 1)";
  for (const [index, row] of rows.entries()) {
    if (row.gid !== "1383" && row.lid !== "1383" && !row.cnm.startsWith("US SENATE")) continue;
    assert(row.cid === county.cid && row.gid === "1383" && row.lid === "1383" &&
      row.cnm === title && row.vfr === "1" && row.ogl === "FED" &&
      row.prt === county.ptl && row.ptl === county.ptl, "Unexpected Senate submission: " + county.cnm);
    const choice = choices.find(c => c.name === row.bnm && c.party === row.pty);
    assert(choice && !result.has(choice.id), "Unexpected or duplicate Senate choice");
    const counts = [row.vct, row.evc, row.ovc, row.avc, row.pvc].map(cell => {
      assert.match(cell, /^(0|[1-9]\d*)$/, "Invalid submission count");
      return Number(cell);
    });
    result.set(choice.id, { values: checkVector(counts), row: index });
  }
  assert.equal(result.size, choices.length, "Missing Senate choice");
  return result;
}
