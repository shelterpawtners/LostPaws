# PawsPort P1: data contract

**Status:** on `integration` only. Milestone [#558](https://github.com/shelterpawtners/LostPaws/issues/558), P1. Owner decisions 1–4: [#558 comment 7629146501](https://github.com/shelterpawtners/LostPaws/issues/558#issuecomment-7629146501). P1 authorization: [#558 comment 7629333180](https://github.com/shelterpawtners/LostPaws/issues/558#issuecomment-7629333180). Design: [#398 comment 7622504858](https://github.com/shelterpawtners/LostPaws/issues/398#issuecomment-7622504858), reference prototype `src/components/PawsPortV2.tsx` on `prototype/pawsport-r4` (never merged). Migration `20261211120000_p1_pawsport_data_contract`. Production, `main` and live data stay owner-gated.

P2 (components) and P3 (render from the database) build only against this file and [INTERFACES](../engineering/INTERFACES.md#pawsport-p1-data-contract).

## Privacy model

| Data                                                                          | Who reads                                                                                                  | Who writes                                                      |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Pet profile details (traits, care, city/state/ZIP)                            | The pet's active Guardians (primary and co-Guardians), platform administrators                             | Primary Guardian (`save_pet_profile_details`)                   |
| Guardian preferences for a pet                                                | That Guardian only                                                                                         | That Guardian (`save_guardian_pet_preferences`)                 |
| Guardian private details (street address, emergency contact)                  | That Guardian only. Never in pet data or `pawsport_view`                                                   | That Guardian (`save_guardian_private_details`)                 |
| Certificates                                                                  | The pet's active Guardians, administrators, the issuing shelter. Public: four fields through `verify` only | The server issues; administrators or the issuing shelter revoke |
| Visit log (`pet_clinical_encounters`, `pet_vaccinations`, `pet_care_records`) | The pet's active Guardians, administrators                                                                 | Any active Guardian (`save_pet_visit`)                          |
| Offers and events in the view                                                 | The caller's own claims (P-PP2-1) and own event responses                                                  | Unchanged                                                       |

Former Guardians, businesses, shelters (beyond their own certificates) and anonymous callers get nothing. No client writes any new table directly. Clinical data never reaches offers, claims or marketing.

## `pawsport_view(p_pet_id uuid) → jsonb`

Signed-in active Guardians and platform administrators. Anything else, including a pet that does not exist: `42501`. Dates are ISO strings; the UI formats them.

```jsonc
{
  "pet_id": "uuid",
  "edition": "standard | certified",          // IF-05 E1: a verified pet_adoption_records row. Never a stored flag
  "issued_on": "date",                        // the PawsPort's start (pet record created)
  "identity": {
    "name", "species", "breed", "sex", "altered_status", "birth_date", "approximate_birth_date",
    "weight_minor", "weight_unit",            // integer minor units, as pets
    "coat", "eye_colour", "photo_path",       // photo_path: pet-photos bucket path
    "life_status", "record_status",
    "microchip": { "last4": "4821", "verification_status": "unverified" } | null
  },
  "certification": {                          // null for a standard PawsPort
    "certificate_id", "code": "SC-XXXX-XXXX", "issued_at", "shelter_name",
    "status": "active | revoked", "qr_image_path": "path | null", "adoption_date"
  } | null,
  "certified_offers": {                       // null for an administrator who is not a Guardian
    "eligible": true, "reason": "certified | transfer_pause | …", "certified_hold_until": null
  } | null,
  "location": { "city", "state_province", "postal_code" },   // never a street
  "care": {
    "good_with_dogs", "good_with_cats", "good_with_children",   // true | false | null (unknown)
    "tricks", "fears_triggers", "feeding", "exercise",
    "house_trained", "crate_trained", "sitter_notes",
    "revision", "updated_at"                  // send revision back as p_expected_revision
  },
  "guardian": {                               // the caller's own; null for a non-Guardian administrator
    "relationship": "primary | co_guardian", "since", "co_guardian_count",
    "preferences": { "contact_method", "sharing_preference", "offer_interests": [], "event_invites", "rehoming_wish" },
    "emergency_contact_on_file": true
  } | null,
  "journey": [ { "at", "kind": "shelter | verified | guardian", "type", "source" } ],   // oldest first
  "offers": {
    "summary": { "open_claims", "redeemed", "expired", "household_redeemed", "pet_redeemed" },
    "claims": [ {
      "claim_id", "claim_code": "SPX-XXXX-XXX", "business_name", "business_logo_path",
      "offer_title", "benefit", "tier_applied": "standard | certified",
      "claimed_at", "available_until", "redeemed_at",
      "display_state": "claimed | redeemed | expired | cancelled | reversed | disputed", "attribution": "pet | household"
    } ]
  },
  "events": [ { "event_id", "title", "starts_at", "ends_at", "is_online", "service_area", "host",
                "event_status", "attendance": "attending | not_attending", "responded_at" } ],
  "visit_log": {
    "visits": [ { "visit_id", "visit_on", "visit_kind", "practice_name", "reason", "summary",
                  "source_kind": "guardian_entered", "verification_status": "unverified",
                  "vaccinations": [ { "name", "given_on", "next_due_on" } ],
                  "care": [ { "kind", "description", "next_due_on" } ] } ],     // newest first
    "due_next": [ { "kind", "name", "last_on", "due_on", "due_soon", "overdue" } ] // soonest first
  }
}
```

Mapping to the prototype `PetRecord`: `passportNo` has no source yet (open question); `health.vet`/`lastVisit` come from the newest visit; `health.vaccines` from `due_next` where `kind = 'vaccination'` (`validTo` = `due_on`, `dueSoon` = `due_soon`); `health.allergies`/`medications`/`conditions` have no source in P1; `home.address` is `location` only; `exclusive` on a stamp is `tier_applied = 'certified'`; journey `kind: "vet"` is not produced (visits are in `visit_log`). Journey `type` values are the source codes (`pet_lifecycle_events.event_type_code`, `adoption_verified` / `adoption_revoked`, `pet_guardian_events.event_type`); P3 owns the wording.

## Writes

| RPC                                                                               | Returns                    | Rules                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `save_pet_profile_details(p_pet_id, p_details jsonb, p_expected_revision = null)` | `(revision, updated_at)`   | Primary Guardian. Only keys sent change; `null` clears. Keys: the `care` fields above plus `coat`, `eye_colour`, `city`, `state_province`, `postal_code`. Unknown key (a street, say): `22023`. Stale revision: `40001`                                                                                                                                                                                  |
| `save_guardian_pet_preferences(p_pet_id, p_preferences jsonb)`                    | `(updated_at)`             | Any active Guardian, for themselves. `contact_method` `platform_messages`/`email`/`phone`/`none`; `sharing_preference` `private`/`ask_me_first` (intent only: nothing is shared); `offer_interests` up to 20 texts; `event_invites` `off`/`nearby`/`any`; `rehoming_wish` text                                                                                                                           |
| `save_guardian_private_details(p_details jsonb)`                                  | `(updated_at)`             | Signed in, for themselves. `street_address_1`, `street_address_2`, `emergency_contact_name`, `emergency_contact_phone`, `emergency_contact_relationship`                                                                                                                                                                                                                                                 |
| `save_pet_visit(p_pet_id, p_visit jsonb)`                                         | `(visit_id)`               | Any active Guardian. `{visit_on (required, not future), visit_kind, practice_name, reason, summary, vaccinations: [{name, given_on = visit_on, next_due_on}], care: [{kind, description, next_due_on}]}`, at most 20 of each. Care `kind`: `checkup`, `recheck`, `dental`, `parasite_prevention`, `grooming`, `spay_neuter`, `microchip`, `lab_work`, `other`. Stored as Guardian-entered and unverified |
| `mark_pet_visit_entered_in_error(p_visit_id)`                                     | `(record_status, changed)` | The visit's author (while an active Guardian), the primary Guardian or an administrator. Marks the visit and its items; nothing is deleted                                                                                                                                                                                                                                                               |

## Certificates (decision 2)

- **Issued by the server** when a `pet_adoption_records` row is or becomes `verified` (shelter confirmation or administrator evidence review), once per adoption record; existing verified records were backfilled. Code `SC-XXXX-XXXX`: 8 characters from the D5 alphabet (no `0`/`O`, `1`/`I`/`L`), about 8.5 × 10¹¹ codes.
- **QR image:** `qr_image_path` in the private `pawsport-certificates` bucket (`<pet_id>/<certificate_id>.png`, PNG, 256 KB). Readable by the pet's active Guardians and administrators; written by the server only. **Generation is P1b** (see open items); until then the path is null and P3 can render a QR from the verify link client-side.
- **Revoke:** `revoke_pawsport_certificate(p_certificate_id, p_reason)` → `(status, revoked_at, changed)`. A platform administrator, or an owner/administrator of the issuing organization when it is an active, verified `shelter` or `rescue`. Reason required (`22023`). Anyone else: `42501`. Guardians cannot revoke or remove. Revoking again returns `changed = false`. Audited.
- **Public verify:** `verify_pawsport_certificate(p_code)` (anonymous allowed) → one row `(certified, shelter_name, issued_on, revoked)`. Case, spaces and hyphens are ignored. Wrong, malformed or demo code: `(false, null, null, null)`. `revoked` is true when the certificate was revoked or its adoption record no longer stands. Never the pet, Guardian or health data.

## Claim code (for P4)

`offer_claims.claim_code` (`SPX-XXXX-XXX`) is set by the server on every claim, existing claims included, and never changes. It identifies a stamp in the P4 route `/pets/:petId/offers/:claimCode`. It is **not** the redemption code (still a digest, shown once) and grants nothing: P4 must still authorize the caller.

## Visit log and production readiness (decision 3)

Slice C's eight clinical tables were left out of the R2–R4 releases, and those release merges also removed them from `integration`. P1 restores the three the visit log needs, `pet_clinical_encounters`, `pet_vaccinations` and `pet_care_records`, with slice C's columns for authorship (`author_kind`, `author_profile_id`), source (`source_kind`, `source_system_id`, `external_record_id`), `provenance_code`, `verification_status` and `record_status`. Changes from slice C: `pet_clinical_encounters.practice_name` (free text) added; `practitioner_id` and `import_batch_id` left out until practitioners and import staging return; `pet_care_records.care_kind` gains `checkup`, `recheck` and `lab_work`.

Review for a production apply:

- **Safe as built:** additive tables, RLS on every table, select-only grants, no anonymous access, no client writes, one write RPC that forces Guardian-entered/unverified provenance, append-oriented corrections, demo flag copied from the pet, indexes on every foreign key.
- **Gaps before production:** OD-002 is still listed as BLOCKING in `docs/DECISIONS.md`, and the slice C note required a separate privacy and security approval before any production release of clinical tables. Decision 3 approves Guardian entry for this milestone; the owner should confirm it also clears that production gate. No retention or export rule for health data yet. No document store (P7 adds uploads). Allergies, medications and conditions were restored in P1c (below).

## P1c additions (#558 comment 7630130155)

Migration `20261211180000_p1c_pawsport_number_verify_limit_health`.

- **`pawsport_view` adds two keys.** `pawsport_number` (`SP` + 7 digits; server-issued on pet insert, immutable, never reused; no client access to `pawsport_numbers`) and `health`: `allergies[]` (`allergen`, `reaction`, `severity`, `noted_on`), `medications[]` (`name`, `dose`, `frequency`, `route`, `starts_on`, `ends_on`, `current`) and `conditions[]` (`name`, `status` active/chronic/resolved, `onset_on`, `resolved_on`). Each item has `item_id`, `source_kind` and `verification_status`. Only active records appear. The rest of the shape is unchanged.
- **Health writes.** `save_pet_health_item(p_pet_id, p_kind, p_item)` → `(item_id)`, where `p_kind` is `allergy`, `medication` or `condition`. Any active Guardian. Recorded as Guardian-entered and unverified. `mark_pet_health_item_entered_in_error(p_kind, p_item_id)` → `(record_status, changed)`: its author while an active Guardian, the primary Guardian or an administrator. No client table writes.
- **Verify attempt limit.** `verify_pawsport_certificate` records each wrong code under a digest of the caller (user id, else the first `X-Forwarded-For` address; the raw address is not stored). After 10 wrong codes by one caller in 15 minutes, or 1000 across all callers in an hour: `P0001` `Too many incorrect codes. Wait a few minutes and try again.` (hint `too_many_attempts`). The function is now volatile, so call it with POST (the `supabase.rpc` default).
- **Production gate.** Decision 3 clears the restored health tables for Guardian-entered records only. A retention and export rule is required before the P6 release.

## Public pet page (#610 P1b)

Migration `20261223120000_p1b_public_sheltercard`. `public_sheltercard(p_ref text)` (anonymous allowed) → one row `(status, certificate_code, shelter_name, issued_on, pet_name, species, breed)`.

- **`p_ref`** is the printed SC code or a pet id. `status` is `certified`, `withdrawn` or `unknown`. A wrong ref, a demo card and a pet with no verified adoption all return the same `unknown` row, and all count toward the P1c attempt limit.
- **Pet fields** come back only on a card that stands, for a living pet whose record is active. Never returned: the Guardian, a photo path, location, identifiers, health, offer activity.
- **Where it renders:** `/verify/:code` (what the QR opens) and `/pets/:petId/card` for anyone who isn't the pet's Guardian (`src/components/sheltercard/PublicShelterCard.tsx`). Guardians get the full card from `pawsport_view`.
- **The QR carries the code, not the pet id.** A code belongs to one adoption, so after rehoming an old card shows "withdrawn"; a pet address would show the newer adoption.
- **Release order:** apply the migration before the app. `verify_pawsport_certificate` stays for the version already live; drop it in the P10b rename.
- **Before `main`:** the privacy notice change (D13, packet P9) should ship with this page.

## P2/P3: where it renders

The PawsPort book renders at `/pets/:petId/pawsport` (lazy route, entry point on the pet profile) from `pawsport_view` only. Components: `src/components/pawsport/`. The certificate QR is drawn in the browser from `/verify/:code` (`src/lib/qr-code.ts`). That public page (no sign-in) is now the ShelterCARD pet page; see [Public pet page](#public-pet-page-610-p1b). Beside the QR, the certificate page prints a readable **QR No.**: `SH` + the pet's first two letters + the PawsPort number digits (owner decision, #558 comment 7631319748). It is a label only and cannot look anything up; offer stamps link to `/pets/:petId/offers/:claimCode` (P4) and event stamps to `/events/:eventId`.

## Open items and assumptions

See the P1 and P1c checkpoints on #558. Still open: P1b QR image generation (deferred) and the health-data retention and export rule (before P6).
