// Only read fields on the selected result. Document metadata, parser settings,
// county order and source-row counts do not identify this observation.
export function verificationMetrics(value: unknown) {
  const row = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const number = (n: unknown) =>
    (typeof n === "string" || typeof n === "number") && /^[1-9]\d{0,8}$/.test(String(n)) ? String(n) : null;
  const page = number(row.sourcePage ?? row.page);
  const name = row.sourceSheet ?? row.sheet ?? row.sheetName;
  const sheet = typeof name === "string" && /^[\p{L}\p{N} ._&'()-]{1,64}$/u.test(name) ? name.trim() : null;
  const line = number(row.sourceRow ?? row.row);
  const cell = typeof row.cell === "string" && /^[A-Z]{1,3}[1-9]\d{0,6}$/.test(row.cell) ? row.cell : null;
  return {
    ...(row.resultStatus === "candidate_detail_suppressed" && { resultStatus: row.resultStatus }),
    ...(page && { page }), ...(sheet && { sheet }), ...(line && { row: line }), ...(cell && { cell }),
  };
}

export function recordedSourceLocation(value: unknown) {
  const { page, sheet, row: line, cell } = verificationMetrics(value);
  return [
    page && "Page " + page,
    sheet && "Sheet " + sheet,
    line && "Row " + line,
    cell && "Cell " + cell,
  ].filter(Boolean).join(" · ") || undefined;
}
