# Database interfaces

The single source of truth for the database contracts the application builds against on the `integration` branch. The database owner (Claude) updates this file and `supabase/types/database.ts` in the same PR as every migration. Application code (Codex) relies only on what is written here; ask on #253 or #311 for anything missing.

- **Types:** `supabase/types/database.ts`, generated from a clean local replay of `integration`. Regenerate with `bash scripts/supabase-cli.sh gen types typescript --local --schema public > supabase/types/database.ts`. Do not edit by hand.
- **Calling convention:** all writes go through the RPCs below (`supabase.rpc(...)`). New tables are read-only to clients (RLS: active members of the owning organization). Nothing new is readable anonymously unless stated.
- **Server-owned fields:** ids, revisions, timestamps, `is_demo`, verification and provenance are set by the server. Never send them.

## Error convention

Every operation raises a PostgreSQL error with a stable `code`. Branch on the code, and on the exact message only where it is listed.

| Code    | Meaning                                                                                             | What the app does                                        |
| ------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `42501` | Not signed in, not authorized, or not found (one answer, so other tenants' ids are never disclosed) | Show a role or permission message; keep the user's input |
| `22023` | Invalid input (bad field, unknown action, missing revision)                                         | Show the message next to the form                        |
| `23514` | A business rule refused the change (inactive side, retired item, invalid benefit shape)             | Show the message                                         |
| `23503` | A referenced record does not exist for this organization and side                                   | Reload the choices                                       |
| `23505` | Duplicate (for example an active group name already used)                                           | Show the message                                         |
| `40001` | Stale: the record changed since it was read                                                         | Keep the user's edits and offer a reload                 |

## Status

S structures · O secure operations · A app connected · I integrated end to end locally · P in production.

| Capability                            | S   | O   | A   | I   | P   | Notes                                            |
| ------------------------------------- | --- | --- | --- | --- | --- | ------------------------------------------------ |
| Business market sides (Pets / People) | ●   | ●   | ○   | ○   | ○   | Ships in R1                                      |
| Business catalog: groups and items    | ●   | ●   | ○   | ○   | ○   | Ships in R1; screens in APP-1                    |
| Side-aware discovery categories       | ●   | ◐   | ○   | ○   | ○   | No category seeds yet                            |
| Atomic business profile save          | ●   | ●   | ●   | ●   | ○   | M3 editor; R1 removes direct table writes        |
| Structured offers (scope, benefits)   | ●   | ○   | ○   | ○   | ○   | Builder RPCs in DB-1 A after the demo rebaseline |
| Claim-time evidence                   | ●   | ○   | ○   | ○   | ○   | Private; written only by the future claim RPC    |
| Pet and Guardian integrity            | ●   | ●   | ●   | ◐   | ○   | Existing app paths unchanged                     |
| Co-Guardians and transfer             | ●   | ●   | ○   | ○   | ○   | DB-1 B; not in R1                                |
| Pet life and record status            | ●   | ●   | ○   | ○   | ○   | DB-1 B; not in R1                                |
| Death report and transition (data)    | ●   | ●   | ○   | ○   | ○   | DB-1 B; no eligibility effect                    |
| Canonical adoption record             | ●   | ●   | ○   | ○   | ○   | DB-1 B; shelter and administrator paths          |

## Business market sides

Reference table `market_sides` (anyone may read): `code` is `pets` or `people`, mapped to the legacy `offers.channel` values `pet` and `rave`.

**`set_organization_market_side(p_organization_id uuid, p_market_side text, p_action text, p_reason text = null)`**
→ `(result_status text, result_revision int, changed bool)`

- `p_action`: `activate`, `pause` or `end`. Repeating the current state returns `changed = false`.
- Owner or administrator only. Only active business organizations can activate a side.
- Read state from `organization_market_sides` (members) and history from `organization_market_side_events`.

## Business catalog

Tables `catalog_item_groups`, `catalog_items` and their immutable `*_revisions` (members read). Groups are `active` or `retired`; items are `draft`, `active` or `retired`. A retired item is restored to `draft` and must be activated again. Nothing is ever deleted.

| RPC                                                                                                                                                                                                  | Returns                                                      | Notes                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `create_catalog_item_group(p_organization_id, p_market_side, p_name, p_taxonomy_category_id = null, p_sort_order = 0, p_request_id = null)`                                                          | `(group_id, group_revision, changed)`                        | Same `p_request_id` and details returns the same group with `changed = false`; different details with a reused id raise `22023` |
| `update_catalog_item_group(p_group_id, p_expected_revision, p_name, p_taxonomy_category_id, p_sort_order)`                                                                                           | same                                                         | Send every editable field. Stale revision raises `40001`                                                                        |
| `set_catalog_item_group_status(p_group_id, p_action, p_reason = null, p_remap_taxonomy = false, p_taxonomy_category_id = null)`                                                                      | `(group_status, group_revision, changed, active_item_count)` | `p_action`: `retire` or `restore`; a category remap is allowed only with a restore                                              |
| `create_catalog_item(p_organization_id, p_market_side, p_display_name, p_kind = 'service', p_item_group_id = null, p_taxonomy_category_id = null, p_initial_status = 'active', p_request_id = null)` | `(item_id, item_revision, item_status, changed)`             | `p_kind`: `product` or `service`; starts `draft` or `active`                                                                    |
| `update_catalog_item(p_item_id, p_expected_revision, p_display_name, p_kind, p_item_group_id, p_taxonomy_category_id)`                                                                               | same                                                         | Kind changes only while draft. Stale revision raises `40001`                                                                    |
| `set_catalog_item_status(p_item_id, p_action, p_reason = null)`                                                                                                                                      | `(item_status, item_revision, changed)`                      | `p_action`: `activate`, `retire` or `restore`                                                                                   |

Owner, administrator or publisher may write; members read. The organization's side must be active to create, activate or restore.

## Business profile save

**`save_partner_profile(p_organization_id uuid, p_profile jsonb, p_expected_updated_at timestamptz = null, p_publication text = null)`**
→ `(profile_updated_at timestamptz, publication_status text)`

- **Revision token:** read `organization_partner_profiles.updated_at` **before** reading the sections, send it back as `p_expected_updated_at`, and replace it with the returned `profile_updated_at` after each save.
  - `null` means "create a new profile". If one already exists: `22023` with the exact message `A save of an existing profile states the revision it read`. Treat it as stale.
  - A non-null token for a profile that was changed or deleted: `40001`, message `The profile changed since it was read`. Nothing is re-created.
- **Sections** (send only what changed): copy fields (`public_description`, `public_about`, `business_model`, `public_booking_url`, `public_order_url`, `public_service_area`, `species_served` as an array, where `null` clears it), `social_links`, `hours`, `organization` (`website_url`, `public_email`, `public_phone`), `contacts`, `categories` (array of category ids, replacing the set).
- **Roles:** publishers may send copy, `social_links` and `hours`. `organization`, `contacts` and `categories` need an owner or administrator, otherwise `42501`.
- **Publication:** `p_publication` is `publish`, `unpublish` or `null`. Suspended or removed profiles cannot change publication: `42501`.
- **R1 change:** direct client inserts, updates and deletes on the five profile tables (`organization_partner_profiles`, `organization_private_contacts`, `organization_categories`, `organization_social_links`, `organization_business_hours`) are revoked right after the R1 app deploys. Reads stay. This RPC is then the only writer. The logo upload (`organizations.logo_path`) is not affected. Migration `20261205170000_r1_profile_client_write_cutover`; a direct client write raises `42501`. The legacy `publish_partner_profile` RPC stops working for clients: publish with `p_publication` instead.

## Structured offers (read-only for now)

Tables: `offer_market_sides`, `offer_version_scopes`, `offer_version_scope_items`, `offer_version_scope_group_confirmations`, `offer_version_benefit_policies`, `offer_version_benefits`. Members of the owning organization can read them. Clients cannot write them.

- **Scope:** `scope_kind` is `all`, `group` (one catalog group, covering its items that are active when evaluated) or `items` (one row means one item, several rows mean several items).
- **Benefits:** one `standard` and one `certified` row per version.
  - `benefit_kind` is `percent_off` (`percent_bps`, 1–10000), `amount_off` (`amount_minor` plus `currency_code`), `free_item` (`reward_quantity` plus a free item) or `buy_x_get_y` (`buy_quantity`, `reward_quantity`, `get_discount_bps`).
  - `reward_form` on the policy:
    - `doubled`: certified free quantity exactly twice the standard, same purchase.
    - `certified_only`: free-item or buy-one only.
    - `greater_value`: same kind and currency, certified strictly greater.
- **Changing next (approved, DB-1 A after the demo rebaseline):**
  - `market_side` becomes a required column on `offers`, and `offer_market_sides` is retired.
  - Builder, publish and preview RPCs replace the legacy offer commands.
  - A public structured-offer view is added.
  - Build offer-builder screens against typed fixtures until then.

## Claim-time evidence

`offer_claim_evidence_snapshots` is private. No client can read or write it. It is written only by the future claim RPC.

## Pet and Guardian integrity

These rules apply to direct writes by signed-in clients. Platform administrators, server operations and the service role are not constrained, except where a row says otherwise. All existing app paths keep working.

| Table                                     | Refused for clients                                                                                                                               | Code and message                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `pets` (update)                           | changing `created_by`, `shelter_confirmed_at`, `adopted_self_reported`, `is_demo`, `onboarding_submission_id`, `photo_path`, `primary_photo_path` | `42501` `Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server`                         |
| `pets` (insert)                           | any direct insert (DB-1 B): pets are created by `save_guardian_onboarding_pet`                                                                    | `42501` (permission denied)                                                                                                  |
| `pets` (update, everyone incl. admins)    | changing `life_status`, `record_status`, their `*_changed_at`, `status_revision` or `guardianship_revision`                                       | `42501` `Life and record status are set by the server`                                                                       |
| `guardianships`                           | any direct insert, update or delete (DB-1 B)                                                                                                      | `42501` (permission denied)                                                                                                  |
| `pets`                                    | a blank `name` or `species` being set                                                                                                             | `23514` `Pet name is required` / `Pet species is required`                                                                   |
| `pet_identifiers`                         | anything other than `verification_status = 'unverified'`, no verifier, `provenance_code = 'guardian_entered'`                                     | `42501` `Identifier verification and provenance are set by the server`                                                       |
| `adoption_verification_requests` (insert) | any status other than `draft`, or any token, delivery, reminder or responder field                                                                | `42501` `A Guardian starts an adoption verification request as a draft; confirmation comes from the shelter or the platform` |
| `adoption_verification_requests` (update) | changing status, token, delivery, reminder or responder fields                                                                                    | `42501` `Verification status and shelter responses are set by the shelter or the platform`                                   |

Guardian flows: onboarding uses `save_guardian_onboarding_pet`, adoption requests use `request_adoption_verification`, and shelters confirm through `respond_to_adoption_verification` (unchanged).

Who can read (DB-1 B): every pet, identifier, lifecycle, media and pet-photo policy uses one rule, `private.is_active_guardian`: a guardianship row with `status = 'active'` and no `ended_at`. Reads allow the primary and co-Guardians; Passport edits, photo uploads and deletes allow the primary only (unchanged). A pet's creator no longer reads it after handing it over. `save_guardian_onboarding_pet` refuses (`42501`) a resubmission by someone who is no longer the pet's primary.

## Guardianship, life status and adoption (DB-1 B)

On `integration` only, after the R1 cut. Not in R1. All writes are RPCs; every new table is read-only to signed-in clients and invisible to anonymous callers. Each change also writes a row to `pet_guardian_events` (the pet's history) and to the platform audit log.

**Reads**

| Table                                          | Who reads                                                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `guardianships`                                | Your own rows (current and past); the active primary also sees the pet's other rows                    |
| `pets.life_status`, `record_status`, revisions | As `pets`. `life_status`: `living` or `deceased`. `record_status`: `active`, `archived` or `withdrawn` |
| `pet_guardian_events`                          | Active Guardians of the pet, administrators                                                            |
| `guardianship_invitations`                     | The pet's active primary, whoever responded, administrators. No token is stored here                   |
| `pet_death_records`                            | Active Guardians of the pet, administrators                                                            |
| `pet_compassionate_transitions`                | The Guardian the row belongs to (even after their guardianship ends), administrators                   |
| `pet_adoption_records`, `..._record_sources`   | Active Guardians of the pet, administrators                                                            |
| `adoption_evidence_reviews`                    | The submitter, the pet's active primary, administrators                                                |

`guardianships` gains `id`, `start_reason` (`onboarding`, `invitation`, `transfer`, `administrator`, `server`, `legacy`), `started_by`, `end_reason` (`left`, `removed_by_primary`, `transferred`, `promoted`, `administrator`, `server`, `legacy`), `ended_by` and `invitation_id`. A pet has at most one open primary.

**Co-Guardians and transfer** (D-042: one primary, optional co-Guardians, transfer by invitation; no dispute or legal flow)

| RPC                                                                                      | Returns                                                | Notes                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_guardianship_invitation(p_pet_id, p_invitation_kind)`                            | `(invitation_id, invitation_token, expires_at)`        | Primary only. Kind `co_guardian` or `primary_transfer`. The token is shown once; the Guardian shares the link. Expires in 14 days. A new transfer invitation replaces the open one          |
| `guardianship_invitation_by_token(p_token)`                                              | `(invitation_kind, pet_name, pet_species, expires_at)` | Signed-in preview. No row means unavailable                                                                                                                                                 |
| `accept_guardianship_invitation(p_token)`                                                | `(result, pet_id, relationship, guardianship_id)`      | `result`: `accepted`, `already_guardian` or `unavailable`. Accepting your own: `23514`. A transfer ends the former primary's guardianship (`transferred`) and closes their open invitations |
| `decline_guardianship_invitation(p_token)`                                               | `text`: `declined` or `unavailable`                    | The invitee declines                                                                                                                                                                        |
| `revoke_guardianship_invitation(p_invitation_id, p_reason = null)`                       | `(invitation_status, changed)`                         | Primary or administrator                                                                                                                                                                    |
| `end_guardianship(p_guardianship_id, p_reason = null)`                                   | `(guardianship_status, changed)`                       | A co-Guardian leaves; the primary removes a co-Guardian; an administrator ends any (reason required). A primary leaving: `23514`, use a transfer                                            |
| `set_pet_record_status(p_pet_id, p_action, p_expected_revision = null, p_reason = null)` | `(record_status, status_revision, changed)`            | `archive` / `restore` by the primary or an administrator; `withdraw` and restoring a withdrawn record by an administrator with a reason. Stale revision: `40001`                            |

An archived or withdrawn record takes no invitations. A pet reported as deceased cannot be transferred.

**Death report and compassionate transition** (D-042 (5))

| RPC                                                                                          | Returns                                                                   | Notes                                                                                                                                                     |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `report_pet_death(p_pet_id, p_death_date, p_note = null)`                                    | `(death_record_id, review_status, life_status, status_revision, changed)` | Primary only. The pet becomes `deceased` at once; the report is `pending`. Same date again: `changed = false`. A different date corrects a pending report |
| `withdraw_pet_death_report(p_death_record_id, p_reason = null)`                              | `(review_status, life_status, status_revision, changed)`                  | Primary, pending reports only. The pet is `living` again                                                                                                  |
| `review_pet_death_report(p_death_record_id, p_decision, p_death_date = null, p_note = null)` | same                                                                      | Administrator. `verify` (may correct the date) or `reject` (note required; the pet is `living` again)                                                     |

`pet_death_records` keeps three dates apart: `death_date` (actual), `reported_at` and `verified_at`. `pet_compassionate_transitions` has one row per guardianship active at the report: `starts_on` is the date of death and `ends_on` one year later. A withdrawal or rejection marks the rows `cancelled`. **These rows have no eligibility, claim, reward or access effect.** Show them as information only.

**Canonical adoption record**

One verified `pet_adoption_records` row per pet, fed by two paths. Each contribution is a `pet_adoption_record_sources` row with its provenance (`shelter_verified` or `platform_admin`).

- **Shelter path:** unchanged. When a shelter confirms through `respond_to_adoption_verification`, the record is created or corroborated automatically. Confirmed requests from before DB-1 B are backfilled.
- **Administrator path:**

| RPC                                                                                                                                          | Returns                                        | Notes                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `submit_adoption_evidence(p_pet_id, p_shelter_name, p_evidence_kind, p_claimed_adoption_date = null, p_evidence_path = null, p_note = null)` | `(evidence_review_id, review_status, changed)` | Primary only. Kind: `adoption_contract`, `adoption_receipt`, `shelter_letter`, `microchip_transfer` or `other`. Upload the file first to `adoption-evidence/<your user id>/...`. One pending review per pet (`23505`); an already verified adoption: `23514` |
| `review_adoption_evidence(p_evidence_review_id, p_decision, p_adoption_date = null, p_note = null, p_shelter_organization_id = null)`        | `(review_status, adoption_record_id, changed)` | Administrator. `verify` or `reject` (note required). Administrators can read the evidence files                                                                                                                                                              |
| `revoke_pet_adoption_record(p_adoption_record_id, p_reason)`                                                                                 | `(record_status, changed)`                     | Administrator, reason required. The Guardian may then submit evidence again                                                                                                                                                                                  |

When both paths give a date, the higher-trust source sets `adoption_date` (`date_provenance_code` says which) and a disagreement sets `date_conflict`. `pets.shelter_confirmed_at` is unchanged and still set by the shelter path. Nothing reads the canonical record for eligibility yet.

## Not built yet (do not depend on)

- Certified eligibility at claim or redemption.
- Health-record tables: schema-only work on `integration`; never in R1 and never in production without separate approval.
- Any eligibility, claim or reward use of the compassionate transition or the canonical adoption record.
- The structured-offer builder RPCs (DB-1 A).
