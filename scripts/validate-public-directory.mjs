#!/usr/bin/env node
// Deterministic check of data/public-directory/michigan/*.csv (no network by default).
// Usage: node scripts/validate-public-directory.mjs [--check-urls]
import { readFileSync } from "node:fs";

const dir = new URL("../data/public-directory/michigan/", import.meta.url);
const errors = [];
const err = (m) => errors.push(m);
const warnings = [];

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
  return { head, body: body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])), ), raw: body };
}
function load(name, cols) {
  const { head, body, raw } = parseCsv(readFileSync(new URL(name, dir), "utf8"));
  if (head.join() !== cols.join()) err(`${name}: header mismatch`);
  raw.forEach((r, i) => r.length !== cols.length && err(`${name} row ${i + 2}: ${r.length} columns, expected ${cols.length}`));
  return body;
}
const isUrl = (u) => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };
const unique = (name, rows, col) => {
  const seen = new Set();
  for (const r of rows) { if (seen.has(r[col])) err(`${name}: duplicate ${col} ${r[col]}`); seen.add(r[col]); }
};
const today = new Date().toISOString().slice(0, 10);
const dateRe = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
const urls = new Set();

const orgCols = "listing_key,display_name,organization_type_code,mdard_registered,mdard_class,county,street_address,city,state_province,postal_code,public_phone,public_email,website_url,adoption_url,species,ein,source_url,checked_on,confidence,outreach_priority,notes,review_flag".split(",");
const orgs = load("organizations.csv", orgCols);
unique("organizations.csv", orgs, "listing_key");
for (const r of orgs) {
  const k = r.listing_key;
  if (!/^mi-[a-z0-9-]+$/.test(k)) err(`org ${k}: bad key`);
  if (!r.display_name) err(`org ${k}: missing display_name`);
  if (!["shelter", "rescue"].includes(r.organization_type_code)) err(`org ${k}: bad type`);
  if (!["yes", "no", "unknown"].includes(r.mdard_registered)) err(`org ${k}: bad mdard_registered`);
  if (!["", "control", "protection"].includes(r.mdard_class)) err(`org ${k}: bad mdard_class`);
  if (!["high", "medium", "low"].includes(r.confidence)) err(`org ${k}: bad confidence`);
  if (!["A", "B", "C"].includes(r.outreach_priority)) err(`org ${k}: bad priority`);
  if (!["", "non_shelter"].includes(r.review_flag)) err(`org ${k}: bad review_flag`);
  if (r.state_province !== "MI") err(`org ${k}: state must be MI`);
  if (r.postal_code && !/^\d{5}$/.test(r.postal_code)) err(`org ${k}: bad postal_code`);
  if (!dateRe.test(r.checked_on)) err(`org ${k}: bad checked_on`);
  for (const c of ["website_url", "adoption_url", "source_url"]) if (r[c] && !isUrl(r[c])) err(`org ${k}: bad ${c}`);
  if (!r.source_url) err(`org ${k}: missing source_url`);
  if (r.confidence === "high" && !r.website_url) err(`org ${k}: high confidence needs website_url`);
  if (r.public_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.public_email)) err(`org ${k}: bad email`);
  for (const c of ["website_url", "adoption_url", "source_url"]) r[c] && urls.add(r[c]);
}
// Same source_url is allowed (shared MDARD list); duplicate organizations are not.
const addr = new Map();
for (const r of orgs) {
  const a = `${r.display_name}|${r.street_address}|${r.city}`.toLowerCase();
  if (addr.has(a)) err(`org ${r.listing_key}: duplicates ${addr.get(a)}`); addr.set(a, r.listing_key);
}

const evCols = "event_key,title,organizer_listing_key,organizer_name,event_type,starts_at,ends_at,venue,city,county,is_online,event_url,source_url,checked_on,status,notes".split(",");
const events = load("events.csv", evCols);
unique("events.csv", events, "event_key");
const orgKeys = new Set(orgs.map((o) => o.listing_key));
for (const r of events) {
  const k = r.event_key;
  if (!dateRe.test(r.starts_at)) err(`event ${k}: bad starts_at`);
  if (r.ends_at && !dateRe.test(r.ends_at)) err(`event ${k}: bad ends_at`);
  // Time-dependent, so a warning: the import skips events that are over.
  if (r.starts_at.slice(0, 10) < today) warnings.push(`event ${k}: starts in the past (the import skips it)`);
  if (!["adoption", "fundraiser", "clinic"].includes(r.event_type)) err(`event ${k}: bad event_type`);
  if (!["upcoming", "past", "unverified"].includes(r.status)) err(`event ${k}: bad status`);
  if (r.status === "upcoming" && !r.checked_on) err(`event ${k}: upcoming needs checked_on`);
  if (r.organizer_listing_key && !orgKeys.has(r.organizer_listing_key)) err(`event ${k}: unknown organizer_listing_key`);
  for (const c of ["event_url", "source_url"]) { if (!isUrl(r[c])) err(`event ${k}: bad ${c}`); else urls.add(r[c]); }
}

const nwCols = "news_key,published_on,listing_key,headline,outlet,url,summary_own_words,blog_candidate,checked_on".split(",");
const news = load("news.csv", nwCols);
unique("news.csv", news, "news_key");
for (const r of news) {
  if (!orgKeys.has(r.listing_key)) err(`news ${r.news_key}: unknown listing_key`);
  if (!isUrl(r.url)) err(`news ${r.news_key}: bad url`); else urls.add(r.url);
  if (!["yes", "no"].includes(r.blog_candidate)) err(`news ${r.news_key}: bad blog_candidate`);
  if (!r.checked_on) err(`news ${r.news_key}: missing checked_on`);
  if (r.summary_own_words.split(/\s+/).length > 25) err(`news ${r.news_key}: summary over 25 words`);
}

if (process.argv.includes("--check-urls")) {
  const bad = [];
  await Promise.all([...urls].map(async (u) => {
    try {
      const res = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(20000), headers: { "user-agent": "Mozilla/5.0 (compatible; ShelterPawtnersResearch)" } });
      if (res.status >= 400 && res.status !== 403) bad.push(`${res.status} ${u}`);
    } catch (e) { bad.push(`ERR ${u} ${e.cause?.code ?? e.message}`); }
  }));
  bad.forEach((b) => err(`url check: ${b}`));
}
warnings.forEach((w) => console.warn(`warning: ${w}`));
console.log(`orgs ${orgs.length}, events ${events.length}, news ${news.length}, urls ${urls.size}`);
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log("public-directory data OK");
