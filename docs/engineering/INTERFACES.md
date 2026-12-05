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
- **R1 change:** direct client inserts, updates and deletes on the five profile tables (`organization_partner_profiles`, `organization_private_contacts`, `organization_categories`, `organization_social_links`, `organization_business_hours`) are revoked right after the R1 app deploys. Reads stay. This RPC is then the only writer. The logo upload (`organizations.logo_path`) is not affected.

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

These rules apply to direct writes by signed-in clients. Platform administrators, server operations and the service role are not constrained. All existing app paths keep working.

| Table                                     | Refused for clients                                                                                                                               | Code and message                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `pets` (update)                           | changing `created_by`, `shelter_confirmed_at`, `adopted_self_reported`, `is_demo`, `onboarding_submission_id`, `photo_path`, `primary_photo_path` | `42501` `Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server`                         |
| `pets` (insert)                           | setting any of the fields above                                                                                                                   | `42501` `Adoption, demo, onboarding and photo fields are set by the server`                                                  |
| `pets`                                    | a blank `name` or `species` being set                                                                                                             | `23514` `Pet name is required` / `Pet species is required`                                                                   |
| `pet_identifiers`                         | anything other than `verification_status = 'unverified'`, no verifier, `provenance_code = 'guardian_entered'`                                     | `42501` `Identifier verification and provenance are set by the server`                                                       |
| `adoption_verification_requests` (insert) | any status other than `draft`, or any token, delivery, reminder or responder field                                                                | `42501` `A Guardian starts an adoption verification request as a draft; confirmation comes from the shelter or the platform` |
| `adoption_verification_requests` (update) | changing status, token, delivery, reminder or responder fields                                                                                    | `42501` `Verification status and shelter responses are set by the shelter or the platform`                                   |

Guardian flows: onboarding uses `save_guardian_onboarding_pet`, adoption requests use `request_adoption_verification`, and shelters confirm through `respond_to_adoption_verification` (unchanged).

## Not built yet (do not depend on)

- Certified eligibility at claim or redemption.
- Health-record tables: schema-only work on `integration`; never in R1 and never in production without separate approval.
- Pet life status and the compassionate transition (DB-1 B).
- The structured-offer builder RPCs (DB-1 A).
