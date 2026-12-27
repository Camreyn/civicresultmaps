"use client";

import { track } from "@vercel/analytics";
import { ensureAnalyticsQueue } from "./explorer-actions";
import { useEffect, useRef } from "react";
import { stateLoadedEventName, stateLoadProperties, type StateLoadSelection } from "@/lib/workspace-analytics";

export function WorkspaceStateAnalytics({ state, year, selection }: {
  state: string;
  year: number;
  selection: StateLoadSelection;
}) {
  const lastTracked = useRef<string | null>(null);

  useEffect(() => {
    const properties = stateLoadProperties(state, year, selection);
    if (!properties || !document.body.hasAttribute("data-public-analytics")) return;

    const key = `${state}:${year}:${selection}`;
    if (lastTracked.current === key) return;
    lastTracked.current = key;

    try {
      ensureAnalyticsQueue();
      track(stateLoadedEventName, properties);
    } catch {
      // Analytics is best-effort and must never prevent access to public data.
    }
  }, [state, year, selection]);

  return null;
}
