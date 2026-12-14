import { useEffect, useMemo, useState } from "react";
import { historicalCountySeries } from "@/lib/historical-series";
import type { HistoricalResultRowSummary } from "@/lib/types";

export type HistoricalGraphType = "share" | "margin" | "movement" | "klimek" | "shpilkin";

export function useHistorySelection(historicalRows: HistoricalResultRowSummary[], selectedStateCode: string) {
  const historicalYears = useMemo(
    () => Array.from(new Set(historicalRows.map((row) => row.electionYear))).sort((a, b) => a - b),
    [historicalRows],
  );
  const [enabledHistoricalYears, setEnabledHistoricalYears] = useState(historicalYears);
  const [enabledHistoricalGraphs, setEnabledHistoricalGraphs] = useState<HistoricalGraphType[]>([
    "share",
    "margin",
    "movement",
    "klimek",
    "shpilkin",
  ]);
  useEffect(() => {
    setEnabledHistoricalYears(historicalYears);
  }, [historicalYears.join(" - ")]);

  const { summaries: historicalYearSummaries, chartRows } = useMemo(
    () => historicalCountySeries(historicalRows, selectedStateCode),
    [historicalRows, selectedStateCode],
  );

  const visibleHistoricalYearSet = useMemo(
    () => new Set(enabledHistoricalYears),
    [enabledHistoricalYears],
  );
  const filteredHistoricalSummaries = historicalYearSummaries.filter((summary) => visibleHistoricalYearSet.has(summary.year));
  const filteredHistoricalRows = useMemo(() => historicalRows.filter(row => visibleHistoricalYearSet.has(row.electionYear)),
    [historicalRows, visibleHistoricalYearSet]);
  const chartHistoricalRows = useMemo(() => chartRows.filter(row => visibleHistoricalYearSet.has(row.electionYear)),
    [chartRows, visibleHistoricalYearSet]);
  return {
    historicalYears, enabledHistoricalYears, setEnabledHistoricalYears, visibleHistoricalYearSet,
    enabledHistoricalGraphs, setEnabledHistoricalGraphs, filteredHistoricalSummaries, filteredHistoricalRows,
    chartHistoricalRows,
  };
}

export type Selection = ReturnType<typeof useHistorySelection>;
