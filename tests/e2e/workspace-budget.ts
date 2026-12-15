// Decoded bytes on the production WI seed workspace, before opening optional
// tools. Timing varies by runner and remains diagnostic, not a pass/fail gate.
export const workspaceBudget = { jsBytes: 960_000, htmlBytes: 220_000 };

// Evaluated in Chromium by both Playwright and the five-run benchmark.
export function measureWorkspaceLoad() {
  const scripts = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
    .filter(entry => /\/_next\/static\/.*\.js($|\?)/.test(entry.name));
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
  return {
    jsBytes: scripts.reduce((total, entry) => total + entry.decodedBodySize, 0),
    htmlBytes: navigation.decodedBodySize,
  };
}
