import type { ImportRunSummary } from "@/lib/types";

export function formatCapability(key: string) {
  return key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
}

export function statusLabel(value: boolean | undefined) {
  return value ? "Available" : "Pending";
}

export function pct(value: number, total: number) {
  return total > 0 ? `${((value / total) * 100).toFixed(2)}%` : "0.00%";
}

export function summaryValue(value: unknown) {
  if (typeof value === "number") {
    return value.toLocaleString();
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "boolean") {
    return value ? "yes" : "no";
  }

  return "";
}

export function hasNativeImport(importRuns: ImportRunSummary[]) {
  return importRuns.some((run) => run.parser.toLowerCase().includes("native"));
}

export function hasLegacyImport(importRuns: ImportRunSummary[]) {
  return importRuns.some((run) => run.parser.toLowerCase().includes("legacy"));
}

export function summaryWarnings(summary: Record<string, unknown> | null | undefined) {
  if (!summary) {
    return [];
  }

  return Object.entries(summary)
    .filter(([key, value]) => key.toLowerCase().includes("warning") && typeof value === "string" && value.trim())
    .map(([, value]) => String(value));
}

export function dateLabel(value: string | null) {
  if (!value) {
    return "Not finished";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function normalizePct(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }

  return value;
}
