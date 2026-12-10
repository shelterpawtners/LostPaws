# CL-04: organization directory and verified ownership claims

**Status: APPROVED by the founder 2026-12-06 ([#400](https://github.com/shelterpawtners/LostPaws/issues/400#issuecomment-7463433538)), with the proposed defaults below.** Authority to design: [#325 approval](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7462453479), [#400 activation](https://github.com/shelterpawtners/LostPaws/issues/400#issuecomment-7462461452). Implementation (Claude: schema, RLS, RPCs; Codex: CX-08 UI) starts only after this contract is approved on #400. Not part of the R4 release candidate.

> **Update 2026-12-08:** Directory Phase A (#433) now shows _published partner profiles_ through `public_partner_directory`, which also returns the business logo since R5 C2 (#444). This contract is the next step: listings for businesses that have **not** joined. Keep the two visibly distinct (a listing is never shown as a participating partner).

## Problem

The Royal Oak pilot and Connected Communities need a public list of local businesses, shelters and services **before** those organizations join. A listed business must never look like a participating partner, and a person may manage a business only after the platform verifies their authority.

## What already exists (reused, unchanged in meaning)

| Existing                                                                                                                                                                 | Reused for                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `organizations`, `organization_memberships` (`owner`, `administrator`, `publisher`, `member`; `invited`, `active`, `revoked`)                                            | The participating organization and its people, created only when a claim is approved |
| `organization_access_requests` (`request_type` `membership` or `ownership_claim`; `pending`, `approved`, `declined`, `withdrawn`, `superseded`; reviewer and resolution) | The claim itself and its review                                                      |
| `organization_duplicate_review_cases`, `partner_organization_candidates(...)`                                                                                            | Duplicate matching against existing organizations during claim and onboarding        |
| `source_systems`, `provenance_types`, `import_jobs`                                                                                                                      | Where each listing came from and which batch loaded it                               |
| `organization_locations`, `organization_categories`                                                                                                                      | Address, geography and category of the claimed organization                          |
| `private.audit_events`                                                                                                                                                   | Every listing change, claim decision and membership grant                            |

## Decision: listings are separate from organizations (recommended)

| Option                                                                                                                               | For                                                                                                                                                                              | Against                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. New `organization_directory_listings` table; an organization is created or linked only when a claim is approved (recommended)** | No change to what "active organization" means, so marketplace, offers, RLS and partner badges are untouched. Unclaimed data can be suppressed or purged without touching tenants | One new table and one conversion step                                                                                                                    |
| B. Unclaimed listings as `organizations` rows with a new participation flag                                                          | No new table                                                                                                                                                                     | Every existing `status = 'active'` read (offers, marketplace, `org_read`, partner pages) must learn the flag; high regression and false-affiliation risk |

## Minimal schema delta (option A)

**`public.organization_directory_listings`** (new)

| Column                                                                                                                                                   | Notes                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `id uuid pk`                                                                                                                                             |                                                                 |
| `listing_status text`                                                                                                                                    | `unclaimed`, `claim_pending`, `claimed`, `suppressed`, `merged` |
| `display_name`, `organization_type_code` (fk `organization_types`), `category_code`                                                                      | Public-safe facts only                                          |
| `website_url`, `public_phone`, `street_address_1`, `city`, `state_province`, `postal_code`, `country_code`, `latitude`, `longitude`                      | Public business facts; no personal data                         |
| `normalized_name text` generated, unique partial index on `(normalized_name, postal_code)` where status not in `merged`, `suppressed`                    | Duplicate guard                                                 |
| `source_system_id` (fk), `source_reference text`, `import_job_id` (fk, null for manual), `provenance_code` (fk `provenance_types`), `source_observed_at` | Provenance; unique `(source_system_id, source_reference)`       |
| `organization_id uuid` (fk `organizations`, null until claimed or linked)                                                                                | Unique when not null                                            |
| `merged_into_listing_id uuid`                                                                                                                            | With `merged` only                                              |
| `is_demo boolean`                                                                                                                                        | Demo isolation as elsewhere                                     |
| `created_by`, `created_at`, `updated_at`                                                                                                                 |                                                                 |

**`public.organization_access_requests`** (changed)

- Add `directory_listing_id uuid` (fk). `organization_id` becomes nullable; check: exactly one of `organization_id`, `directory_listing_id` for `ownership_claim`; `membership` still needs `organization_id`.
- Add `claimant_role_title text` (their role at the business) and `verification_method text` (`business_email_domain`, `phone_callback`, `document_review`, `platform_known`), set by the reviewer.
- One pending claim per requester per listing (unique partial index).

**`private.organization_claim_evidence`** (new, administrators only): `access_request_id`, `evidence_kind`, `storage_path` (private bucket), `notes`, `submitted_at`. Never readable by the claimant's organization or other users.

## Interfaces

| RPC                                                                                                                                                                   | Who                        | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public_directory_listings(p_query text = null, p_city text = null, p_postal_code text = null, p_category text = null, p_community_id uuid = null, p_limit int = 50)` | anon, authenticated        | `unclaimed`, `claim_pending` and `claimed` listings only; never `suppressed`/`merged`, never demo unless the demo flag matches. Returns `listing_id, display_name, category, city, state_province, postal_code, website_url, public_phone, listing_status, organization_id` (`organization_id` only when `claimed`) and `is_participating` (true only when the linked organization is `active`)                                                                                                |
| `submit_organization_claim(p_listing_id uuid, p_role_title text, p_message text = null)`                                                                              | authenticated              | Creates a pending `ownership_claim`; listing becomes `claim_pending`. No membership is granted. Same request again → existing id, `changed = false`. Claiming a `claimed` listing → `23514` `This business is already managed. Ask its team for access` (hint `already_claimed`); `suppressed`/`merged` → `23514` hint `listing_unavailable`                                                                                                                                                   |
| `attach_claim_evidence(p_request_id uuid, p_evidence_kind text, p_storage_path text)`                                                                                 | the claimant, pending only | Writes `private.organization_claim_evidence`                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `withdraw_organization_claim(p_request_id uuid)`                                                                                                                      | the claimant               | `withdrawn`; listing returns to `unclaimed` when no other claim is pending                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `review_organization_claim(p_request_id uuid, p_decision text, p_verification_method text = null, p_note text = null, p_existing_organization_id uuid = null)`        | platform administrators    | `approve` needs `p_verification_method`. In one transaction: create the organization from the listing (status `draft`, so the owner completes onboarding before it can publish) **or** link `p_existing_organization_id` after a duplicate review; insert the claimant's `owner` membership (`active`); set the listing `claimed` with `organization_id`; mark other pending claims on the listing `superseded`; audit. `decline` needs a note. Repeating a decision returns `changed = false` |
| `upsert_directory_listing(p_listing jsonb)`, `set_directory_listing_status(p_listing_id, p_status, p_reason)`                                                         | platform administrators    | Manual curation; CSV loads go through `import_jobs` later (separate approval: no production listing ingestion is authorized)                                                                                                                                                                                                                                                                                                                                                                   |

## Access matrix

| Actor                                           | Listings                  | Claims                                                                                                          | Evidence                                           | Membership                                       |
| ----------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------ |
| Anonymous                                       | Read public listings      | None                                                                                                            | None                                               | None                                             |
| Signed-in claimant                              | Read public listings      | Create, read and withdraw own                                                                                   | Add to own pending claim; cannot read back others' | None until approved                              |
| Member of another organization                  | Read public listings      | None on others' claims                                                                                          | None                                               | None                                             |
| Owner/administrator of the claimed organization | Read public listings      | Read `membership` requests to their organization (existing policy); not the original ownership claim's evidence | None                                               | Existing membership management                   |
| Platform administrator                          | All, including suppressed | All, review                                                                                                     | All                                                | Granted only through `review_organization_claim` |

Direct table writes by clients are refused (RPCs only, `security definer`, `search_path = ''`).

## Rejection behaviour (tested)

- Anonymous claim → `42501`.
- Claimant approves own claim, or a non-administrator calls `review_organization_claim` → `42501`.
- Claim on a `claimed` listing → `23514` `already_claimed`; second pending claim by the same user → same id, `changed = false`; a different user's competing claim stays pending and is `superseded` when one is approved.
- Claimant reads another user's claim or any evidence → no rows.
- Approved claimant gains membership only in the claimed organization; other tenants' offers, drafts and members remain invisible (cross-tenant tests).
- Suppressed or merged listings never appear publicly; demo listings never appear with live data.

## Acceptance criteria

1. Migration-only change; clean replay; full pgTAP suite passes.
2. pgTAP covers every row of the access matrix and every rejection above, plus approve-creates-organization and approve-links-existing, idempotent repeats and audit rows.
3. `INTERFACES.md` section and regenerated types in the same PR.
4. Synthetic local fixtures only. No real listings, invitations or claims; no hosted writes.
5. CX-08 receives the contract after merge to `integration` (post R4 freeze).

## Parked for the founder

- **P-CL04-1:** Which verification methods may approve a claim without a document (for example a matching business email domain alone). Default proposed: domain match **plus** administrator review; no automatic approval.
- **P-CL04-2:** Whether a newly claimed organization goes live immediately or after onboarding review. Default proposed: `draft` until onboarding is complete (existing partner flow).
- **P-CL04-3 (resolved 2026-12-10, #513):** superseded by the founder's **reviewed batch import** decision. Agents research public, organization-level facts into `data/public-directory/**` CSVs; the founder approves each batch as a PR; an administrator loads it through `import_jobs` (PD-1 below). Loading into production, showing real names, invitations and social posts stay owner-gated per batch.

## PD-1: reviewed batch import and public-source events (#513)

Migration `20261210170000_pd1_public_directory_import.sql`, tests `supabase/tests/pd1_public_directory_import.sql`.

| Interface | Who | Behaviour |
| --- | --- | --- |
| `import_directory_listings(p_batch_reference text, p_rows jsonb, p_publish bool = false, p_is_demo bool = false) → jsonb` | platform administrators | Rows shaped like `organizations.csv` (keys = CSV headers). Key = source system `public_research` + `listing_key` (stored in `source_reference`); `source_url` goes to the new `source_url` column; `checked_on` → `source_observed_at`; provenance `public_source`. One `import_jobs` row (organization-less, `import_type = directory_listings`) with totals, `records_unchanged`, `records_skipped`, `error_summary` and per-row `result_detail`. Outcomes: `created`, `linked` (unkeyed hand-curated unclaimed listing with same name + postal code), `updated`, `unchanged`, `skipped` (claimed, claim_pending, merged or admin-suppressed: never overwritten), `rejected` with a reason. New rows load hidden (`suppressed`, reason `Imported from public sources; awaiting publication`) unless `p_publish`. |
| `import_public_source_events(p_batch_reference, p_rows, p_publish = false, p_is_demo = false) → jsonb` | platform administrators | Rows shaped like `events.csv`; organizer must already be listed (`organizer_listing_key`). `event_type` adoption_event / fundraiser / clinic → existing categories. Past or cancelled new events are skipped; a cancelled existing event is suspended. New events load as drafts unless `p_publish`. |
| `publish_directory_import(p_import_job_id uuid) → jsonb` | platform administrators | Shows a job's hidden listings (→ `unclaimed`) or publishes its draft events. Idempotent; a listing colliding with a visible one stays hidden and is reported. Publish the listings job before its events job. |
| `public_directory_listing(p_listing_id)` (CB15, same signature) | anon, authenticated | Reused for unclaimed listings. `source_reference` now returns `source_url`, else a URL-shaped `source_reference`; the import key never reaches the page. |
| `events` (direct select, existing RLS) | anon, authenticated | New columns `source_kind` (`member` / `public_source`), `directory_listing_id`, `source_url`, `event_url`, `source_observed_at`, `source_system_id`, `source_reference`, `import_job_id`. A public-source event has no `organization_id`, belongs to a listing and is public only while active, published and its listing is public (`directory_listing_is_public`). Members cannot write public-source events; member events are unchanged. |

**For Codex PD-3 (Directory and Events screens):** read listings through `public_directory_listings` / `public_directory_listing`; select the new event columns and label every `source_kind = 'public_source'` event "Listed from public sources" with its `source_url` and `source_observed_at`, linking the organizer via `directory_listing_id` to its listing page. The Events page already lists any active published event, so PD-3 labelling must ship before any batch is published in production. A shelter vs rescue filter on the list read is not in PD-1 (P5 owns that contract). Note for PR #514: the README maps `source_url → source_reference`; PD-1 uses `listing_key` as the import key and keeps `source_url` separately.
