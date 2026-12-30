// Local only. See docs/developer/county-read-benchmark.md. No credentials,
// external DB or environment-file loader needed. Run against a fresh build.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createHash, randomInt } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import * as schema from "../src/db/schema.ts";

// Fresh processes share only Next's build directory and a simulated regional
// cache, never the module-local profile map. All use identical fixture revisions.
const regional = process.argv.includes("--regional");
const defaultHome = process.argv.includes("--default-home");
if (regional && !process.send) {
  const revisionBase = randomInt(1_000_000, 1_000_000_000);
  let entries = [], digest;
  for (const phase of ["prime", "isolated", "shared"]) {
    const child = fork(new URL(import.meta.url), ["--regional"]);
    const exit = once(child, "exit");
    child.send({ phase, revisionBase, entries: phase === "shared" ? entries : [] });
    const [result] = await Promise.race([once(child, "message"), exit]);
    assert.ok(result?.digest, "fixture process did not return results");
    assert.equal((await exit)[0], 0);
    digest ??= result.digest;
    assert.equal(result.digest, digest, phase);
    if (phase === "prime") entries = result.entries;
    if (phase === "shared") assert.equal(result.hits, entries.length);
  }
  assert.ok(entries.length > 0, "regional fixture was never populated");
  console.log("Regional fixture parity:", digest, "profiles:", entries.length);
  process.exit(0);
}
const fixture = regional ? (await once(process, "message"))[0] : null;
const cache = new Map(fixture?.entries);
let hits = 0;

const { generateDrizzleJson, generateMigration } = createRequire(import.meta.url)("drizzle-kit/api");

const requireBench = createRequire(new URL("../.etl/bench/package.json", import.meta.url));
const { PGlite } = requireBench("@electric-sql/pglite");
const db = new PGlite();
const fetchLocal = globalThis.fetch;
const loopback = "127.0.0.1";
const revisionBase = fixture?.revisionBase ?? randomInt(1_000_000, 1_000_000_000);
let queries = [];
let sqlErrors = 0;

async function listen(server) {
  server.listen(0, loopback);
  await once(server, "listening");
  return "http://" + loopback + ":" + server.address().port;
}

// Neon HTTP sends text parameters (including arrays encoded by its driver)
// and expects raw text cells + PostgreSQL type OIDs. Run the actual SELECTs.
const gateway = createServer(async (req, res) => {
  try {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/sql");
    let payload = "";
    for await (const chunk of req) payload += chunk;
    const { query, params } = JSON.parse(payload);
    assert.match(query, /^\s*(select|with)\s/i);
    const entry = { sql: query.replace(/\s+/g, " ").trim(), params };
    queries.push(entry);
    const { fields, rows } = await db.query(query, params, {
      rowMode: "array",
      parsers: Object.fromEntries([16, 20, 21, 23, 25, 114, 700, 701, 1043, 1082, 1114, 1184, 1700, 2950, 3802]
        .map(oid => [oid, value => value])),
    });
    entry.rows = rows.length;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ fields, rows, rowCount: rows.length, command: "SELECT", rowAsArray: true }));
  } catch (error) {
    sqlErrors++;
    console.error("Fixture SQL error:", error.message, error.position);
    res.writeHead(400).end(JSON.stringify({ message: error.message }));
  }
});

const web = createServer();
let app;
try {
  const ddl = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  await db.exec(ddl.join("\n"));
  await db.exec(await readFile(new URL("../tests/fixtures/county-reads.sql", import.meta.url), "utf8"));
  if (defaultHome) {
    // Approximate staging's WA review-row count, not its contents, byte sizes or results.
    await db.exec(`
      insert into states(code,name,authority) values ('WA','Washington','Synthetic fixture');
      insert into capability_flags(state_code,election_year,map,review_graphs) values ('WA',2024,true,true);
      insert into review_rows(id,state_code,election_year,jurisdiction_code,jurisdiction_name,local_unit,level)
        select md5('wa-test-'||i)::uuid,'WA',2024,'test-'||i,'Synthetic unit '||i,'unit '||i,'local'
        from generate_series(1,5007) i;
    `);
  }
  const dbOrigin = await listen(gateway);
  // Serve only a dummy Neon endpoint. No credential or URL from the shell
  // is forwarded; abort any unexpected external fetch.
  Object.assign(process.env, {
    NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", CRM_DATABASE_DRIVER: "neon-http",
    DATABASE_URL: "postgresql://fixture:fixture@db.bench.invalid/fixture", POSTGRES_URL: "",
    CRM_DATABASE_STRICT: "", VERCEL_OIDC_TOKEN: "",
    VERCEL: regional ? "1" : "", VERCEL_DEPLOYMENT_ID: regional ? "dpl_fixture" : "",
    RUNTIME_CACHE_ENDPOINT: "https://cache.bench.invalid/", RUNTIME_CACHE_HEADERS: "{}",
    RUNTIME_CACHE_DISABLE_BUILD_CACHE: "false",
    EDGE_CONFIG: "", CLERK_SECRET_KEY: "", CONNECTIONS_DATABASE_URL: "",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "", VERCEL_ENV: "", CRM_PRECINCT_REHEARSAL: "",
  });
  delete process.env.FLAGS;
  globalThis.fetch = (input, init) => {
    const url = new URL(input.url ?? input);
    if (regional && url.hostname === "cache.bench.invalid") {
      if (init.method === "POST") {
        cache.set(url.pathname, init.body);
        return Promise.resolve(new Response(null));
      }
      assert.equal(init.method, "GET");
      const value = cache.get(url.pathname);
      if (value) hits++;
      return Promise.resolve(new Response(value, {
        status: value ? 200 : 404, headers: { "x-vercel-cache-state": "fresh" },
      }));
    }
    if (url.hostname === "api.bench.invalid" && url.pathname === "/sql") {
      return fetchLocal(dbOrigin + "/sql", { method: "POST", body: init.body });
    }
    throw new Error("Not a local benchmark request: " + url.hostname);
  };
  const next = (await import("next")).default;
  app = next({ dev: false, hostname: loopback });
  await app.prepare();
  web.on("request", app.getRequestHandler());
  const origin = await listen(web);
  const counties = {
    "55063": [72261, "La Crosse"], "15005": [18, "Kalawao"],
    "02020": [null, "Anchorage"], "09110": [474557, "Capitol"],
  };
  const paths = Object.keys(counties).flatMap(fips =>
    ["/county/" + fips, "/api/counties/" + fips, "/api/counties/" + fips + "?history=all"]);
  paths.push("/?state=WI&year=2024&tab=map");
  if (defaultHome) paths.splice(0, paths.length, "/");
  const parity = createHash("sha256");
  for (const [i, path] of paths.entries()) {
    if (regional && !path.startsWith("/county/")) continue;
    if (process.argv.includes("--home") && !path.startsWith("/?")) continue;
    const fips = path.match(/\/(\d{5})/)?.[1];
    let cold;
    await db.query("update public_data_revisions set revision = $1", [revisionBase + i]);
    const phases = defaultHome ? ["cold", "evicted", "warm"] : ["cold", "warm", "warm"];
    for (const phase of regional ? [fixture.phase] : phases) {
      if (phase === "evicted") {
        // Leave Next's normal caches warm, evict only the two-entry map cache.
        for (const state of ["HI", "AK"]) {
          const other = await fetchLocal(origin + "/?state=" + state + "&year=2024&tab=map");
          assert.equal(other.status, 200);
          await other.text();
        }
      }
      queries = [];
      const start = performance.now();
      const response = await fetchLocal(origin + path);
      const body = await response.text();
      const ms = Math.round(performance.now() - start);
      const stats = { path, phase, status: response.status, ms, calls: queries.length,
        revisions: queries.filter(q => q.sql.includes("from public_data_revisions")).length,
        rows: queries.reduce((a, q) => a + q.rows, 0) };
      if (process.argv.includes("--sql")) console.log(queries.map(q => [
        q.sql.match(/from (\w+)/i)?.[1], q.rows, q.params.slice(0, 3),
        createHash("sha256").update(JSON.stringify([q.sql, q.params])).digest("hex").slice(0, 8),
      ]));
      assert.equal(response.status, 200, path + " " + body.slice(0, 150));
      assert.equal(sqlErrors, 0);
      assert.ok(queries.length > 0);
      let normalized;
      if (path.startsWith("/api")) {
        assert.match(response.headers.get("cache-control"), /no-store/);
        const value = JSON.parse(body);
        assert.equal(value.data.dataRevision, "public:" + (revisionBase + i));
        const data = value.data;
        assert.equal(data.fips, fips);
        assert.deepEqual(data.history.map(h => h.year), path.includes("all") ? [2012,2016,2020,2024] : [2016,2020,2024]);
        assert.equal(data.history.at(-1).totalVotes, counties[fips][0], path);
        assert.equal(data.turnout.turnoutPct, null);
        assert.equal(data.turnout.registeredVoters, null);
        if (fips === "55063") {
          assert.equal(data.history.at(-2).totalVotes, 67884);
          assert.ok(data.voteMethods.length > 0);
          assert.ok(data.sources.some(row => row.sourceUrl.includes("elections.wi.gov")));
          assert.ok(data.sources.some(row => row.sourceUrl.includes("2020_United_States")));
        }
        if (fips === "02020") assert.match(data.caveats.join(" "), /no county-equivalent vote allocation/);
        if (fips === "15005") assert.match(data.caveats.join(" "), /separate Kalawao denominator/);
        if (fips === "09110") assert.match(data.caveats.join(" "), /planning-region/);
        delete value.meta.generatedAt;
        delete data.dataRevision;
        normalized = JSON.stringify(value);
      } else {
        const html = body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
        const links = Array.from(html.matchAll(/<a\b[^>]*?href="([^"]*)"/gi), match => match[1]);
        const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
        const revision = "public:" + (revisionBase + i);
        if (fips) assert.ok(text.includes(revision), path);
        normalized = JSON.stringify({ text, links }).replaceAll(revision, "REVISION")
          .replaceAll(encodeURIComponent(revision), "REVISION");
        assert.ok(normalized.includes(fips ? counties[fips][1] : defaultHome ? "Washington" : "Wisconsin"), path);
        if (fips === "55063") assert.ok(normalized.includes("72,261"));
        if (!fips) {
          assert.ok(!text.includes("Reload before reviewing"));
          if (defaultHome) assert.ok(body.includes("Synthetic unit 5007"));
          else assert.ok(body.includes("La Crosse") && body.includes("72261"));
        }
      }
      const digest = createHash("sha256").update(normalized).digest("hex");
      parity.update(JSON.stringify([path, regional ? "regional" : phase, digest]));
      console.log(JSON.stringify({ ...stats, digest }));
      cold ??= digest;
      assert.equal(digest, cold, path);
    }
  }
  const digest = parity.digest("hex");
  console.log("Normalized response set SHA-256:", digest);
  if (regional) process.send({ digest, entries: [...cache], hits });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  web.close();
  await app?.close();
  gateway.close();
  await db.close();
}
