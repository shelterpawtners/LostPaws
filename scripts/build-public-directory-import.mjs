#!/usr/bin/env node
// Builds the PD-1 import payloads (#513) from data/public-directory/michigan/*.csv.
// Deterministic and offline. Writes nothing to any database.
//
// Usage:
//   node scripts/build-public-directory-import.mjs --batch mi-2026-12-b1 [--admin-uid <uuid>] [--now <iso>]
//     [--skip key1,key2]   listing keys to leave out because they are already live under another name
//
// Output (gitignored): .ai-runs/public-directory-import/<batch>/
//   listings.json, events.json   rows for import_directory_listings / import_public_source_events
//   held.json                    rows left out, each with a reason
//   load.sql                     one transaction per call, run as a platform administrator
//                                (only with --admin-uid; the uid is never committed)
//
// What it converts, because the research CSVs and the PD-1 contract differ:
//   * event_type  adoption -> adoption_event (fundraiser and clinic unchanged)
//   * status      upcoming -> scheduled; past stays past; unverified rows are held
//   * times       CSV times are Michigan local time with no offset. The database reads an
//                 offset-less value in UTC, so 12:00 would show as 7 AM. Every time gets its
//                 America/Detroit offset (-05:00 or -04:00). A date with no time starts at
//                 00:00 local.
// What it holds back (see held.json):
//   * listings with review_flag (clinics, cafes and other businesses on the MDARD list)
//   * listings with confidence low (third-party sources only, no confirmed address)
//   * a second location with the same name and postal code (only one can be public)
//   * events with no organizer listing, an organizer that is held, a start already past,
//     or an unverified status
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const batch = arg("batch");
const adminUid = arg("admin-uid");
const now = new Date(arg("now", new Date().toISOString()));
// Listing keys already live under another name (hand-entered before PD-1). The import
// matches on name and postal code only, so loading them would create a second listing.
const skip = new Set((arg("skip", "") || "").split(",").map((s) => s.trim()).filter(Boolean));
if (!batch || !/^[a-z0-9][a-z0-9-]{2,60}$/.test(batch)) {
  console.error("Give --batch <ref>, lowercase letters, digits and hyphens (e.g. mi-2026-12-b1).");
  process.exit(2);
}
if (adminUid && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(adminUid)) {
  console.error("--admin-uid must be a UUID.");
  process.exit(2);
}

const dir = new URL("../data/public-directory/michigan/", import.meta.url);
function parseCsv(text) {
  const rows = [];
  let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}
const read = (name) => parseCsv(readFileSync(new URL(name, dir), "utf8"));

// Offset of America/Detroit at a given local wall-clock time, e.g. "-05:00".
function detroitOffset(y, mo, d, h, mi) {
  let guess = Date.UTC(y, mo - 1, d, h + 5, mi);
  for (let k = 0; k < 2; k++) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(guess)).map((p) => [p.type, p.value]),
    );
    const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    guess += Date.UTC(y, mo - 1, d, h, mi) - shown;
  }
  const mins = Math.round((Date.UTC(y, mo - 1, d, h, mi) - guess) / 60000);
  const sign = mins < 0 ? "-" : "+";
  const a = Math.abs(mins);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}
function localToIso(value) {
  if (!value) return "";
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/);
  if (!m) throw new Error(`Unsupported time "${value}"`);
  const [, y, mo, d, h = "00", mi = "00"] = m;
  return `${y}-${mo}-${d}T${h}:${mi}:00${detroitOffset(+y, +mo, +d, +h, +mi)}`;
}

const listingCols = ["listing_key", "display_name", "organization_type_code", "street_address", "city", "state_province", "postal_code", "public_phone", "public_email", "website_url", "source_url", "checked_on"];
const held = [];
const listings = [];
// The database allows one public listing per normalized name and postal code
// (organization_directory_listings_name_postal_unique), so a second location of the same
// organization in the same postal code would load but never publish. Hold it instead.
const normalized = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const namePostal = new Map();
for (const r of read("organizations.csv")) {
  const np = `${normalized(r.display_name)}|${r.postal_code}`;
  const reason = skip.has(r.listing_key) ? "skipped: already live under another name"
    : r.review_flag ? `review_flag: ${r.review_flag}`
    : r.confidence === "low" ? "confidence: low"
    : namePostal.has(np) ? `second location, same name and postal code as ${namePostal.get(np)}`
    : null;
  if (reason) { held.push({ kind: "listing", key: r.listing_key, name: r.display_name, reason }); continue; }
  namePostal.set(np, r.listing_key);
  listings.push(Object.fromEntries(listingCols.map((c) => [c, r[c]]).filter(([, v]) => v !== "")));
}
const loaded = new Set(listings.map((l) => l.listing_key));
const heldKeys = new Set(held.map((h) => h.key));

const eventType = { adoption: "adoption_event", fundraiser: "fundraiser", clinic: "clinic" };
const eventStatus = { upcoming: "scheduled", past: "past" };
const events = [];
for (const r of read("events.csv")) {
  const starts = localToIso(r.starts_at);
  const ends = localToIso(r.ends_at);
  let reason = null;
  if (!eventStatus[r.status]) reason = `status: ${r.status}`;
  else if (!r.organizer_listing_key) reason = `no organizer listing (${r.organizer_name || "unnamed"})`;
  else if (heldKeys.has(r.organizer_listing_key)) reason = "organizer listing is held";
  else if (!loaded.has(r.organizer_listing_key)) reason = "organizer listing not in this batch";
  else if (new Date(ends || starts) <= now) reason = "already over";
  else if (!eventType[r.event_type]) reason = `event_type: ${r.event_type}`;
  if (reason) { held.push({ kind: "event", key: r.event_key, name: r.title, reason }); continue; }
  events.push(Object.fromEntries(Object.entries({
    event_key: r.event_key, title: r.title, organizer_listing_key: r.organizer_listing_key,
    event_type: eventType[r.event_type], starts_at: starts, ends_at: ends, venue: r.venue, city: r.city,
    is_online: r.is_online === "yes" ? "true" : "false", event_url: r.event_url, source_url: r.source_url,
    checked_on: r.checked_on, status: eventStatus[r.status],
  }).filter(([, v]) => v !== "")));
}

const out = new URL(`../.ai-runs/public-directory-import/${batch}/`, import.meta.url);
mkdirSync(out, { recursive: true });
const json = (v) => JSON.stringify(v, null, 2) + "\n";
writeFileSync(new URL("listings.json", out), json(listings));
writeFileSync(new URL("events.json", out), json(events));
writeFileSync(new URL("held.json", out), json(held));

if (adminUid) {
  const dollar = (s) => { if (s.includes("$pd1$")) throw new Error("payload contains the SQL quote tag"); return `$pd1$${s}$pd1$`; };
  const call = (fn, ref, rows) => [
    "begin;",
    `select set_config('request.jwt.claims', '{"sub":"${adminUid}","role":"authenticated"}', true);`,
    "set local role authenticated;",
    `select public.${fn}('${ref}', ${dollar(JSON.stringify(rows))}::jsonb, false, false);`,
    "commit;",
  ].join("\n");
  writeFileSync(new URL("load.sql", out), [
    `-- PD-1 load, batch ${batch}. Loads hidden (p_publish = false). Generated; do not commit.`,
    `-- Step 1: listings. Step 2 needs the listings to exist, so run it after step 1 succeeds.`,
    call("import_directory_listings", `${batch}-listings`, listings),
    "",
    `-- Step 2: events (organizers must already be listed).`,
    call("import_public_source_events", `${batch}-events`, events),
    "",
  ].join("\n"));
}

const by = (a, k) => a.reduce((m, x) => ((m[x[k]] = (m[x[k]] || 0) + 1), m), {});
console.log(`batch ${batch}: ${listings.length} listings ${JSON.stringify(by(listings, "organization_type_code"))}, ${events.length} events, ${held.length} held`);
for (const h of held) console.log(`  held ${h.kind} ${h.key}: ${h.reason}`);
console.log(`written to ${out.pathname}${adminUid ? " (with load.sql)" : ""}`);
