"use client";

import { inject, track } from "@vercel/analytics";
import { useEffect } from "react";

const actions = [
  "county_map_open", "county_select", "state_change", "precinct_select", "layer_change",
  "comparison_pin", "comparison_year_change", "source_open", "download",
  "county_share", "neighbor_compare", "embed_copy",
] as const;
type Action = typeof actions[number];

// The root Analytics component still owns automatic pageviews. An early
// interaction or child effect can run before its queue exists.
export function ensureAnalyticsQueue() {
  if (!window.va) {
    inject({
      framework: "next",
      disableAutoTrack: true,
      basePath: process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH,
    }, process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG);
  }
}

export function recordAction(action: Action) {
  // Send only an allowlisted verb. Never attach query strings, geography, filenames or link targets.
  if (!actions.includes(action) || !document.body.hasAttribute("data-public-analytics") ||
      /^\/(admin|layout-test-harness)(\/|$)/.test(location.pathname) ||
      document.querySelector("[data-disable-actions]")) return;
  try {
    ensureAnalyticsQueue();
    track("explorer_action", { action });
  } catch {
    // A blocked or late analytics script must not break navigation or downloads.
  }
}

// Keep server-rendered links functional without JS, including in long result tables.
export function ExplorerLinkAnalytics() {
  useEffect(() => {
    function onLink(event: MouseEvent) {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLElement>("a[data-action-link], button[data-action-link], a[download]");
      if (!link || link.closest("[data-disable-actions]")) return;
      if (link.hasAttribute("download")) recordAction("download");
      else if (link.dataset.actionLink === "source") recordAction("source_open");
      else if (link.dataset.actionLink === "county-map") recordAction("county_map_open");
      else if (link.dataset.actionLink === "county-share") recordAction("county_share");
      else if (link.dataset.actionLink === "neighbor-compare") recordAction("neighbor_compare");
      else if (link.dataset.actionLink === "embed-copy") recordAction("embed_copy");
    }
    document.addEventListener("click", onLink, true);
    return () => document.removeEventListener("click", onLink, true);
  }, []);
  return null;
}
