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

| Capability                            | S   | O   | A   | I   | P   | Notes                                          |
| ------------------------------------- | --- | --- | --- | --- | --- | ---------------------------------------------- |
| Business market sides (Pets / People) | ●   | ●   | ○   | ○   | ○   | Ships in R1                                    |
| Business catalog: groups and items    | ●   | ●   | ○   | ○   | ○   | Ships in R1; screens in APP-1                  |
| Side-aware discovery categories       | ●   | ◐   | ○   | ○   | ○   | No category seeds yet                          |
| Atomic business profile save          | ●   | ●   | ●   | ●   | ○   | M3 editor; R1 removes direct table writes      |
| Structured offers (scope, benefits)   | ●   | ●   | ○   | ○   | ○   | DB-1 A builder on `integration`; not in R1     |
| Public structured offers              | ●   | ●   | ○   | ○   | ○   | DB-1 A; not claimable until the claim packet   |
| Claim-time evidence                   | ●   | ●   | ○   | ○   | ○   | Private; written only by the claim RPC         |
| Certified eligibility (IF-05)         | ●   | ●   | ○   | ○   | ○   | `integration` only; B5 screens next            |
| Short redemption code (D5)            | ●   | ●   | ○   | ○   | ○   | `integration` only; D5 screens next            |
| Offer end choice (D6)                 | ●   | ●   | ○   | ○   | ○   | `integration` only; D6 screens next            |
| Offer history and as-claimed (D7)     | ●   | ●   | ○   | ○   | ○   | `integration` only; read-only                  |
| Pet and Guardian integrity            | ●   | ●   | ●   | ◐   | ○   | Existing app paths unchanged                   |
| Co-Guardians and transfer             | ●   | ●   | ○   | ○   | ○   | DB-1 B; not in R1                              |
| Pet life and record status            | ●   | ●   | ○   | ○   | ○   | DB-1 B; not in R1                              |
| Death report and transition (data)    | ●   | ●   | ○   | ○   | ○   | DB-1 B; IF-05 People-side certified access     |
| Canonical adoption record             | ●   | ●   | ○   | ○   | ○   | DB-1 B; shelter and administrator paths        |
| Health records (slice C, schema only) | ●   | ○   | ○   | ○   | ○   | Not for production; no writers, no UI (OD-002) |

## Business market sides

Reference table `market_sides` (anyone may read): `code` is `pets` or `people`. (R3b retired the legacy `offers.channel`, its `shared` value and the `market_channel` type.)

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

**Item order (merged after the R2 cut; not in R2):** `catalog_items.sort_order` (integer, 0 = first) orders one list: the items of one group, or the business's ungrouped items on one side. Read lists in `(sort_order, display_name, id)` order. A new item, or an item moved to another group, joins the end of its list. Order is presentation only: it never changes the item `revision`.

| RPC                                                                                    | Returns                                              | Notes                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reorder_catalog_items(p_organization_id, p_market_side, p_item_group_id, p_item_ids)` | `(item_id, sort_order)` for the whole list, in order | `p_item_group_id` null = ungrouped items. `p_item_ids` lists every draft and active item of that list exactly once, in the new order (up to 1000); retired items keep their relative order after them. A list that changed since it was read: `40001` (reload and retry). Duplicate or empty entries: `22023`. Not a manager, or the business is not on that side: `42501`. Works while the side is paused |

## Business profile save

**`save_partner_profile(p_organization_id uuid, p_profile jsonb, p_expected_updated_at timestamptz = null, p_publication text = null)`**
→ `(profile_updated_at timestamptz, publication_status text)`

- **Revision token:** read `organization_partner_profiles.updated_at` **before** reading the sections, send it back as `p_expected_updated_at`, and replace it with the returned `profile_updated_at` after each save.
  - `null` means "create a new profile". If one already exists: `22023` with the exact message `A save of an existing profile states the revision it read`. Treat it as stale.
  - A non-null token for a profile that was changed or deleted: `40001`, message `The profile changed since it was read`. Nothing is re-created.
- **Sections** (send only what changed): copy fields (`public_description`, `public_about`, `business_model`, `public_booking_url`, `public_order_url`, `public_service_area`, `species_served` as an array, where `null` clears it), `social_links`, `hours`, `organization` (`website_url`, `public_email`, `public_phone`), `contacts`, `categories` (array of category ids, replacing the set).
- **Roles:** publishers may send copy, `social_links` and `hours`. `organization`, `contacts` and `categories` need an owner or administrator, otherwise `42501`.
- **Publication:** `p_publication` is `publish`, `unpublish` or `null`. Suspended or removed profiles cannot change publication: `42501`.
- **R1 change:** direct client inserts, updates and deletes on the five profile tables (`organization_partner_profiles`, `organization_private_contacts`, `organization_categories`, `organization_social_links`, `organization_business_hours`) are revoked right after the R1 app deploys. Reads stay. This RPC is then the only writer. The logo upload (`organizations.logo_path`) is not affected. Migration `20261205170000_r1_profile_client_write_cutover`; a direct client write raises `42501`. The legacy `publish_partner_profile` RPC is **removed** (migrations `20261205191000` and `20261205192000`; #355 CLAUDE-6): publish with `p_publication` instead. The publication requirements are unchanged; they live in a private helper only `save_partner_profile` calls.

## Structured offers (DB-1 A builder)

On `integration` only; not in R1. Migration `20261205190000_db1a_structured_offer_builder`. Writers: owner, administrator or publisher of an active business. Preview: any member. Decisions behind it: #355 CLAUDE-1 to CLAUDE-5.

**Tables** (members read; clients never write them directly): `offer_version_scopes`, `offer_version_scope_items`, `offer_version_scope_group_confirmations`, `offer_version_benefit_policies`, `offer_version_benefits`. `offer_versions.draft_revision` is the draft's revision token.

- **Side:** `offers.market_side` (`pets` or `people`, required), set once at creation and never changed; the business and the request key never change either (`42501`). A new offer's business must be active on its side (`23514`). Every offer is structured (R3b, migration `20261206100200`); `offer_market_sides` is gone.
- **Scope:** `all`, `group` (one catalog group, covering its items that are active when evaluated) or `items` (one or more items).
- **Benefits:** one `standard` and one `certified` row per version.
  - `benefit_kind` is `percent_off` (`percent_bps`, 1–10000), `amount_off` (`amount_minor` plus `currency_code`), `free_item` (`reward_quantity` plus a free item id or label) or `buy_x_get_y` (`buy_quantity`, `reward_quantity`, `get_discount_bps`).
  - `reward_form` on the policy:
    - `doubled`: certified free quantity exactly twice the standard, same purchase.
    - `certified_only`: free-item or buy-one only.
    - `greater_value`: same kind and currency, certified strictly greater.
- **Immutability:** only a draft changes. Publishing freezes the version; a change to a live offer is a new version.

**Draft object** (`p_draft`, jsonb). Every key is optional; a key you send replaces that part. Unknown keys: `22023`.

| Key                                                         | Value                                                                                                                                                                                              |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`, `summary`, `terms`                                 | Text; required to publish                                                                                                                                                                          |
| `redemption_instructions`                                   | Text; required to publish on the Pets side                                                                                                                                                         |
| `details`, `disclosure`                                     | Text or null                                                                                                                                                                                       |
| `starts_at`, `ends_at`                                      | Timestamps or null; the end must follow the start. A future start publishes as `scheduled`                                                                                                         |
| `open_ended`                                                | D6: `true` for No expiration (clears `ends_at`), `false` to undo. Publishing needs `ends_at` or `open_ended: true`. Setting `ends_at` clears `open_ended`                                          |
| `destination_url`                                           | An `https://` link or null                                                                                                                                                                         |
| `applicability`                                             | `online` (default), `all_organization_locations` or `national`                                                                                                                                     |
| `per_guardian_limit`, `per_pet_limit`, `availability_limit` | Claim limits the business sets: whole numbers of at least 1, or null for no limit (#355). Per Guardian and per pet count claims on this version; `availability_limit` is the total for the version |
| `scope`                                                     | `{"kind":"all"}`, `{"kind":"group","group_id":id}` or `{"kind":"items","item_ids":[ids]}`. Add `"confirm_reconnection": true` to reconnect a group that was retired and restored                   |
| `reward_form`                                               | `greater_value`, `certified_only` or `doubled`. Set it before (or with) the benefits                                                                                                               |
| `benefits`                                                  | `{"standard": Benefit or null, "certified": Benefit or null}`; null removes that tier                                                                                                              |

A `Benefit` is `{"kind": ..., ...fields}` with the fields above (integer minor units and basis points; `currency_code` such as `USD`; `free_item_id` or `free_item_label`).

| RPC                                                                                                                  | Returns                                                                      | Notes                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_structured_offer(p_organization_id, p_market_side, p_draft = '{}', p_request_id = null)`                     | `(offer_id, offer_version_id, version_number, draft_revision, changed)`      | `p_market_side`: `pets` or `people`, active for the business (`23514`). Creates the offer and version 1 as a draft. Same `p_request_id` and details: same offer, `changed = false`; different details: `22023`                               |
| `save_structured_offer_draft(p_offer_version_id, p_expected_revision, p_draft)`                                      | `(draft_revision, issues)`                                                   | Drafts only (`23514`). Stale: `40001`. Every save clears the terms acknowledgement                                                                                                                                                           |
| `acknowledge_structured_offer_terms(p_offer_version_id, p_expected_revision)`                                        | `(draft_revision, acknowledged_at)`                                          | The last step: refused (`23514`) while any other issue remains                                                                                                                                                                               |
| `preview_structured_offer(p_offer_version_id)`                                                                       | `(ready, issues, offer)`                                                     | `offer` is a jsonb object with the public columns below                                                                                                                                                                                      |
| `publish_structured_offer(p_offer_version_id, p_expected_revision)`                                                  | `(offer_id, offer_version_id, version_number, version_status, published_at)` | `published`, or `scheduled` for a future start. Not ready: `23514`. The previous live version becomes `archived`                                                                                                                             |
| `start_structured_offer_revision(p_offer_id)`                                                                        | `(offer_version_id, version_number, draft_revision, changed)`                | Copies the live version's terms, scope and benefits (not the acknowledgement). One open draft per offer. The live version stays public until the copy is published. A retired or disconnected group scope, and retired items, are not copied |
| `set_structured_offer_status(p_offer_id, p_action, p_reason = null)`                                                 | `(offer_status, changed)`                                                    | `pause` (live only), `resume` (paused only), `end` (final). Repeating the current state: `changed = false`                                                                                                                                   |
| `public_structured_offers(p_organization_id = null, p_market_side = null, p_event_id = null, p_community_id = null)` | rows                                                                         | Anonymous and signed in                                                                                                                                                                                                                      |

**Event link (R3):** the draft key `event_id` links the version to a published event (`null` clears it). Refused: an unknown or unpublished event (`23503` `Event not found or not published`), or a demo event on a live offer (`23514`). The link freezes with the published version, and revisions and `convert_legacy_offer` carry it over (a converted offer keeps its legacy event). If an event is ever removed, its links clear.

**Issue codes** (returned in `issues`, and in the error `details` of a refused publish or acknowledgement, comma-separated): `title_missing`, `summary_missing`, `terms_missing`, `redemption_instructions_missing`, `end_choice_missing` (D6), `offer_ended`, `market_side_not_active`, `scope_missing`, `scope_items_empty`, `scope_item_not_active`, `scope_group_retired`, `scope_group_reconnection_required`, `scope_group_has_no_active_items`, `benefit_policy_missing`, `certified_benefit_missing`, `standard_benefit_missing`, `free_item_not_active`, `merchant_terms_not_acknowledged`.

**Public columns** (`public_structured_offers` and the preview `offer`): `offer_id`, `offer_version_id`, `version_number`, `organization_id`, `business_name`, `market_side`, `title`, `summary`, `details`, `terms`, `redemption_instructions`, `disclosure`, `destination_url`, `image_path`, `applicability` (text array), `starts_at`, `ends_at`, `published_at`, `scope_kind`, `scope_group_name`, `scope_item_names` (text array), `reward_form`, `per_guardian_limit`, `per_pet_limit`, `availability_limit` (null = no limit), `standard_benefit` and `certified_benefit` (jsonb with `kind`, `percent_bps`, `amount_minor`, `currency_code`, `buy_quantity`, `reward_quantity`, `get_discount_bps`, `free_item_label`; unused keys null; `standard_benefit` is null for `certified_only`). Names are the catalog names as published. `event_id` and `event_title` name the linked event (null when none; the title is the event's current title). `open_ended` (D6): true when the business chose No expiration; `ends_at` is then null.

Listed only when the version is the offer's current published version, it has started and not ended, the offer and the business are active, the side is active, and nothing is demo data.

**R3b: the legacy path is removed** (on `integration`; production only with founder approval). Migrations `20261206100000` to `20261206100200`.

- Removed: `create_partner_offer`, `revise_partner_offer`, `set_partner_offer_state`, `duplicate_partner_offer`, `public_active_offers` and `claim_offer`. Use the structured RPCs above and `claim_structured_offer`. `duplicate_partner_offer` has no replacement. `set_partner_offer_image_path` stays.
- `convert_legacy_offer` is retired (#355 CLAUDE-15): every legacy offer that was not converted is ended (`expired`), with one `offer.legacy_retired` audit row each that records its old status, channel and classification. Claims, redemptions and history stay.
- Only business offers can be live: `classification` must be `partner_published` unless the offer has ended (`23514`). Ended public programs and community resources stay as history (#355 CLAUDE-14).
- `offers.product_label`, `offers.cta_label` and `offers.image_urls` have no writer any more (the structured builder never set them); they are kept as history.

## Structured offer claims (R3 claim packet)

**R3:** on `integration` since R2 shipped; production only in R3 with founder approval. Migration `20261205210000_r3_structured_offer_claim`.

**`claim_structured_offer(p_offer_id uuid, p_pet_id uuid = null, p_item_id uuid = null, p_expected_offer_version_id uuid = null, p_expected_tier text = null)`** → `(claim_id, redeem_code, expires_at, tier_applied, benefit, offer_version_id, offer_ends_at, offer_open_ended, pet_id, pet_name, pet_photo_path)` (the last six since D5, below)

- Signed-in Guardians. The offer must be listed by `public_structured_offers` (current published version, started, not ended; offer, business and side active). Otherwise: `23514` `Offer is not claimable`.
- The tier is chosen by the server (IF-05, below): `certified` when the named pet is certified for this offer, otherwise `standard`. `benefit` has the same keys as `standard_benefit`.
- `p_pet_id`: a pet you are an active Guardian of, otherwise `42501`. `p_item_id`: optional; it must be covered by the scope (`23514` `This offer does not cover that item`; `23503` if it is not this business's item). A one-item scope names its item automatically.
- Limits and messages as the legacy claim. `redeem_code` is shown once; businesses redeem with `validate_redemption_code` and `confirm_redemption`.
- Each claim writes its private claim-time evidence row.

## D5: short redemption code

**D5 (#403):** on `integration`; production only with founder approval. Migration `20261206130100_d5_short_redemption_code`.

**Code.** `claim_structured_offer` returns `redeem_code` as `XXXX-XXXX`: 8 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (no `0`/`O`, `1`/`I`/`L`; #355 CLAUDE-18). Only its digest is stored, so the code is shown once and cannot be read back. Businesses may enter it in any case, with or without the hyphen or spaces. Codes issued before D5 (64 hex characters) keep working until used or expired; no new ones are issued.

**Claim result (new columns).** `offer_version_id`, `offer_ends_at` (the claimed version's end, null when open-ended), `offer_open_ended` (D6), `pet_id`, `pet_name` and `pet_photo_path` (storage path in the `pet-photos` bucket; null when no pet, no photo, or the caller is no longer the pet's active Guardian). `expires_at` stays the claim's own expiry.

**Claim details:** the claim-details read is `offer_claim_details` (D7, below).

**Business redemption: validate, then confirm.**

| RPC                                                                                      | Returns                                                                                                    | Notes                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validate_redemption_code(p_code text)`                                                  | `(claim_id, offer_title, business_name, expires_at, status, tier_applied, certified_shelter_pet, benefit)` | Unchanged shape. One row for a live code of a business you work for; no row for a wrong, used, expired or other business's code (the same answer). Now writes (call it with POST, the `supabase.rpc` default) |
| `confirm_redemption(p_code text, p_location_id uuid = null, p_attribution jsonb = '{}')` | redemption id                                                                                              | Unchanged signature. Confirms only a code **the same user validated in the last 30 minutes**. Anything else: `P0001` `Code is invalid, expired, or already used` (hint `code_invalid`)                        |

**Limited attempts.** Every code a business user enters that returns no row is recorded (`private.audit_events`, `redemption.code_rejected`). After 10 such codes by one user in 15 minutes, or 30 for one business in an hour across its staff, both RPCs refuse every code: `P0001` `Too many incorrect codes. Wait a few minutes and try again.` (hint `too_many_attempts`). The app shows the message and lets the user retry later.

| Code / hint                 | Meaning                                                               | What the app does                                 |
| --------------------------- | --------------------------------------------------------------------- | ------------------------------------------------- |
| no row from validate        | Wrong, used, expired or another business's code                       | "Check the code and try again"                    |
| `P0001` `code_invalid`      | Confirm without a recent validation by this user, or the code changed | Validate again                                    |
| `P0001` `too_many_attempts` | Attempt limit reached                                                 | Show the message; disable entry for a few minutes |

**Breaking for existing callers:** `confirm_redemption` without a prior `validate_redemption_code` by the same user now fails; another business's code now fails with `P0001` (was `42501`). `RedemptionFlow` already validates first.

## D6: every offer states its end

**D6 (#403):** on `integration`; production only with founder approval. Migration `20261206130000_d6_offer_end_choice`.

- `offer_versions.open_ended boolean not null default false`. Never true together with `ends_at` (`23514` from the table).
- Draft key `open_ended` (table above). `true` with a non-null `ends_at` in the same save: `22023` `Choose an end date or No expiration, not both` (hint `end_choice_conflict`). A non-boolean value: `22023` `No expiration must be true or false`.
- A draft with neither reports issue `end_choice_missing` (`save_structured_offer_draft`, `preview_structured_offer`), and acknowledgement is refused until it is chosen.
- `publish_structured_offer` with neither: `23514` `Choose an end date or No expiration before publishing` (hint `end_choice_missing`, `details` lists all issues).
- `start_structured_offer_revision` copies the choice (an open-ended offer's revision stays open-ended).
- Existing published versions without an end date were set open-ended once (#355 CLAUDE-19).
- `public_structured_offers` and the preview `offer` add `open_ended` (last column).

## D7: offer change history and claims as claimed

**D7 (#403):** on `integration`; production only with founder approval. Migration `20261206130200_d7_offer_history_and_as_claimed`. Read-only: editing already exists (`start_structured_offer_revision` on active or paused offers, #355 CLAUDE-22; the live version stays up until the change is published; published terms never change).

**Business (the offer's own business: owner, administrator, publisher or member; anyone else `42501` `Offer not found or not authorized`).**

| RPC                                          | Returns                                                                                                                                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `structured_offer_history(p_offer_id)`       | `(offer_version_id, version_number, status, is_current, created_at, created_by_kind, created_by_name, published_at, changed_fields, terms)` | Every version, newest first, drafts included. `changed_fields`: text array of the `terms` keys that differ from the previous version (null for version 1). `terms`: jsonb with `title`, `summary`, `details`, `terms`, `redemption_instructions`, `disclosure`, `destination_url`, `applicability`, `starts_at`, `ends_at`, `open_ended`, `scope_kind`, `scope_group_name`, `scope_item_names`, `reward_form`, `standard_benefit`, `certified_benefit`, `per_guardian_limit`, `per_pet_limit`, `availability_limit`, `event_id` (same shapes as the public columns) |
| `structured_offer_change_events(p_offer_id)` | `(occurred_at, action, actor_kind, actor_name, offer_version_id, details)`                                                                  | The offer's audit trail, newest first. `action`: `structured_offer.create`, `.save_draft`, `.acknowledge_terms`, `.publish`, `.start_revision`, status changes, `offer.legacy_retired` and older `offer.*` rows. `details`: jsonb with only `version_number`, `from_version_id`, `status`, `fields` (keys sent in a save), `open_ended`, `draft_revision`, `reason`, `tier` when present                                                                                                                                                                            |

`created_by_kind` / `actor_kind`: `member` (a person who is or was a member of the business; `*_name` is their profile name, or null if blank), `platform` (ShelterPawtners staff; no name) or `system`.

**Guardian: `offer_claim_details(p_claim_id uuid = null)`** → `(claim_id, status, claimed_at, expires_at, offer_id, offer_version_id, version_number, offer_published_at, offer_title, offer_summary, offer_details, offer_terms, offer_disclosure, business_name, redemption_instructions, applicability, offer_starts_at, offer_ends_at, offer_open_ended, scope_kind, scope_group_name, scope_item_names, claimed_item_name, tier_applied, benefit, pet_id, pet_name, pet_photo_path)`

- Signed in; only the claim's own Guardian gets rows (anyone else, including the business, gets none). `p_claim_id` null lists all the caller's claims, newest first.
- "As claimed" (#355 CLAUDE-23): the offer fields come from the claimed version, which can never change; `tier_applied`, `benefit` and `claimed_item_name` come from the claim-time evidence. Later edits to the offer do not change it. No image is stored; render it from these fields.
- Current, not frozen: `business_name`, `pet_name` and `pet_photo_path` (pet fields null unless the caller is still the pet's active Guardian). No redemption code (only its digest is stored).

## PP-2: PawsPort offer history

**CB10 (#442, contract [PAWSPORT-HISTORY-PP-2](../data/PAWSPORT-HISTORY-PP-2.md), approved on #398 with P-PP2-1 = own claims only):** on `integration`; production only with founder approval. Migration `20261208140000_cb10_pp2_pawsport_offer_history`. Read-only, no new table. For Codex CX-11 (XB8): render stamps from these rows only.

**`pawsport_offer_history(p_pet_id uuid = null, p_attribution text = null, p_before timestamptz = null, p_limit int = 25, p_before_claim_id uuid = null)`** → every `offer_claim_details` column (identical values, same function underneath), plus `(attribution, display_state, redeemed_at, available_until, business_logo_path)`.

- Signed in (`42501` otherwise). The caller's own claims only, newest first (`claimed_at desc, claim_id`). Co-Guardians and later Guardians of the same pet see none of each other's claims; after a transfer the former Guardian keeps their rows with `pet_name`/`pet_photo_path` null. Businesses and administrators get no rows.
- Paging: pass the last row's `claimed_at` as `p_before` **and** its `claim_id` as `p_before_claim_id` (claims made in the same instant stay in order). `p_limit` 1–100; `p_attribution` `pet` or `household`; `p_before_claim_id` without `p_before` → `22023`.
- `attribution`: `pet` when a Pets-side offer was claimed for a pet; otherwise `household` (People-side offers, and claims without a pet). Never both.
- `display_state`: `claimed` (open), `redeemed` (confirmed redemption), `expired` (expired, no-show, or past `available_until`), `cancelled`, `reversed` (its redemption was reversed), `disputed`. `redeemed_at` is set only when `redeemed`.
- `available_until`: the earlier of the claim's `expires_at` and the claimed version's end; null when both are open. `business_logo_path`: same guard as R5 C2 (`organization-assets` bucket path or null → initials).

**`pawsport_offer_summary(p_pet_id uuid = null)`** → one row `(open_claims, redeemed, expired, household_redeemed, pet_redeemed)`, integer counts of the caller's own claims. **No money**: OD-003 is open, so show benefit terms ("20% off"), never amounts saved.

## Claim-time evidence

`offer_claim_evidence_snapshots` is private. No client can read or write it. It is written only by `claim_structured_offer`. IF-05 adds `eligibility_basis` (`standard`, `adoption_record` or `compassionate_transition`), `adoption_record_id` and `transition_id`: why the tier applied, checked against the claim's pet and Guardian at insert.

## IF-05 certified eligibility

**IF-05:** on `integration` (D-045; founder approval #325 comment 7455497681). Production only with a separate release approval. Migration `20261206120000_if05_certified_eligibility`. Design: [CERTIFIED-ELIGIBILITY-IF-05](../data/CERTIFIED-ELIGIBILITY-IF-05.md).

**Rule.** A pet is certified for an offer when the caller is an active Guardian (primary or co-Guardian), the pet's record is `active`, its demo flag matches the offer's, it has a `verified` `pet_adoption_records` row, and either it is `living` with no transfer to a new primary in the last 30 days, or it is `deceased` and the offer is on the **People** side, the caller has a `recorded` compassionate transition covering today, and the adoption was verified before the death was reported. Revocation affects new claims only; open claims stay valid. A certified claim must name the pet. The best tier applies automatically.

**`preview_offer_claim(p_offer_id uuid)`** → one row with `pet_id` null ("no pet") and one row per pet the caller is an active Guardian of:

| Column                 | Meaning                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `pet_id`               | The pet, or null for a claim without a pet                                                        |
| `offer_version_id`     | The version previewed. Send it back as `p_expected_offer_version_id`                              |
| `tier`                 | `certified`, `standard`, or null when this choice cannot claim. Send it back as `p_expected_tier` |
| `benefit`              | The benefit for `tier` (same keys as `standard_benefit`); null when `tier` is null                |
| `claimable`            | `tier` is set and no limit is reached                                                             |
| `reason`               | Why this tier (below)                                                                             |
| `limit_reached`        | null, `availability`, `per_guardian` or `per_pet`                                                 |
| `certified_hold_until` | With `transfer_pause`: when the certified tier returns                                            |
| `transition_through`   | With `compassionate_transition`: the last day of the transition year                              |

`reason`: `certified`, `compassionate_transition`, `no_pet` (standard without a pet; naming a certified pet may give more), `standard` (the offer has no certified tier), `pet_required` (certified-only offer, no pet), `not_verified`, `verification_pending` (adoption evidence or a shelter confirmation awaits review), `verification_revoked`, `transfer_pause`, `pets_side_after_death`, `transition_not_available`, `pet_inactive` (archived or withdrawn record), `demo_mismatch`, `not_guardian`. Signed-in only (`42501`); an offer that is not claimable: `23514` `Offer is not claimable`. Rows are ordered: no pet first, then pets by name.

**Claim refusals** (all `23514`; branch on `hint`):

| Message                                                           | `hint`            | When                                                                                                    |
| ----------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------- |
| `Choose your adopted pet to claim this offer`                     | `pet_required`    | Certified-only offer without `p_pet_id`                                                                 |
| `This offer is for adopted shelter pets`                          | `certified_only`  | Certified-only offer and the pet is not certified. `detail` holds the preview `reason`                  |
| `This offer changed. Review it before claiming.`                  | `preview_changed` | `p_expected_offer_version_id` is not the current version                                                |
| `Your benefit for this offer changed. Review it before claiming.` | `preview_changed` | `p_expected_tier` is not the tier the claim would apply. Refresh the preview and ask the Guardian again |

`p_expected_tier` other than `standard` or `certified`: `22023`. The app should always send both expected values from the preview the Guardian accepted.

**Limits (E8).** `per_pet_limit` counts the pet's claims across all its Guardians. A pet can have at most four active co-Guardians: accepting a fifth co-Guardian invitation fails with `23514` `A pet can have at most four co-Guardians`.

**Business view (E9).** `validate_redemption_code(p_code)` → `(claim_id, offer_title, business_name, expires_at, status, tier_applied, certified_shelter_pet, benefit)`. The last three come from the claim evidence (null, false and null for claims made before structured offers). No pet, adoption, shelter, date or transition data reaches the business.

**Badge.** Show **Certified Shelter Pet** when the pet has a `verified` `pet_adoption_records` row (Guardians read it under RLS). Offer-specific limits (transfer pause, transition scope) come from `preview_offer_claim`.

**Approved shelter contacts (E2), administrators only**

| RPC                                                                                                                               | Returns                                                             | Notes                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `review_shelter_confirmation(p_review_id, p_decision, p_note = null, p_approve_contact = null, p_shelter_organization_id = null)` | `(review_status, adoption_record_id, approved_contact_id, changed)` | `verify` records the adoption (provenance `shelter_verified`, verified by the administrator); `reject` needs a note. `p_approve_contact`: null, `email` (the exact address) or `domain` (its domain), only with `verify`. Repeating the same decision returns `changed = false` |
| `approve_shelter_contact(p_match_kind, p_match_value, p_shelter_name, p_shelter_organization_id = null, p_note = null)`           | `(contact_id, changed)`                                             | `email` or `domain`, stored lower-case. Public mailbox domains (gmail.com and similar) are refused (`23514`): approve the exact address. An already active contact returns `changed = false`                                                                                    |
| `revoke_shelter_contact(p_contact_id, p_reason)`                                                                                  | `(status, changed)`                                                 | Affects only confirmations that arrive later                                                                                                                                                                                                                                    |

Reads (administrators only): `shelter_confirmation_reviews` (the queue: `review_status = 'pending'`, with `shelter_name`, `shelter_email`, `response_adoption_date`, `responded_at`, `pet_id`, `adoption_verification_request_id`) and `approved_shelter_contacts` (`match_kind`, `match_value`, `shelter_name`, `shelter_organization_id`, `status`). An exact address match wins over a domain match. Rejecting a confirmation leaves the legacy `pets.shelter_confirmed_at` as it was; do not use that flag for eligibility or badges.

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

- **Shelter path:** when a shelter confirms through `respond_to_adoption_verification`, the record is created or corroborated automatically **only if the request's shelter email is an approved shelter contact** (IF-05 E2). Otherwise the confirmation waits in `shelter_confirmation_reviews` for an administrator. Confirmed requests from before DB-1 B are backfilled.
- **Administrator path:**

| RPC                                                                                                                                          | Returns                                        | Notes                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `submit_adoption_evidence(p_pet_id, p_shelter_name, p_evidence_kind, p_claimed_adoption_date = null, p_evidence_path = null, p_note = null)` | `(evidence_review_id, review_status, changed)` | Primary only. Kind: `adoption_contract`, `adoption_receipt`, `shelter_letter`, `microchip_transfer` or `other`. Upload the file first to `adoption-evidence/<your user id>/...`. One pending review per pet (`23505`); an already verified adoption: `23514` |
| `review_adoption_evidence(p_evidence_review_id, p_decision, p_adoption_date = null, p_note = null, p_shelter_organization_id = null)`        | `(review_status, adoption_record_id, changed)` | Administrator. `verify` or `reject` (note required). Administrators can read the evidence files                                                                                                                                                              |
| `revoke_pet_adoption_record(p_adoption_record_id, p_reason)`                                                                                 | `(record_status, changed)`                     | Administrator, reason required. The Guardian may then submit evidence again                                                                                                                                                                                  |

When both paths give a date, the higher-trust source sets `adoption_date` (`date_provenance_code` says which) and a disagreement sets `date_conflict`. `pets.shelter_confirmed_at` is unchanged and still set by the shelter path. Nothing reads the canonical record for eligibility yet.

## Health records (slice C, schema only)

On `integration` only. **Never released to production without a separate privacy and security approval (OD-002).** No UI is built on these tables, and nothing writes them: there is no client write privilege and no write RPC yet. Migration `20261205200000_slice_c_health_record_schema`.

| Table                                                                                                                                                               | Who reads                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pet_clinical_encounters`, `pet_vaccinations`, `pet_medications`, `pet_allergies`, `pet_conditions`, `pet_measurements`, `pet_care_records`, `pet_health_documents` | The pet's active Guardians (primary and co-Guardians) and platform administrators (#355 CLAUDE-12). Not former Guardians, practices, partners or anonymous callers |
| `veterinary_practitioners`                                                                                                                                          | Members of the veterinary practice (an organization of type `veterinary_provider`)                                                                                 |
| `health_source_connections`, `health_import_batches`, `health_mapping_versions`                                                                                     | Platform administrators                                                                                                                                            |

Every clinical row carries `author_kind` (`guardian`, `practice`, `import`, `administrator`), `author_profile_id` (cleared if the account is deleted; the record stays), `source_kind` (`guardian_entered`, `practice_record`, `import`), `source_system_id` and `import_batch_id` for imports, `provenance_code`, `verification_status` (`unverified`, `practice_attested`, `disputed`) and `record_status` (`active`, `entered_in_error`, `superseded`). Measurements are exact decimals in a stated unit. Nothing outside these tables references them, so no clinical data reaches offers, claims or marketing.

## CL-04: directory listings and ownership claims

**CB9 (#442, contract [ORGANIZATION-DIRECTORY-CL-04](../data/ORGANIZATION-DIRECTORY-CL-04.md), approved on #400 with P-CL04-1 and P-CL04-2):** on `integration`; production only with founder approval. Migration `20261208150000_cb9_cl04_directory_listings_and_claims`. For Codex CX-08 (XB7). Synthetic listings only: no production listing source is approved (P-CL04-3).

A **listing** (`organization_directory_listings`) is a business that has not joined. It is never an organization and never a participating partner: show `is_participating` only, and keep listings visibly distinct from Directory Phase A partner cards (`public_partner_directory`).

| RPC                                                                                                                                      | Who                        | Returns / behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public_directory_listings(p_query?, p_city?, p_postal_code?, p_category?, p_limit? = 50, max 100)`                                      | anon, authenticated        | `(listing_id, display_name, category, city, state_province, postal_code, website_url, public_phone, listing_status, organization_id, is_participating)`. `unclaimed`, `claim_pending`, `claimed` only; no demo. `organization_id` only when `claimed`; `is_participating` true only when that organization is `active` (a new claim starts as `draft`). `p_query` ignores case and punctuation; `p_category` is a category code or label                                                                                                                    |
| `submit_organization_claim(p_listing_id, p_role_title, p_message?)`                                                                      | signed in                  | `(request_id, changed)`. Pending claim, listing → `claim_pending`, **no membership**. Same person again → same id, `changed = false`. `23514` hint `already_claimed` (message "This business is already managed. Ask its team for access") or `listing_unavailable`. `22023` missing role                                                                                                                                                                                                                                                                   |
| `attach_claim_evidence(p_request_id, p_evidence_kind, p_storage_path)`                                                                   | the claimant, pending only | Evidence id. Upload first to the private bucket `organization-claim-evidence` at `<your user id>/<file name>` (PDF, JPEG, PNG, WEBP, 10 MB); other paths `22023`. `p_evidence_kind`: `business_license`, `tax_document`, `utility_bill`, `business_email`, `website_admin`, `other`. The claimant cannot read evidence back                                                                                                                                                                                                                                 |
| `withdraw_organization_claim(p_request_id)`                                                                                              | the claimant               | `(request_id, changed)`. Listing returns to `unclaimed` when no other claim is pending. Decided claim → `23514` `already_decided`                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `review_organization_claim(p_request_id, p_decision 'approve'\|'decline', p_verification_method?, p_note?, p_existing_organization_id?)` | platform administrators    | `(request_id, status, organization_id, changed)`. Approve needs `p_verification_method` (`business_email_domain`, `phone_callback`, `document_review`, `platform_known`; never automatic, P-CL04-1): creates a `draft` organization from the listing (location and category copied) or links an existing one, makes the claimant its active `owner`, sets the listing `claimed`, supersedes other pending claims, audits. Decline needs `p_note`. Same decision again → `changed = false`; the other decision → `23514`. Reviewing your own claim → `42501` |
| `claim_evidence_for_review(p_request_id)`                                                                                                | platform administrators    | `(evidence_id, evidence_kind, storage_path, notes, submitted_by, submitted_at)`; download the file from the private bucket                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `upsert_directory_listing(p_listing jsonb)`                                                                                              | platform administrators    | Listing id. Keys: `id` (update), `display_name`, `organization_type_code`, `category_code`, `website_url` (http/https), `public_phone`, `street_address_1`, `city`, `state_province`, `postal_code`, `country_code`, `latitude`, `longitude`, `source_system` (code, default `manual`), `source_reference`, `provenance_code` (default `platform_admin`), `source_observed_at`, `is_demo`. Same normalized name and postal code twice → `23505`                                                                                                             |
| `set_directory_listing_status(p_listing_id, p_status 'suppressed'\|'merged'\|'visible', p_reason, p_merged_into_listing_id?)`            | platform administrators    | `(listing_id, listing_status, changed)`. Suppress or merge declines open claims and hides the listing; `visible` undoes a suppression. A claimed listing cannot be merged                                                                                                                                                                                                                                                                                                                                                                                   |

Administrators also read every listing row directly (suppressed and merged included); nobody else reads the table. Claimants read their own claims in `organization_access_requests` (`directory_listing_id`, `claimant_role_title`, `verification_method`, `status`); listing claims cannot be written to that table directly. Existing organization membership and ownership requests keep their direct path. The `p_community_id` filter arrives with CL-05.

## CL-05: community programs and Royal Oak Locals

**CB13 (#442, contract [COMMUNITY-PROGRAMS-CL-05](../data/COMMUNITY-PROGRAMS-CL-05.md), founder decisions of 2026-12-08 on #400):** on `integration`; production only with founder approval.

A **program** is an organization of kind `community_program`, run by ShelterPawtners. It is never a business: no marketplace side, offers, business profile or directory listing. Public text about a program (name, summary, area) comes from the platform-controlled `community_programs` registry; a steward cannot change it, and no wording implies city or civic endorsement (P-CL05-3). `program_id` everywhere is the program's organization id. A **supporting business** is an active organization with an active `community_participant` relationship to the program. No participant roles (P-CL05-2).

| RPC                                                                                                                 | Who                                                              | Returns / behaviour                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public_community_programs(p_slug?)`                                                                                | anon, authenticated                                              | `(program_id, slug, name, summary, city, state_province, postal_codes, operated_by, steward_credit, steward_organization_id, steward_has_public_profile, steward_since)`. Active, provisioned programs only. `operated_by` is always `ShelterPawtners`. `steward_credit` is the public "Run by" credit, null when no steward; `steward_organization_id` only when the steward is an active business. Royal Oak Locals: `p_slug => 'royal-oak'` |
| `public_community_participants(p_program_id, p_market_side?)`                                                       | anon, authenticated                                              | `(organization_id, business_name, organization_type, city, state_province, logo_path, has_public_profile, has_live_offers, participating_since)`, by name, max 200. Active, non-demo businesses with active participation in an active program. `logo_path` as C2 (bucket `organization-assets`, null means initials). Link to `/partners/:organization_id` only when `has_public_profile`                                                     |
| `public_structured_offers(..., p_community_id?)`                                                                    | anon, authenticated                                              | Unchanged rows; `p_community_id` keeps only offers of that program's active participants. Ending participation removes them at once                                                                                                                                                                                                                                                                                                            |
| `request_community_participation(p_program_id, p_organization_id, p_message?)`                                      | owner/administrator of the business                              | `(relationship_id, status, changed)`. Pending; idempotent while pending or active. Business must be active and not demo (`hint` `organization_inactive`, `demo_organization`, `program_organization`, `program_unavailable`)                                                                                                                                                                                                                   |
| `invite_community_participant(p_program_id, p_organization_id, p_message?)`                                         | program administrators (ShelterPawtners, the steward)            | `(relationship_id, status, changed)`. Pending until the business accepts                                                                                                                                                                                                                                                                                                                                                                       |
| `decide_community_participation(p_relationship_id, p_decision 'accept'\|'decline'\|'end', p_reason?)`               | accept/decline: the side that did not start it; end: either side | `(relationship_id, status, changed)`. `accept` → `active`, `decline` → `declined`, `end` → `inactive` with `ends_at`. Repeats change nothing. Own side deciding: `42501` `hint` `other_side_decides`. Audited                                                                                                                                                                                                                                  |
| `provision_community_program(p_slug)`                                                                               | platform administrators                                          | Program organization id. Creates it once from the registry row, the caller as owner; idempotent. Royal Oak: `provision_community_program('royal-oak')` once after the release                                                                                                                                                                                                                                                                  |
| `grant_community_program_stewardship(p_program_id, p_steward_user_id, p_public_credit, p_steward_organization_id?)` | platform administrators                                          | Stewardship id. Administrator membership plus the public credit. One active steward (`23505` `hint` `stewardship_active`). A business steward must be owner/administrator of that active business                                                                                                                                                                                                                                              |
| `end_community_program_stewardship(p_stewardship_id, p_reason?)`                                                    | the steward or platform administrators                           | `(stewardship_id, changed)`. Revokes the steward's administrator membership; ShelterPawtners' membership stays                                                                                                                                                                                                                                                                                                                                 |

Direct client writes of `community_participant` relationships, program organizations, program memberships, `community_programs` and `community_program_stewardships` are refused. Program administrators read their program's participation rows (pending included) in `organization_relationships` (`initiated_by_side` `source` = request, `target` = invitation; `notes` = the request message). Stewards read their own stewardship rows.

## Not built yet (do not depend on)

- Health-record writers (Guardian entry, practice attestation, imports), a document file store and any Phase 3 UI.
- Any reward or redemption-time use of the canonical adoption record or the transition beyond IF-05 claims (redemption honours the tier recorded at claim).
