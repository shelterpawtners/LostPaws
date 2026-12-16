#!/usr/bin/env node
// Reviewed batch import of public shelter and rescue listings (#513, PD-1).
//
// Three steps. Only the last touches a database, and only a local one.
//
//   1. review   source CSV + snapshot of existing listings -> review file
//      node scripts/import-public-directory.mjs review --batch mi-2026-12-b2 \
//        --existing <snapshot.json> [--source <csv>] [--county Oakland] [--out <dir>]
//      Writes review.csv (one row per source row: predicted database outcome, default
//      decision, provenance, as-of date, conflicts and field changes) and review.md.
//
//   2. build    reviewed file -> load payload, load.sql, rollback.sql
//      node scripts/import-public-directory.mjs build --batch mi-2026-12-b2 \
//        --review <review.csv> [--source <csv>] [--admin-uid <uuid>] [--out <dir>]
//      Only rows whose decision is "approve" load. Always loads hidden (p_publish = false).
//
//   3. dry-run  run load.sql against a LOCAL database inside a transaction that rolls back
//      node scripts/import-public-directory.mjs dry-run --batch mi-2026-12-b2 \
//        --admin-uid <uuid> [--db-url postgresql://postgres:postgres@127.0.0.1:54322/postgres] [--out <dir>]
//      Refuses any host other than localhost/127.0.0.1. Commits nothing. Set PSQL to use
//      another psql, e.g. PSQL="docker exec -i supabase_db_app psql" with --db-url postgresql://postgres:postgres@127.0.0.1:5432/postgres.
//
// The snapshot comes from scripts/sql/export-directory-listings.sql (read only):
//   psql "$DB_URL" -qAtf scripts/sql/export-directory-listings.sql > snapshot.json
//
// Output defaults to .ai-runs/public-directory-import/<batch>/ (gitignored). Review files
// name real organizations and go in restricted storage, not the repository.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  BATCH_RE, UUID_RE, REVIEW_COLS, parseCsv, toCsv, classifyListings, summarize, approvedPayload, listingsSql, rollbackSql,
} from "./lib/public-directory-import.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const [cmd, ...argv] = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i > -1 ? argv[i + 1] : fallback;
};
const fail = (msg) => { console.error(msg); process.exit(2); };

const batch = arg("batch");
if (!["review", "build", "dry-run"].includes(cmd)) fail("Usage: import-public-directory.mjs <review|build|dry-run> --batch <ref> ... (see the header of this file)");
if (!batch || !BATCH_RE.test(batch)) fail("Give --batch <ref>: lowercase letters, digits and hyphens (e.g. mi-2026-12-b2).");
const out = resolve(arg("out", join(root, ".ai-runs", "public-directory-import", batch)));
mkdirSync(out, { recursive: true });
const sourcePath = resolve(arg("source", join(root, "data", "public-directory", "michigan", "organizations.csv")));
const readCsv = (p) => parseCsv(readFileSync(p, "utf8"));

if (cmd === "review") {
  const existingPath = arg("existing");
  if (!existingPath) fail("Give --existing <snapshot.json> (see scripts/sql/export-directory-listings.sql). Use an empty file containing [] only for a first load into an empty database.");
  const existing = JSON.parse(readFileSync(resolve(existingPath), "utf8") || "[]");
  if (!Array.isArray(existing)) fail("The snapshot must be a JSON array.");
  const county = arg("county", null);
  const now = new Date(arg("now", new Date().toISOString()));
  const review = classifyListings(readCsv(sourcePath), existing, { now, county, staleDays: Number(arg("stale-days", 365)) });
  writeFileSync(join(out, "review.csv"), toCsv(review, REVIEW_COLS));
  const s = summarize(review);
  const line = (o) => Object.entries(o).sort().map(([k, v]) => `${k} ${v}`).join(", ") || "none";
  const attention = review.filter((r) => ["conflict", "update", "link", "reject"].includes(r.action));
  writeFileSync(join(out, "review.md"), [
    `# Review: ${batch}${county ? ` (${county} County)` : ""}`,
    "",
    `Source: \`${sourcePath.replace(root, ".")}\`. Existing listings in snapshot: ${existing.length}. Generated ${now.toISOString()}.`,
    "",
    `- Rows: ${s.total} (${line(s.byType)})`,
    `- Predicted outcome: ${line(s.byAction)}`,
    `- Default decision: ${line(s.byDecision)}`,
    "",
    "Set `decision` in review.csv to `approve`, `hold` or `none`, then run `build`. Only `approve` loads.",
    "",
    "## Needs a look",
    "",
    attention.length ? "| key | action | reason | existing | changes |\n|---|---|---|---|---|" : "Nothing: every row is new, unchanged or held by a research rule.",
    ...attention.map((r) => `| ${r.listing_key} | ${r.action} | ${r.reason} | ${r.existing_name} | ${r.changes.replace(/\|/g, "/")} |`),
    "",
  ].join("\n"));
  console.log(`review ${batch}: ${s.total} rows; ${line(s.byAction)}`);
  console.log(`written to ${out}`);
}

if (cmd === "build") {
  const reviewPath = resolve(arg("review", join(out, "review.csv")));
  if (!existsSync(reviewPath)) fail(`No review file at ${reviewPath}. Run review first.`);
  const { rows, problems } = approvedPayload(readCsv(reviewPath), readCsv(sourcePath));
  if (problems.length) { for (const p of problems) console.error(`  ${p}`); fail(`${problems.length} problem(s) in the review file; nothing written.`); }
  writeFileSync(join(out, "listings.json"), JSON.stringify(rows, null, 2) + "\n");
  const adminUid = arg("admin-uid");
  if (adminUid) {
    if (!UUID_RE.test(adminUid)) fail("--admin-uid must be a UUID.");
    writeFileSync(join(out, "load.sql"), `-- ${batch}: ${rows.length} listings, loaded hidden. Generated; do not commit.\n${listingsSql({ batch, adminUid, rows })}\n`);
    writeFileSync(join(out, "dry-run.sql"), `-- ${batch}: dry run, rolls back.\n${listingsSql({ batch, adminUid, rows, finish: "rollback" })}\n`);
    writeFileSync(join(out, "rollback.sql"), rollbackSql({ adminUid }) + "\n");
  }
  const by = rows.reduce((m, r) => ((m[r.organization_type_code] = (m[r.organization_type_code] || 0) + 1), m), {});
  console.log(`build ${batch}: ${rows.length} approved listings ${JSON.stringify(by)}${adminUid ? "; load.sql, dry-run.sql, rollback.sql" : ""}`);
  console.log(`written to ${out}`);
}

if (cmd === "dry-run") {
  const dbUrl = arg("db-url", "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  let host;
  try { host = new URL(dbUrl).hostname; } catch { fail("--db-url is not a URL."); }
  if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) fail(`dry-run only runs against a local database, not ${host}.`);
  const file = join(out, "dry-run.sql");
  if (!existsSync(file)) fail(`No dry-run.sql in ${out}. Run build with --admin-uid first.`);
  // PSQL lets a machine without a local psql use the one in the Supabase container, e.g.
  // PSQL="docker exec -i supabase_db_app psql" (the URL then resolves inside it, port 5432).
  const [bin, ...pre] = (process.env.PSQL || "psql").split(" ").filter(Boolean);
  const r = spawnSync(bin, [...pre, dbUrl, "-v", "ON_ERROR_STOP=1", "-X", "-q", "-A", "-F", "\t", "-f", "-"],
    { encoding: "utf8", input: readFileSync(file, "utf8"), maxBuffer: 64 * 1024 * 1024 });
  if (r.error) fail(`psql failed to start: ${r.error.message}`);
  process.stdout.write(r.stdout);
  if (r.status !== 0) { process.stderr.write(r.stderr); process.exit(r.status ?? 1); }
  console.log("dry run rolled back; nothing was committed.");
}
