import { describe, expect, it } from "vitest";
import {
  HIDDEN_REASON, REVIEW_COLS, approvedPayload, classifyListings, listingsSql, localToIso, parseCsv, rollbackSql, toCsv, toListingPayload,
} from "./lib/public-directory-import.mjs";

const ADMIN = "00000000-0000-4000-8000-000000000001";
const NOW = new Date("2026-12-16T12:00:00Z");
const row = (over = {}) => ({
  listing_key: "mi-oakland-new-rescue", display_name: "New Rescue", organization_type_code: "rescue", county: "Oakland",
  street_address: "100 Main St", city: "Royal Oak", state_province: "MI", postal_code: "48067", public_phone: "(248) 555-0100",
  public_email: "Hello@NewRescue.org", website_url: "https://newrescue.org/", source_url: "https://newrescue.org/about",
  checked_on: "2026-12-11", confidence: "high", review_flag: "", ...over,
});
const live = (over = {}) => ({
  id: "11111111-1111-4111-8111-111111111111", display_name: "New Rescue", organization_type_code: "rescue",
  street_address_1: "100 Main St", city: "Royal Oak", state_province: "MI", postal_code: "48067", public_phone: "(248) 555-0100",
  public_email: "hello@newrescue.org", website_url: "https://newrescue.org/", source_url: "https://newrescue.org/about",
  source_observed_at: "2026-12-11T00:00:00+00:00", source_system: "public_research", source_reference: "mi-oakland-new-rescue",
  listing_status: "unclaimed", status_reason: null, is_demo: false, ...over,
});
const one = (r, existing = [], opts = {}) => classifyListings([r], existing, { now: NOW, ...opts })[0];

describe("classifyListings", () => {
  it("creates a new listing with provenance and its as-of date", () => {
    const r = one(row());
    expect(r).toMatchObject({ action: "create", decision: "approve", provenance: "public_source", as_of: "2026-12-11", source_url: "https://newrescue.org/about" });
  });

  it("is unchanged when the keyed live listing has the same facts (idempotent re-run)", () => {
    expect(one(row(), [live()])).toMatchObject({ action: "unchanged", decision: "none" });
  });

  it("reports field changes on a keyed listing", () => {
    const r = one(row({ public_phone: "(248) 555-0199", checked_on: "2026-12-15" }), [live()]);
    expect(r.action).toBe("update");
    expect(r.changes).toContain('public_phone: "(248) 555-0100" -> "(248) 555-0199"');
    expect(r.changes).toContain("checked_on");
  });

  it("skips claimed and manually suppressed listings, as the database does", () => {
    expect(one(row(), [live({ listing_status: "claimed" })]).action).toBe("skip");
    expect(one(row(), [live({ listing_status: "suppressed", status_reason: "Closed" })]).action).toBe("skip");
    expect(one(row({ city: "Ferndale" }), [live({ listing_status: "suppressed", status_reason: HIDDEN_REASON })]).action).toBe("update");
  });

  it("links an unkeyed hand-entered listing with the same name and postal code", () => {
    const r = one(row(), [live({ source_system: null, source_reference: null })]);
    expect(r).toMatchObject({ action: "link", existing_id: live().id });
  });

  it("flags matches_existing_listing when the same-name listing is already keyed", () => {
    const r = one(row(), [live({ source_system: null, source_reference: "https://romi.gov/" })]);
    expect(r).toMatchObject({ action: "conflict", decision: "hold" });
    expect(r.reason).toContain("matches_existing_listing");
  });

  it("flags a listing that is live under another name (same phone or address)", () => {
    const r = one(row({ listing_key: "mi-oakland-royal-oak-animal-shelter", display_name: "Royal Oak Animal Shelter (City of Royal Oak)" }),
      [live({ display_name: "Royal Oak Animal Shelter", source_reference: "https://romi.gov/", source_system: null })]);
    expect(r.action).toBe("conflict");
    expect(r.reason).toMatch(/another name \(phone, website, address\)/);
  });

  it("does not treat a shared host like facebook.com as a duplicate", () => {
    const r = one(row({ website_url: "https://facebook.com/newrescue", public_phone: "", street_address: "" }),
      [live({ display_name: "Other Rescue", source_reference: "mi-x-other", website_url: "https://www.facebook.com/other", public_phone: "", street_address_1: "" })]);
    expect(r.action).toBe("create");
  });

  it("holds research-flagged, low-confidence and second-location rows", () => {
    const rows = [row({ review_flag: "non_shelter", listing_key: "mi-a-one" }), row({ confidence: "low", listing_key: "mi-a-two" }),
      row({ listing_key: "mi-a-three" }), row({ listing_key: "mi-a-four", street_address: "9 Elm" })];
    const out = classifyListings(rows, [], { now: NOW });
    expect(out.map((r) => r.action)).toEqual(["held", "held", "create", "held"]);
    expect(out[3].reason).toContain("second location");
  });

  it("rejects rows that break the PD-1 contract and duplicate keys", () => {
    expect(one(row({ listing_key: "Bad Key" })).reason).toBe("invalid_listing_key");
    expect(one(row({ organization_type_code: "clinic" })).reason).toBe("unsupported_organization_type");
    expect(one(row({ source_url: "" })).reason).toBe("missing_source_url");
    expect(one(row({ checked_on: "" })).reason).toBe("invalid_checked_on");
    const dup = classifyListings([row(), row({ postal_code: "48073" })], [], { now: NOW });
    expect(dup[1]).toMatchObject({ action: "reject", reason: "duplicate_key_in_batch" });
  });

  it("filters by county and warns on stale as-of dates", () => {
    const out = classifyListings([row(), row({ listing_key: "mi-wayne-x", county: "Wayne" })], [], { now: NOW, county: "oakland" });
    expect(out).toHaveLength(1);
    expect(one(row({ checked_on: "2025-01-01" })).warnings).toContain("as_of older than 365 days");
  });
});

describe("review round trip", () => {
  it("loads only approved rows, from the source file's facts", () => {
    const src = [row(), row({ listing_key: "mi-oakland-other", display_name: "Other", postal_code: "48073" })];
    const review = parseCsv(toCsv(classifyListings(src, [], { now: NOW }), REVIEW_COLS));
    review[1].decision = "hold";
    const { rows, problems } = approvedPayload(review, src);
    expect(problems).toEqual([]);
    expect(rows).toEqual([toListingPayload(src[0])]);
    expect(rows[0].public_email).toBe("hello@newrescue.org");
    expect(rows[0]).not.toHaveProperty("county");
  });

  it("refuses unknown decisions, edited names and approving a reject", () => {
    const src = [row()];
    const base = classifyListings(src, [], { now: NOW })[0];
    expect(approvedPayload([{ ...base, decision: "yes" }], src).problems[0]).toContain("unknown decision");
    expect(approvedPayload([{ ...base, display_name: "Renamed" }], src).problems[0]).toContain("name differs");
    expect(approvedPayload([{ ...base, action: "reject" }], src).problems[0]).toContain("cannot be approved");
    expect(approvedPayload([{ ...base, listing_key: "mi-x-missing" }], src).problems[0]).toContain("not in the source");
  });

  it("round-trips commas, quotes and newlines through the CSV", () => {
    const rows = [{ a: 'He said "hi", then left', b: "line1\nline2" }];
    expect(parseCsv(toCsv(rows, ["a", "b"]))).toEqual(rows);
  });
});

describe("SQL", () => {
  it("always loads hidden and can roll back for a dry run", () => {
    const sql = listingsSql({ batch: "mi-2026-12-b2", adminUid: ADMIN, rows: [toListingPayload(row())], finish: "rollback" });
    expect(sql).toContain("import_directory_listings('mi-2026-12-b2-listings'");
    expect(sql).toContain("::jsonb, false, false)");
    expect(sql.trim().endsWith("rollback;")).toBe(true);
  });

  it("refuses a payload that could close the quote tag, a bad uid or batch", () => {
    expect(() => listingsSql({ batch: "mi-b2x", adminUid: ADMIN, rows: [{ display_name: "x$pd1$y" }] })).toThrow("quote tag");
    expect(() => listingsSql({ batch: "mi-b2x", adminUid: "nope", rows: [] })).toThrow("UUID");
    expect(() => listingsSql({ batch: "Bad Batch", adminUid: ADMIN, rows: [] })).toThrow("batch");
  });

  it("rolls back by suppressing the job's public listings, never deleting", () => {
    const sql = rollbackSql({ adminUid: ADMIN });
    expect(sql).toContain("set_directory_listing_status");
    expect(sql).not.toMatch(/\bdelete\b/i);
  });

  it("adds the Michigan offset to local event times", () => {
    expect(localToIso("2027-02-20T19:00")).toBe("2027-02-20T19:00:00-05:00");
    expect(localToIso("2027-06-13")).toBe("2027-06-13T00:00:00-04:00");
  });
});
