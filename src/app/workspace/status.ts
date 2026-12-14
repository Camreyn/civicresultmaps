export type QualityBadgeStatus = "ready" | "partial" | "proxy" | "missing" | "blocked";

export function qualityBadgeLabel(status: QualityBadgeStatus) {
  if (status === "ready") {
    return "Ready";
  }

  if (status === "partial") {
    return "Partial";
  }

  if (status === "proxy") {
    return "Proxy";
  }

  if (status === "blocked") {
    return "Blocked";
  }

  return "Missing";
}
