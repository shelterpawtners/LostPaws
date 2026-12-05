#!/usr/bin/env node
// Demo rebaseline, step 3 (#253). PREPARED, NOT RUN on any hosted project.
// Removes the storage files listed by demo_rebaseline.sql, through the Storage
// API (direct deletes from storage.objects are blocked by Supabase).
//
//   node supabase/rebaseline/remove-storage.mjs <paths.json>            # dry run: prints what it would remove
//   node supabase/rebaseline/remove-storage.mjs <paths.json> --apply    # removes the files
//
// paths.json is an array of {"bucket_id": "...", "name": "..."}, exported from
// private.rebaseline_storage_paths (see README.md). Needs SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY in the environment; neither is ever printed.
// Profile pictures (profile-avatars) are never removed: every login is kept.
import { readFileSync } from "node:fs";

const [file, flag] = process.argv.slice(2);
if (!file) {
  console.error("usage: remove-storage.mjs <paths.json> [--apply]");
  process.exit(2);
}
const apply = flag === "--apply";
const allowedBuckets = new Set([
  "pet-photos",
  "deal-moments",
  "organization-assets",
  "event-offer-media",
  "adoption-evidence",
]);
const rows = JSON.parse(readFileSync(file, "utf8"));
if (!Array.isArray(rows)) throw new Error("paths.json must be an array");

const byBucket = new Map();
for (const row of rows) {
  if (!allowedBuckets.has(row.bucket_id))
    throw new Error(`Refusing bucket ${row.bucket_id}`);
  if (
    typeof row.name !== "string" ||
    row.name.length === 0 ||
    row.name.includes("..")
  )
    throw new Error("Invalid path");
  if (!byBucket.has(row.bucket_id)) byBucket.set(row.bucket_id, []);
  byBucket.get(row.bucket_id).push(row.name);
}
for (const [bucket, names] of byBucket)
  console.log(`${bucket}: ${names.length} file(s)`);
if (!apply) {
  console.log("Dry run: nothing removed. Add --apply to remove.");
  process.exit(0);
}

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key)
  throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
let removed = 0;
for (const [bucket, names] of byBucket) {
  for (let i = 0; i < names.length; i += 100) {
    const batch = names.slice(i, i + 100);
    const res = await fetch(
      `${url.replace(/\/$/, "")}/storage/v1/object/${encodeURIComponent(bucket)}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${key}`,
          apikey: key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prefixes: batch }),
      },
    );
    if (!res.ok)
      throw new Error(`${bucket}: HTTP ${res.status} ${await res.text()}`);
    const out = await res.json();
    removed += Array.isArray(out) ? out.length : 0;
  }
}
console.log(`Removed ${removed} of ${rows.length} file(s).`);
if (removed !== rows.length) process.exitCode = 1;
