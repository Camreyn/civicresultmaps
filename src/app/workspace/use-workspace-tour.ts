"use client";

import { useEffect, useState } from "react";
import { hasPendingTourStart, tourSessionKey, tourStartEventName } from "../tour-launch-button";

async function loadTour() {
  const [{ GuidedTour }, { buildWorkspaceTourSteps }] = await Promise.all([
    import("../guided-tour"), import("./tour"),
  ]);
  return { GuidedTour, buildWorkspaceTourSteps };
}

// The launcher queues the request; only the mounted tour consumes it. This also
// covers clicks before hydration and restoring the current step across tabs.
export function useWorkspaceTour() {
  const [tour, setTour] = useState<Awaited<ReturnType<typeof loadTour>>>();
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    if (tour) return;
    let active = true;
    let loading = false;
    const start = async () => {
      if (loading) return;
      loading = true;
      setLoadError(false);
      try {
        const loaded = await loadTour();
        if (active) setTour(loaded);
      } catch {
        loading = false;
        if (active) setLoadError(true);
      }
    };

    const event = tourStartEventName("workspace");
    window.addEventListener(event, start);
    if (hasPendingTourStart("workspace")) void start();
    else {
      try {
        if (sessionStorage.getItem(tourSessionKey("workspace"))) void start();
      } catch {
        // The explicit launcher still works without session storage.
      }
    }
    return () => {
      active = false;
      window.removeEventListener(event, start);
    };
  }, [tour]);

  return { ...tour, loadError };
}
