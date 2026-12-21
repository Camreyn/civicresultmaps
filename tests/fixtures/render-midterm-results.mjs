// Playwright's JSX transform creates component descriptors, not React elements.
// Keep the fixture and React server renderer isolated from the Next.js server.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { hooks } from "./server-jsx.mjs";
import { fixtureReports } from "./midterm-results.ts";

const { ReleaseResults } = await import("../../src/app/elections/2026/release-results.tsx");
const [prior, release] = fixtureReports();
process.stdout.write(renderToStaticMarkup(createElement(ReleaseResults, { release, prior })));
hooks.deregister();
