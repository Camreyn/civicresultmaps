import type { AnalysisIndicator, ResultRow, ReviewRowSummary } from "@/lib/types";
import { isDemocraticWinner, isRepublicanWinner } from "./table-model.ts";

function metricNumber(metrics: Record<string, unknown>, key: string) {
  const value = metrics[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function voteShareFallbackBenefit(row: ResultRow | undefined, hasVoteShareReviewRows: boolean) {
  if (!row || !hasVoteShareReviewRows || (!isDemocraticWinner(row.winner) && !isRepublicanWinner(row.winner))) {
    return null;
  }

  return {
    label: `${row.winner} share`,
    title:
      "Vote-share-only advisory screen. Local review rows are loaded for this jurisdiction, but no stronger directional advisory indicator was generated. This label follows the certified local presidential winner and does not infer candidate benefit.",
  };
}

export function reviewRowIsVoteShareOnly(row: ReviewRowSummary) {
  const coverageMode = row.metrics && typeof row.metrics.coverageMode === "string" ? row.metrics.coverageMode : "";
  return (
    coverageMode === "voteShareOnly" ||
    ((row.demShare ?? row.harrisShare) !== null &&
      (row.repShare ?? row.trumpShare) !== null &&
      (row.demDropoff === null || row.demDropoff === 0) &&
      (row.repDropoff === null || row.repDropoff === 0))
  );
}

function metricString(metrics: Record<string, unknown>, key: string) {
  const value = metrics[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function shortCandidateName(value: string | null, fallback: string) {
  const source = (value ?? fallback).replace(/\([^)]*\)/g, "").trim();
  const commaName = source.split(",")[0]?.trim();
  const parts = (commaName || source).split(/\s+/).filter(Boolean);
  const label = parts[parts.length - 1] ?? fallback;
  return label.length > 1 ? `${label[0].toUpperCase()}${label.slice(1).toLowerCase()}` : label;
}

export function possibleFlagBenefit(indicators: AnalysisIndicator[], row?: ResultRow, hasVoteShareReviewRows = false) {
  if (!indicators.length) {
    return voteShareFallbackBenefit(row, hasVoteShareReviewRows) ?? { label: "-", title: "No advisory indicators are loaded for this jurisdiction." };
  }

  const demCandidate = shortCandidateName(
    indicators.map((indicator) => metricString(indicator.metrics, "demCandidate")).find(Boolean) ?? null,
    "Harris",
  );
  const repCandidate = shortCandidateName(
    indicators.map((indicator) => metricString(indicator.metrics, "repCandidate")).find(Boolean) ?? null,
    "Trump",
  );
  let demSignals = 0;
  let repSignals = 0;
  let demShareSignals = 0;
  let repShareSignals = 0;
  const evidence: string[] = [];
  const shareEvidence: string[] = [];
  const coverageModes = new Set<string>();
  let lowConfidenceDirectional = false;
  let lowConfidenceReason = "";

  for (const indicator of indicators) {
    const coverageMode = indicator.metrics.comparisonCoverageMode;
    if (typeof coverageMode === "string" && coverageMode) {
      coverageModes.add(coverageMode);
    }
    if (indicator.metrics.directionalScreenConfidence === "low") {
      lowConfidenceDirectional = true;
      const reason = indicator.metrics.directionalScreenReason;
      if (!lowConfidenceReason && typeof reason === "string") {
        lowConfidenceReason = reason;
      }
    }

    const demAverageDropoff = metricNumber(indicator.metrics, "demAverageDropoff");
    const repAverageDropoff = metricNumber(indicator.metrics, "repAverageDropoff");
    if (indicator.type.includes("down_ballot")) {
      if (demAverageDropoff !== null && demAverageDropoff !== 0) {
        const points = Math.abs(demAverageDropoff);
        if (demAverageDropoff > 0) {
          demSignals += points;
        } else {
          repSignals += points;
        }
        evidence.push(`DEM presidential-vs-comparison gap ${demAverageDropoff.toFixed(2)} points`);
      }

      if (repAverageDropoff !== null && repAverageDropoff !== 0) {
        const points = Math.abs(repAverageDropoff);
        if (repAverageDropoff > 0) {
          repSignals += points;
        } else {
          demSignals += points;
        }
        evidence.push(`REP presidential-vs-comparison gap ${repAverageDropoff.toFixed(2)} points`);
      }
    }

    if (indicator.type === "vote_share_pattern") {
      const demCorrelation = metricNumber(indicator.metrics, "demCorrelation")
        ?? metricNumber(indicator.metrics, "harrisCorrelation");
      const repCorrelation = metricNumber(indicator.metrics, "repCorrelation")
        ?? metricNumber(indicator.metrics, "trumpCorrelation");
      if (demCorrelation !== null) {
        demShareSignals += Math.max(0, demCorrelation);
        shareEvidence.push(`${demCandidate} share r=${demCorrelation.toFixed(3)}`);
      }
      if (repCorrelation !== null) {
        repShareSignals += Math.max(0, repCorrelation);
        shareEvidence.push(`${repCandidate} share r=${repCorrelation.toFixed(3)}`);
      }
    }
  }

  const hasHouseComparison = Array.from(coverageModes).some((mode) => /house/i.test(mode));

  if (demSignals > 0 || repSignals > 0) {
    const caveat = hasHouseComparison
      ? "U.S. House races are district- and candidate-specific controls, so this label names presidential-over-House dropoff direction instead of candidate benefit."
      : lowConfidenceDirectional
        ? `The loaded comparison mode is limited, so this label should not be treated as a candidate-benefit inference${lowConfidenceReason ? `: ${lowConfidenceReason}` : ""}.`
        : "It summarizes which candidate's same-party presidential total is higher relative to the comparison contest in loaded review rows.";
    const title = `Advisory directional screen only. ${caveat} It is not proof of interference, causation, or actual benefit. ${evidence.slice(0, 3).join("; ")}.`;

    if (demSignals > repSignals * 1.2) {
      if (hasHouseComparison) return { label: "DEM pres > House", title };
      if (demCandidate === "Harris") return { label: lowConfidenceDirectional ? "Harris / DEM (low)" : "Harris / DEM", title };
      return { label: `${demCandidate} / DEM${lowConfidenceDirectional ? " (low)" : ""}`, title };
    }

    if (repSignals > demSignals * 1.2) {
      if (hasHouseComparison) return { label: "REP pres > House", title };
      if (repCandidate === "Trump") return { label: lowConfidenceDirectional ? "Trump / REP (low)" : "Trump / REP", title };
      return { label: `${repCandidate} / REP${lowConfidenceDirectional ? " (low)" : ""}`, title };
    }

    return { label: hasHouseComparison ? "Mixed House gap" : "Mixed", title };
  }

  if (demShareSignals > 0 || repShareSignals > 0) {
    const title = `Vote-share-only advisory screen. No same-row down-ballot comparison is loaded for this jurisdiction, so this does not infer candidate benefit; it only names which candidate-share correlation is stronger in the loaded vote-share flag. ${shareEvidence.slice(0, 3).join("; ")}.`;

    if (demShareSignals > repShareSignals * 1.2) {
      return { label: demCandidate === "Harris" ? "Harris share pattern" : `${demCandidate} share pattern`, title };
    }

    if (repShareSignals > demShareSignals * 1.2) {
      return { label: repCandidate === "Trump" ? "Trump share pattern" : `${repCandidate} share pattern`, title };
    }

    return { label: "Mixed share pattern", title };
  }

  return (
    voteShareFallbackBenefit(row, hasVoteShareReviewRows) ??
    { label: "Unclear", title: "The loaded advisory metrics do not support even a directional review inference." }
  );
}
