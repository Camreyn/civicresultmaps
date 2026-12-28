/** A dated, pooled-result publication, separate from the live collector and DB. */
export const floridaSnapshotCounties = {
  "12017": { name: "Citrus", contests: 18, choices: 47 },
  "12035": { name: "Flagler", contests: 25, choices: 62 },
  "12047": { name: "Hamilton", contests: 17, choices: 44 },
  "12055": { name: "Highlands", contests: 17, choices: 47 },
  "12057": { name: "Hillsborough", contests: 59, choices: 137 },
  // The ballot reference has 61 names/options; the result report has 60 rows.
  // Its withdrawn reference-only name must never become an invented result.
  "12083": { name: "Marion", contests: 24, choices: 60 },
  "12087": { name: "Monroe", contests: 28, choices: 71 },
} as const;

export type SnapshotValueStatus = "reported" | "not-reported" | "unknown" | "suppressed";
export type SnapshotChoice = {
  name: string;
  party: string | null;
  votes: number | null;
  valueStatus: SnapshotValueStatus;
  coverageRole: "operative" | "printed-noncounting";
  coverageNote: string | null;
};
export type SnapshotContest = {
  publisherId: string | null;
  title: string;
  kind: "office" | "retention" | "measure";
  reportingArea: string;
  choices: SnapshotChoice[];
  // Null means no independently printed pooled total. Never infer a denominator.
  publishedTotal: number | null;
  publishedTotalBasis: "all-printed" | "operative-only" | "unresolved" | "not-reported";
};
export type SnapshotCounty = {
  geoid: keyof typeof floridaSnapshotCounties;
  name: string;
  scopeId: string;
  authority: string;
  sourceUrl: string;
  sourceEdition: string;
  certification: "unofficial" | "official-label-not-independently-certified" | "not-established";
  caveats: string[];
  contests: SnapshotContest[];
};
export type FloridaMidtermSnapshot = {
  schemaVersion: 1;
  product: "florida_midterm_report_snapshot";
  electionDate: "2026-11-03";
  state: "FL";
  releaseId: string;
  publishedAtCentral: string;
  caveats: string[];
  counties: SnapshotCounty[];
};

export type SnapshotScopeBinding = Pick<SnapshotCounty,
  "scopeId" | "authority" | "sourceUrl" | "sourceEdition" | "certification"> & {
  contests: Array<Pick<SnapshotContest, "publisherId" | "title" | "kind" | "reportingArea" | "publishedTotalBasis"> & {
    choices: Array<Pick<SnapshotChoice, "name" | "party" | "coverageRole" | "coverageNote">>;
  }>;
};
export type SnapshotScopeBindings = Record<keyof typeof floridaSnapshotCounties, SnapshotScopeBinding>;

/** A projection for independent review, NOT an approval or admission receipt. */
export function snapshotScopeBinding(county: SnapshotCounty): SnapshotScopeBinding {
  return { scopeId: county.scopeId, authority: county.authority, sourceUrl: county.sourceUrl,
    sourceEdition: county.sourceEdition, certification: county.certification,
    contests: county.contests.map((c) => ({ publisherId: c.publisherId, title: c.title,
      kind: c.kind, reportingArea: c.reportingArea, publishedTotalBasis: c.publishedTotalBasis,
      choices: c.choices.map((r) => ({ name: r.name, party: r.party, coverageRole: r.coverageRole, coverageNote: r.coverageNote })) })) };
}

type Obj = Record<string, unknown>;
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical((value as Obj)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
function object(value: unknown, keys: string[], label: string): Obj {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}: expected object`);
  const result = value as Obj;
  if (Object.keys(result).length !== keys.length || keys.some((key) => !Object.hasOwn(result, key)) ||
      Object.keys(result).some((key) => !keys.includes(key))) throw new Error(`${label}: unexpected/missing field`);
  return result;
}
function text(value: unknown, label: string, max = 3000): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > max ||
      /[\u0000-\u001f]|(?:^|[\s/])\.etl(?:[\/\s]|$)|(?:^|[\s("'=])[a-z]:[\\/]|file:\/\/|\\\\/i.test(value)) {
    throw new Error(`${label}: invalid/publicly unsafe text`);
  }
}
function count(value: unknown, label: string): asserts value is number | null {
  if (value !== null && (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)) {
    throw new Error(`${label}: expected nonnegative integer or explicit null`);
  }
}
function texts(value: unknown, label: string): asserts value is string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 30) throw new Error(`${label}: caveats required`);
  value.forEach((v) => text(v, label));
}
function sourceUrl(value: unknown): asserts value is string {
  text(value, "source URL");
  const url = new URL(value);
  const allowed = url.hostname === "enr.electionsfl.org" || url.hostname === "agendas.palmcoastgov.com" ||
    (url.hostname === "s3.amazonaws.com" && url.pathname.startsWith("/results.voterfocus.com/enr/exports/reports/"));
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash || url.search || !allowed) {
    throw new Error("Unreviewed public source host or URL");
  }
}

/** Strict allowlist at every level: raw/method/private fields cannot pass through. */
export function validateFloridaMidtermSnapshot(value: unknown, admittedScopes: SnapshotScopeBindings): FloridaMidtermSnapshot {
  if (!admittedScopes || Object.keys(admittedScopes).length !== 7 ||
      Object.keys(floridaSnapshotCounties).some((key) => !Object.hasOwn(admittedScopes, key))) {
    throw new Error("Separate reviewed seven-county source/identity bindings required");
  }
  const release = object(value, ["schemaVersion", "product", "electionDate", "state", "releaseId", "publishedAtCentral", "caveats", "counties"], "release");
  if (release.schemaVersion !== 1 || release.product !== "florida_midterm_report_snapshot" ||
      release.electionDate !== "2026-11-03" || release.state !== "FL") throw new Error("Wrong product/event/schema");
  text(release.releaseId, "release ID", 100);
  if (!/^fl-midterms-2026-[a-z0-9-]+$/.test(release.releaseId)) throw new Error("Invalid release ID");
  if (typeof release.publishedAtCentral !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-(?:05|06):00$/.test(release.publishedAtCentral) ||
      Number.isNaN(Date.parse(release.publishedAtCentral))) throw new Error("Central publication time required");
  texts(release.caveats, "release caveats");
  if (!Array.isArray(release.counties) || release.counties.length !== 7) throw new Error("Exact seven-county release required");
  const seen = new Set<string>();
  for (const value of release.counties) {
    const county = object(value, ["geoid", "name", "scopeId", "authority", "sourceUrl", "sourceEdition", "certification", "caveats", "contests"], "county");
    text(county.geoid, "county GEOID");
    if (!Object.hasOwn(floridaSnapshotCounties, county.geoid) || seen.has(county.geoid)) throw new Error("Unapproved/duplicate county");
    seen.add(county.geoid);
    const expected = floridaSnapshotCounties[county.geoid as keyof typeof floridaSnapshotCounties];
    if (county.name !== expected.name) throw new Error("County name/GEOID mismatch");
    text(county.scopeId, "scope ID"); text(county.authority, "authority"); text(county.sourceEdition, "edition");
    sourceUrl(county.sourceUrl); texts(county.caveats, "county caveats");
    if (!["unofficial", "official-label-not-independently-certified", "not-established"].includes(String(county.certification))) {
      throw new Error("Certification not supported by these retained editions");
    }
    if (!Array.isArray(county.contests) || county.contests.length !== expected.contests) throw new Error("Contest coverage mismatch");
    let choices = 0, operativeChoices = 0;
    const titles = new Set<string>(), ids = new Set<string>();
    for (const value of county.contests) {
      const contest = object(value, ["publisherId", "title", "kind", "reportingArea", "choices", "publishedTotal", "publishedTotalBasis"], "contest");
      text(contest.title, "contest title"); text(contest.reportingArea, "reporting area");
      if (titles.has(contest.title)) throw new Error("Duplicate contest title requires explicit reviewed scope");
      titles.add(contest.title);
      if (contest.publisherId !== null) {
        text(contest.publisherId, "publisher ID");
        if (ids.has(contest.publisherId)) throw new Error("Duplicate publisher contest ID");
        ids.add(contest.publisherId);
      }
      if (!["office", "retention", "measure"].includes(String(contest.kind))) throw new Error("Contest kind required");
      if (!Array.isArray(contest.choices) || !contest.choices.length || contest.choices.length > 100) throw new Error("Missing/oversized choice list");
      count(contest.publishedTotal, "published total");
      if (!["all-printed", "operative-only", "unresolved", "not-reported"].includes(String(contest.publishedTotalBasis)) ||
          (contest.publishedTotal === null) !== (contest.publishedTotalBasis === "not-reported")) {
        throw new Error("Explicit published-total basis required; null is not an inferred denominator");
      }
      const names = new Set<string>();
      let sum = 0, operativeSum = 0, allReported = true, allOperativeReported = true;
      for (const value of contest.choices) {
        const choice = object(value, ["name", "party", "votes", "valueStatus", "coverageRole", "coverageNote"], "choice");
        text(choice.name, "choice name");
        if (choice.party !== null) text(choice.party, "party", 100);
        const identity = JSON.stringify([choice.name, choice.party]);
        if (names.has(identity)) throw new Error("Duplicate choice/party identity");
        names.add(identity);
        if (choice.coverageRole === "operative") {
          operativeChoices++;
          if (choice.coverageNote !== null) text(choice.coverageNote, "operative qualification");
        } else if (choice.coverageRole === "printed-noncounting" && county.geoid === "12083") {
          text(choice.coverageNote, "published noncounting choice needs sourced qualification");
        } else throw new Error("Unreviewed choice coverage role");
        count(choice.votes, "votes");
        if (!["reported", "not-reported", "unknown", "suppressed"].includes(String(choice.valueStatus))) throw new Error("Invalid reported-value status");
        if (choice.valueStatus === "reported") {
          if (choice.votes === null) throw new Error("Reported choice needs an explicit numeric value");
          sum += choice.votes as number;
          if (choice.coverageRole === "operative") operativeSum += choice.votes as number;
          if (!Number.isSafeInteger(sum)) throw new Error("Choice sum exceeds safe integer range");
        } else {
          allReported = false;
          if (choice.coverageRole === "operative") allOperativeReported = false;
          if (choice.votes !== null) throw new Error("Unknown/NR/suppressed must not become numeric votes");
        }
      }
      if (contest.publishedTotalBasis === "all-printed" && allReported && sum !== contest.publishedTotal) throw new Error("Printed pooled-total mismatch");
      if (contest.publishedTotalBasis === "operative-only" && allOperativeReported && operativeSum !== contest.publishedTotal) throw new Error("Operative pooled-total mismatch");
      choices += contest.choices.length;
    }
    if (choices !== expected.choices || operativeChoices !== expected.choices) throw new Error("Result/operative choice coverage mismatch");
    // Independent metadata/identity contract, not a self-declared payload label.
    // Values are separately bound by the final reviewed public-artifact hash.
    const binding = snapshotScopeBinding(county as unknown as SnapshotCounty);
    if (canonical(binding) !== canonical(admittedScopes[county.geoid as keyof typeof floridaSnapshotCounties])) {
      throw new Error("Public county scope/source/contest identities differ from admitted binding");
    }
  }
  return value as FloridaMidtermSnapshot;
}

export function snapshotVoteLabel(choice: SnapshotChoice): string {
  return choice.valueStatus === "reported" ? choice.votes!.toLocaleString("en-US") : {
    "not-reported": "Not reported", unknown: "Unknown", suppressed: "Suppressed",
  }[choice.valueStatus];
}
