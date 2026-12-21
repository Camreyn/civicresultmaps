import assert from "node:assert/strict";
import { PDFParse } from "pdf-parse";

// Page numbers are physical, one-based. Do not include "Old Congressional"
// pages or mix this separately dated observation into state book closing.
const groups = {
  county: [1, "Miami-Dade County", [null]],
  congressional: [43, "Congressional", [24, 25, 26, 27, 28]],
  house: [154, "House", [104, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120]],
  senate: [226, "Senatorial", [34, 36, 37, 38, 39, 40]],
};

export function countyPage(text, page, title, district) {
  const clean = text.replace(/\s+/g, " ").trim();
  assert(clean.includes("11/2/2026 Supervisor of Elections Miami-Dade County, FL"));
  assert(clean.includes("District Demographic Analysis") && clean.includes("Dems Reps NPA Other"));
  if (district) {
    const label = clean.match(/\b(\d+)(?:st|nd|rd|th) (Congressional|House|Senatorial) District\b/);
    assert.equal(label?.[2], title, "district type on page " + page);
    assert.equal(Number(label[1]), district, "district on page " + page);
  } else assert(clean.includes("Miami-Dade County Dems Reps NPA Other"));
  const footer = clean.match(/\*\*TOTAL\*\* ([\d, ]+) Page (\d+)$/);
  assert.equal(Number(footer?.[2]), page, "registration footer");
  const values = footer[1].split(" ").map(value => {
    assert(/^(0|[1-9]\d{0,2}(,\d{3})*)$/.test(value));
    return Number(value.replaceAll(",", ""));
  });
  assert.equal(values.length, 5);
  assert.equal(values[0], values.slice(1).reduce((a, b) => a + b, 0), "party columns");
  return values;
}

export async function miamiSnapshot(bytes) {
  const pdf = new PDFParse({ data: bytes });
  const totals = {};
  const pages = {};
  try {
    const partial = Object.values(groups).flatMap(([start, , ids]) => ids.map((_, i) => start + i));
    const result = await pdf.getText({ partial });
    assert.equal(result.total, 237);
    for (const [key, [start, title, ids]] of Object.entries(groups)) {
      const values = ids.map((id, i) => countyPage(
        result.pages.find(p => p.num === start + i).text, start + i, title, id));
      totals[key] = values[0].map((_, i) => values.reduce((n, row) => n + row[i], 0));
      pages[key] = [start, start + ids.length - 1];
    }
  } finally {
    await pdf.destroy();
  }
  assert.deepEqual(totals.congressional, totals.county);
  assert.deepEqual(totals.house, totals.senate);
  return {
    reportDate: "2026-11-02", pages, columns: ["total", "DEM", "REP", "NPA", "other"], totals,
    difference: totals.house[0] - totals.county[0],
  };
}
