// Shared, pure helpers for the reviewed public-directory import (#513, PD-1).
// No file or database access here, so every rule can be unit-tested.
//
// The listing rules mirror public.import_directory_listings
// (supabase/migrations/20261210170000_pd1_public_directory_import.sql) so the review file
// predicts what the database will do, and add one check the database cannot make: a row
// that looks like an existing listing under another name (the Royal Oak and Madison Heights
// cases in batch 1), which would otherwise become a second public listing for one place.

export const SOURCE_SYSTEM = "public_research";
export const HIDDEN_REASON = "Imported from public sources; awaiting publication";
export const LISTING_KEY_RE = /^[a-z]{2}-[a-z0-9]+(-[a-z0-9]+)*$/;
export const BATCH_RE = /^[a-z0-9][a-z0-9-]{2,60}$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Payload columns of import_directory_listings, in contract order.
export const LISTING_COLS = ["listing_key", "display_name", "organization_type_code", "street_address", "city", "state_province", "postal_code", "public_phone", "public_email", "website_url", "source_url", "checked_on"];

// CSV column -> snapshot column, for the fields the database compares.
const COMPARED = [
  ["display_name", "display_name"],
  ["organization_type_code", "organization_type_code"],
  ["street_address", "street_address_1"],
  ["city", "city"],
  ["state_province", "state_province"],
  ["postal_code", "postal_code"],
  ["public_phone", "public_phone"],
  ["public_email", "public_email"],
  ["website_url", "website_url"],
  ["source_url", "source_url"],
  ["checked_on", "source_observed_at"],
];

export function parseCsv(text) {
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
  const [head = [], ...body] = rows.filter((r) => !(r.length === 1 && r[0] === ""));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

export function toCsv(rows, cols) {
  const cell = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}

// Same normalization as organization_directory_listings.normalized_name.
export const normalizeName = (name) => String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const blank = (v) => (v == null ? "" : String(v).trim());
const digits = (v) => blank(v).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
export function siteHost(url) {
  try { return new URL(blank(url)).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}
const street = (v) => blank(v).toLowerCase().replace(/[^a-z0-9]+/g, " ")
  .replace(/\b(street|st|avenue|ave|road|rd|drive|dr|boulevard|blvd|highway|hwy|north|south|east|west|n|s|e|w)\b/g, "")
  .replace(/\s+/g, " ").trim();
// Hosts shared by many unrelated organizations, never evidence of a duplicate.
const SHARED_HOSTS = new Set(["facebook.com", "petfinder.com", "adoptapet.com", "michigan.gov", "instagram.com", "linktr.ee", "sites.google.com"]);

// Offset of America/Detroit at a given local wall-clock time, e.g. "-05:00".
export function detroitOffset(y, mo, d, h, mi) {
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
export function localToIso(value) {
  if (!value) return "";
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/);
  if (!m) throw new Error(`Unsupported time "${value}"`);
  const [, y, mo, d, h = "00", mi = "00"] = m;
  return `${y}-${mo}-${d}T${h}:${mi}:00${detroitOffset(+y, +mo, +d, +h, +mi)}`;
}

// The import payload for one CSV row: contract columns only, blanks dropped,
// email lower-cased as the database stores it.
export function toListingPayload(r) {
  const out = {};
  for (const c of LISTING_COLS) {
    let v = blank(r[c]);
    if (c === "public_email") v = v.toLowerCase();
    if (v !== "") out[c] = v;
  }
  return out;
}

// Rejects the database would raise for the row itself (before any match).
export function contractError(r) {
  const key = blank(r.listing_key);
  if (!key || !LISTING_KEY_RE.test(key) || key.length > 120) return "invalid_listing_key";
  if (!blank(r.display_name)) return "missing_display_name";
  if (!["shelter", "rescue"].includes(blank(r.organization_type_code))) return "unsupported_organization_type";
  if (!/^https?:\/\//i.test(blank(r.source_url))) return "missing_source_url";
  if (!/^\d{4}-\d{2}-\d{2}/.test(blank(r.checked_on))) return "invalid_checked_on";
  return null;
}

// Research rules that keep a row out of a batch until someone reviews it.
export function researchHold(r) {
  if (blank(r.review_flag)) return `review_flag: ${blank(r.review_flag)}`;
  if (blank(r.confidence) === "low") return "confidence: low";
  return null;
}

function sameDay(a, b) {
  const da = blank(a).slice(0, 10), db = blank(b) ? new Date(b) : null;
  if (!da || !db || Number.isNaN(db.getTime())) return da === "" && !db;
  // source_observed_at is checked_on read as UTC midnight by the database.
  return db.toISOString().slice(0, 10) === da;
}
export function fieldChanges(row, existing) {
  const p = toListingPayload(row);
  const changes = [];
  for (const [c, e] of COMPARED) {
    const want = p[c] ?? "";
    const have = blank(existing[e]);
    const equal = c === "checked_on" ? sameDay(want, existing[e]) : want === have;
    if (!equal) changes.push({ field: c, from: have, to: want });
  }
  return changes;
}

// Existing listings that look like the same place under another name or key.
export function lookalikes(row, existing, exclude = new Set()) {
  const phone = digits(row.public_phone);
  const host = siteHost(row.website_url);
  const st = street(row.street_address);
  const postal = blank(row.postal_code);
  const out = [];
  for (const e of existing) {
    if (exclude.has(e.id) || ["merged"].includes(e.listing_status)) continue;
    const why = [];
    if (phone.length === 10 && digits(e.public_phone) === phone) why.push("phone");
    if (host && !SHARED_HOSTS.has(host) && siteHost(e.website_url) === host) why.push("website");
    if (st && postal && blank(e.postal_code) === postal && street(e.street_address_1) === st) why.push("address");
    if (why.length) out.push({ id: e.id, name: e.display_name, key: e.source_reference ?? "", status: e.listing_status, why });
  }
  return out;
}

const DEFAULT_DECISION = { create: "approve", update: "approve", link: "approve", unchanged: "none", skip: "none", conflict: "hold", held: "hold", reject: "hold" };

/**
 * Classify every source row against a snapshot of the existing listings.
 * Returns one review row per source row with the predicted database outcome,
 * a default decision for the reviewer, and the evidence behind it.
 *   action: create | update | link | unchanged | skip | conflict | held | reject
 */
export function classifyListings(rows, existing, { now = new Date(), staleDays = 365, county = null } = {}) {
  const byKey = new Map();
  const byNamePostal = new Map();
  for (const e of existing) {
    if (e.source_system === SOURCE_SYSTEM && e.source_reference) byKey.set(e.source_reference, e);
    if (!["merged", "suppressed"].includes(e.listing_status)) {
      byNamePostal.set(`${normalizeName(e.display_name)}|${blank(e.postal_code)}`, e);
    }
  }
  const seenKeys = new Set();
  const batchNamePostal = new Map();
  const out = [];
  const inScope = county ? rows.filter((r) => blank(r.county).toLowerCase() === county.toLowerCase()) : rows;

  for (const r of inScope) {
    const key = blank(r.listing_key);
    const base = {
      listing_key: key, display_name: blank(r.display_name), organization_type_code: blank(r.organization_type_code),
      county: blank(r.county), city: blank(r.city), postal_code: blank(r.postal_code),
      source_url: blank(r.source_url), as_of: blank(r.checked_on), provenance: "public_source", confidence: blank(r.confidence),
    };
    const warnings = [];
    const asOf = blank(r.checked_on) ? new Date(`${blank(r.checked_on).slice(0, 10)}T00:00:00Z`) : null;
    if (asOf && !Number.isNaN(asOf.getTime()) && (now - asOf) / 86400000 > staleDays) warnings.push(`as_of older than ${staleDays} days`);
    const emit = (action, reason, extra = {}) => out.push({
      ...base, action, decision: DEFAULT_DECISION[action], reason, existing_id: "", existing_name: "", changes: "", warnings: warnings.join("; "), ...extra,
    });

    const err = contractError(r);
    if (err) { emit("reject", err); continue; }
    if (seenKeys.has(key)) { emit("reject", "duplicate_key_in_batch"); continue; }
    seenKeys.add(key);
    const hold = researchHold(r);
    if (hold) { emit("held", hold); continue; }
    const np = `${normalizeName(r.display_name)}|${blank(r.postal_code)}`;
    if (batchNamePostal.has(np)) { emit("held", `second location, same name and postal code as ${batchNamePostal.get(np)}`); continue; }
    batchNamePostal.set(np, key);

    const mine = byKey.get(key);
    if (mine) {
      const ref = { existing_id: mine.id, existing_name: mine.display_name };
      if (Boolean(mine.is_demo)) { emit("reject", "demo_mismatch", ref); continue; }
      if (["claimed", "claim_pending", "merged"].includes(mine.listing_status)
        || (mine.listing_status === "suppressed" && mine.status_reason !== HIDDEN_REASON)) {
        emit("skip", `listing is ${mine.listing_status}; the import leaves it alone`, ref); continue;
      }
      const changes = fieldChanges(r, mine);
      if (!changes.length) { emit("unchanged", "same facts as the live listing", ref); continue; }
      if (mine.listing_status === "unclaimed" && changes.some((c) => c.field === "display_name")) {
        warnings.push("public name changes");
      }
      emit("update", `${changes.length} field(s) differ`, { ...ref, changes: changes.map((c) => `${c.field}: "${c.from}" -> "${c.to}"`).join("; ") });
      continue;
    }
    const same = byNamePostal.get(np);
    if (same) {
      const ref = { existing_id: same.id, existing_name: same.display_name };
      if (same.source_reference || same.listing_status !== "unclaimed" || Boolean(same.is_demo)) {
        emit("conflict", "matches_existing_listing: same name and postal code, already keyed or claimed; the database rejects it", ref);
      } else {
        emit("link", "unkeyed hand-entered listing takes this key and the CSV facts", ref);
      }
      continue;
    }
    const looks = lookalikes(r, existing);
    if (looks.length) {
      const first = looks[0];
      emit("conflict", `possible duplicate of a listing under another name (${first.why.join(", ")})`, {
        existing_id: looks.map((l) => l.id).join(" "), existing_name: looks.map((l) => l.name).join(" | "),
      });
      continue;
    }
    emit("create", "new listing, loads hidden until published");
  }
  return out;
}

export const REVIEW_COLS = ["decision", "action", "reason", "listing_key", "display_name", "organization_type_code", "county", "city", "postal_code", "provenance", "as_of", "confidence", "source_url", "existing_id", "existing_name", "changes", "warnings", "reviewer_note"];
export const DECISIONS = new Set(["approve", "hold", "none"]);

export function summarize(review) {
  const count = (k) => review.reduce((m, r) => ((m[r[k]] = (m[r[k]] || 0) + 1), m), {});
  return { total: review.length, byAction: count("action"), byDecision: count("decision"), byType: count("organization_type_code") };
}

/**
 * Turn a reviewed file back into load rows. Only `approve` rows load; the
 * decision must be one of approve/hold/none, and an approved row must still
 * pass the contract and match its source row, so an edited review cannot
 * smuggle in a fact that is not in the source file.
 */
export function approvedPayload(reviewRows, sourceRows) {
  const src = new Map(sourceRows.map((r) => [blank(r.listing_key), r]));
  const rows = [];
  const problems = [];
  for (const rv of reviewRows) {
    const d = blank(rv.decision).toLowerCase();
    if (!DECISIONS.has(d)) { problems.push(`${rv.listing_key}: unknown decision "${rv.decision}"`); continue; }
    if (d !== "approve") continue;
    const r = src.get(blank(rv.listing_key));
    if (!r) { problems.push(`${rv.listing_key}: not in the source file`); continue; }
    if (["reject", "skip", "unchanged"].includes(blank(rv.action))) { problems.push(`${rv.listing_key}: action ${rv.action} cannot be approved`); continue; }
    const err = contractError(r);
    if (err) { problems.push(`${rv.listing_key}: ${err}`); continue; }
    if (blank(rv.display_name) !== blank(r.display_name)) { problems.push(`${rv.listing_key}: review name differs from source`); continue; }
    rows.push(toListingPayload(r));
  }
  const keys = rows.map((r) => r.listing_key);
  const dup = keys.find((k, i) => keys.indexOf(k) !== i);
  if (dup) problems.push(`${dup}: approved twice`);
  return { rows, problems };
}

const TAG = "$pd1$";
const dollar = (s) => {
  if (s.includes(TAG)) throw new Error("payload contains the SQL quote tag");
  return `${TAG}${s}${TAG}`;
};

/**
 * SQL for one listings call, run as a platform administrator. Always loads hidden
 * (p_publish = false). `finish` is "commit" for a real load or "rollback" for a dry run.
 */
export function listingsSql({ batch, adminUid, rows, finish = "commit" }) {
  if (!BATCH_RE.test(batch)) throw new Error("bad batch reference");
  if (!UUID_RE.test(adminUid)) throw new Error("admin uid must be a UUID");
  if (!["commit", "rollback"].includes(finish)) throw new Error("finish must be commit or rollback");
  return [
    "begin;",
    `select set_config('request.jwt.claims', '{"sub":"${adminUid}","role":"authenticated"}', true);`,
    "set local role authenticated;",
    `with j as (select public.import_directory_listings('${batch}-listings', ${dollar(JSON.stringify(rows))}::jsonb, false, false) as res)`,
    "select res->>'import_job_id' as import_job_id, res - 'rows' as totals,",
    "  (select jsonb_object_agg(k, n) from (select coalesce(r->>'reason', r->>'outcome') as k, count(*) as n",
    "     from jsonb_array_elements(res->'rows') r group by 1) x) as outcomes,",
    "  res->'rows' as rows from j;",
    `${finish};`,
  ].join("\n");
}

/**
 * Rollback for a load. Before publish there is nothing to undo on the public site: new
 * rows are hidden ("awaiting publication") and stay hidden as long as the job is not
 * published. After publish, this suppresses every listing the job created or linked that
 * is now public. It never deletes, so the import history stays auditable. Field changes
 * on updated rows are restored from the pre-load backup, row by row, if one was wrong.
 */
export function rollbackSql({ adminUid }) {
  if (!UUID_RE.test(adminUid)) throw new Error("admin uid must be a UUID");
  return [
    "-- Rollback after publish. Run with: psql -v job_id=<listings job id> -f rollback.sql",
    "begin;",
    `select set_config('request.jwt.claims', '{"sub":"${adminUid}","role":"authenticated"}', true);`,
    "set local role authenticated;",
    "select count(*) as suppressed from (",
    "  select public.set_directory_listing_status(l.id, 'suppressed', 'Import rolled back')",
    "    from public.organization_directory_listings l",
    "    where l.import_job_id = :'job_id'::uuid and l.listing_status = 'unclaimed') s;",
    "commit;",
  ].join("\n");
}
