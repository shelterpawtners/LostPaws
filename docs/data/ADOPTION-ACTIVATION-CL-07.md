# CL-07: shelter adoption activation (design and manual-path contract)

**Status: APPROVED; manual source path implemented (database contract) in packet J2 on [#442](https://github.com/shelterpawtners/LostPaws/issues/442)** (founder approval #442 comment 7576093895, 2026-12-10; P-CL07-2 defaults approved). The CSV batch, provider feeds, the screens and email delivery are separate packets. No real invitation or data import is authorized by this document. Original design context: [#325](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7462453479), [#400](https://github.com/shelterpawtners/LostPaws/issues/400#issuecomment-7462461452), research [#48](https://github.com/shelterpawtners/LostPaws/issues/48).

## Goal

Today a Guardian starts verification and the shelter confirms. Activation reverses the direction: **the shelter records an adoption it performed and the adopter receives one invitation** to claim the pet's PawsPort, already verified. The same staging contract later accepts a CSV upload or an authorized shelter-software provider feed.

## What already exists (reused)

| Existing                                                                                                                | Role in activation                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `pets`, `guardianships` (server-created only, DB-1 B), `pet_guardian_events`                                            | The pet and its primary Guardian are created at acceptance, by the server                                |
| `pet_adoption_records` (one verified row per pet) + `pet_adoption_record_sources` (each contribution with provenance)   | The verified adoption, with a new source path `shelter_record`                                           |
| `adoption_verification_requests`, `shelter_confirmation_reviews`, `approved_shelter_contacts`                           | Unchanged Guardian-initiated path; activation must not weaken it                                         |
| `source_systems` (`manual`, `csv`, `api`), `import_jobs` (batch totals), `pet_external_identifiers` (unique per source) | Source and batch provenance; shelter animal IDs                                                          |
| `organization_memberships` of an active `shelter` or `rescue` organization                                              | Who may record activations                                                                               |
| `private.secure_tokens` (digest only)                                                                                   | The single-use invitation token                                                                          |
| IF-05 eligibility                                                                                                       | A pet activated this way is certified because its adoption record is `verified`; no new eligibility rule |

## Proposed delta

**`private.adoption_activations`** (new; no client reads, RPCs only)

| Column                                                                                                                          | Notes                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`, `shelter_organization_id`, `created_by`                                                                                   | Recorded by an active member of an active shelter or rescue                                                                    |
| `source_system_id`, `import_job_id` (null for manual), `source_animal_id`, `source_adoption_id`                                 | Unique `(source_system_id, source_adoption_id)`: re-sending a row is idempotent                                                |
| `adopter_email` (private), `adopter_name`                                                                                       | Minimum contact data; never shown to businesses or other shelters                                                              |
| `pet_name`, `species`, `breed`, `sex`, `approximate_birth_date`, `microchip_number`                                             | Basic identity only. **No clinical data** (vaccines, conditions and records stay behind OD-002)                                |
| `adoption_date`, `consent_basis`                                                                                                | `consent_basis`: `adoption_agreement` (the shelter's agreement tells the adopter about ShelterPawtners) or `adopter_requested` |
| `status`                                                                                                                        | `staged`, `invited`, `accepted`, `declined`, `expired`, `withdrawn`, `conflict`, `purged`                                      |
| `token_id`, `invited_at`, `reminder_sent_at`, `expires_at`, `accepted_by`, `accepted_at`, `resulting_pet_id`, `conflict_reason` | Lifecycle                                                                                                                      |

**`pet_adoption_records.first_verification_path`** and **`pet_adoption_record_sources.verification_path`** gain `shelter_record`; provenance `shelter_verified`.

## Interfaces (contract for a later implementation packet)

| RPC                                                                                                 | Who                          | Behaviour                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record_adoption_activation(p_shelter_organization_id, p_activation jsonb)`                         | active shelter/rescue member | Stages one adoption (manual source). Validates required fields and `consent_basis`. Returns `(activation_id, status, changed)`                                                                                                                                    |
| `stage_adoption_activation_batch(p_shelter_organization_id, p_rows jsonb, p_source_reference text)` | active shelter/rescue member | CSV path: one `import_jobs` row with received/created/updated/rejected totals and per-row results. Same contract later for an authorized provider (`source_type = 'api'`)                                                                                         |
| `send_adoption_activation(p_activation_id)`                                                         | shelter member               | One invitation email with a single-use token (digest stored); at most one reminder asked for by the shelter; expiry proposed 30 days                                                                                                                              |
| `preview_adoption_activation(p_token)`                                                              | the invitee (signed in)      | Shelter name, pet basics, adoption date. Nothing else                                                                                                                                                                                                             |
| `accept_adoption_activation(p_token, p_link_existing_pet_id uuid = null)`                           | the invitee (signed in)      | One transaction: create the pet **or** link the invitee's existing pet (only after the invitee confirms the match), create the primary guardianship, the external identifier and the verified adoption record with its `shelter_record` source; audit; `accepted` |
| `decline_adoption_activation(p_token)`, `withdraw_adoption_activation(p_activation_id, p_reason)`   | invitee / shelter            | Terminal states                                                                                                                                                                                                                                                   |

**Paperwork (#607).** Before the invitation or sign-up code goes out, the shelter uploads the adoption paperwork; its own record is its confirmation. See [INTERFACES](../engineering/INTERFACES.md#607-adoption-paperwork-and-shelter-confirmation).

## Conflict handling

| Case                                                                     | Result                                                                                                        |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Same `(source_system, source_adoption_id)` sent again                    | Same row; changed fields recorded only while `staged`                                                         |
| `source_animal_id` already linked to a pet in `pet_external_identifiers` | `conflict` (`existing_external_id`); platform review. Never a second pet                                      |
| Invitee already has a pet with the same microchip                        | Accept screen offers to link that pet; nothing merges without the invitee's choice                            |
| Pet already has a different active primary Guardian                      | `conflict` (`other_guardian`); no access is granted; platform review                                          |
| Invitee's account email differs from the invited email                   | Emailed link: `conflict` (`email_mismatch`), platform review. Sign-up code: allowed. Both emails are recorded |
| Shelter is not active, or the member's membership ends before sending    | Refused (`42501`)                                                                                             |

## Privacy and retention

- The adopter's email and name are used for the invitation and reminders below (wording and consent pending attorney review), and are visible only to the recording shelter's active members and platform administrators.
- Nothing is removed because of age (owner direction, 2026-12-31). A person's contact details are removed when that person asks.
- No business, other shelter or other Guardian can read an activation.

## Acceptance criteria for the later implementation packet

1. Migration-only; clean replay; full pgTAP suite passes.
2. Tests for every conflict row above, idempotent re-send, token single use and expiry, cross-shelter isolation, non-member refusal, and that acceptance produces exactly one pet, one primary guardianship and one verified adoption record that IF-05 previews as `certified`.
3. Synthetic local data only. No real emails sent, no real shelter data, no provider connection.

## Parked for the founder

- **P-CL07-1:** Consent wording shelters must have in their adoption agreement, and legal review of it.
- **P-CL07-2:** Invitation expiry (proposed 30 days). Retention is decided: keep until the person asks.
- **P-CL07-3:** Which provider integrations to pursue after the CSV path (research on #48; no agreements authorized).

## Implementation: manual path (J2)

Migration `supabase/migrations/20261210160000_cl07_adoption_activation.sql`, tests `supabase/tests/cl07_adoption_activation.sql`. Errors: `42501` authority, `22023` input, `23514` state.

| RPC                                                                                                                                                                | Caller                                                                                         | Returns                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record_adoption_activation(p_shelter_organization_id, p_activation jsonb)`                                                                                        | active member of an active shelter or rescue                                                   | `(activation_id, status, changed)`; `status` is `staged`, or `conflict` when the animal id is already on a pet                                                                         |
| `send_adoption_activation(p_activation_id)`                                                                                                                        | same                                                                                           | `(activation_id, status, delivery_kind, changed)`; first call queues the invitation, a call after delivery queues the one reminder                                                     |
| `withdraw_adoption_activation(p_activation_id, p_reason)`                                                                                                          | same                                                                                           | `(activation_id, status, changed)` from `staged`, `invited` or `conflict`                                                                                                              |
| `list_adoption_activations(p_shelter_organization_id, p_status = null)`                                                                                            | that shelter's members; platform administrators (null organization: conflicts awaiting review) | one row per activation, with delivery states and `can_send`, `can_remind`, `can_withdraw`                                                                                              |
| `preview_adoption_activation(p_token)`                                                                                                                             | signed-in invitee                                                                              | `availability` (`open`, `expired`, `closed`), shelter name, pet basics, adoption date, expiry, `link_candidate_pet_ids` (the caller's own pets with the same microchip)                |
| `accept_adoption_activation(p_token, p_link_existing_pet_id = null)`                                                                                               | signed-in invitee                                                                              | `result` (`accepted`, `already_accepted`, `conflict`, `expired`, `unavailable`), `pet_id`, `guardianship_id`, `adoption_record_id`, `conflict_reason`                                  |
| `decline_adoption_activation(p_token)`                                                                                                                             | signed-in invitee                                                                              | `result` (`declined`, `unavailable`)                                                                                                                                                   |
| `decline_adoption_signup_code(p_code)`                                                                                                                             | signed-in holder of the sign-up code                                                           | `result` (`declined`, `unavailable`)                                                                                                                                                   |
| `claim_adoption_activation_deliveries(p_limit, p_lease_seconds)`, `complete_adoption_activation_delivery(p_delivery_id, p_lease_token, p_delivered, p_error_code)` | service role (mailer)                                                                          | same lease contract as J1 outreach (#484); the raw token is returned once per claim; completion returns `sent`, `retry_scheduled`, `delivery_failed`, `state_changed` or `stale_lease` |
| `purge_adoption_activations()`                                                                                                                                     | service role or platform administrator                                                         | `(expired_count, purged_count, contact_cleared_count)`                                                                                                                                 |

`p_activation` fields: `source_adoption_id`, `adopter_email`, `adopter_name`, `pet_name`, `species`, `adoption_date`, `consent_basis` (required); `source_animal_id`, `breed`, `sex` (`female`, `male`, `unknown`), `approximate_birth_date`, `microchip_number` (optional). Any other field is refused, so no clinical data can be staged.

Decisions and assumptions in this packet:

- **Per-shelter keys.** Every shelter shares the `manual` source system, so the idempotency key is `(shelter, source system, source adoption id)` and the animal id is stored in `pet_external_identifiers` as `<shelter organization id>:<animal id>`. When a shelter has no adoption number, the screen sends a generated id per form.
- **Expiry and retention.** An invitation expires 30 days after its delivery. Contact details, pet details, microchips and the outcome are kept (`20270103100000`).
- **Linking.** An existing pet can be linked only when it carries the same microchip and the invitee is its primary Guardian. If the microchip is on someone else's pet, the result is `conflict` (`other_guardian`).
- **Self-recording.** If the member who recorded an adoption accepts it, the result is `conflict` (`recorder_is_invitee`) for platform review. This is one more reason than the design listed. Any other member of the recording shelter, whatever their membership status, also goes to review (`shelter_member`). `platform_review_adoption_activation(p_activation_id, p_decision, p_note)` lets an administrator `approve` (the same link or code works again, for that person) or `decline` these and `email_mismatch`; duplicate pets are not decided there.
- **Microchip.** It is added as `shelter_entered` and `unverified`, because no registry check happens.
- **Consent basis.** The value set (`adoption_agreement`, `adopter_requested`) is a **placeholder** in `private.adoption_activation_consent_bases` until P-CL07-1 decides the wording and legal review. No consent text is stored or shown.
- **Email delivery.** It comes from the provider-backed Edge Function (J1's adoption verification outreach function or a sibling). Demo rows are flagged `is_demo` and are never sent to a real provider.

## Invitation sender (#607 S2)

`supabase/functions/adoption-activation-outreach` sends queued invitations and reminders, and runs `purge_adoption_activations` (expiry only) on every run. The shelter queues the invitation and one reminder of its own (`send_adoption_activation`); scheduled reminders are described below and are switched off. The accept page reads the link as `/adopted/invite#token=<token>`, matching the Guardian invitation format and the mailer's link. Every email also links to `/adopted/stop-email#token=<token>`, which stops adoption email to that address without signing in (`stop_adoption_invitation_email`; only a digest of the address is kept). A shelter can queue 50 emails in 24 hours (`daily_email_limit`). An email is tried five times at most; when a result was never recorded, the next try sends the same link with the same idempotency key, otherwise a new link replaces the old one. Names cannot contain a web or email address. The page removes the token from the address bar once read and keeps it in the browser for up to a day through sign-in or join. The hosted Auth redirect allow-list must cover `/adopted` and `/adopted/invite`. Demo rows are never sent to a real provider. The consent sentences in `_shared/adoption-activation-email.ts` are pending attorney review.

**Scheduled reminders** (`20270103100000`, switched off). `private.guardian_lead_reminder_settings` holds the days after the invitation: weekly in the first month, then every 15 days, at most 29 days within 365. Each mailer run queues what is due (`private.queue_adoption_reminders`) and renews the invitation for 30 days, also when its link had already expired. They stop when the person joins, declines or opts out, when the shelter withdraws the invitation, names someone else or offers the pet again. One address gets at most 30 emails in 12 months, whoever asked for them (`yearly_email_limit`), and scheduled ones are at least 5 days apart.

**When a person asks.** `platform_stop_adopter_email(p_activation_id)` records an opt-out that came by email or phone. `platform_remove_adopter_details(p_activation_id)` removes the name, email, sign-up code and admin notes from every adoption recorded for that address, ends open invitations and opts the address out. Pet details, microchips and adoption papers stay. Administrators only.

**Expiry without email.** `private.run_adoption_retention()` only expires old invitations. Migration `20270101400000` schedules it daily only where `pg_cron` is already enabled. Enabling it on production is an owner decision; afterwards run `select cron.schedule('adoption-retention', '17 7 * * *', 'select private.run_adoption_retention()')` once. Until then an administrator can call `purge_adoption_activations()`.

Not deployed, scheduled or configured. Going live needs the owner's approval for:

| Where                    | Name                               | Value                                                                       |
| ------------------------ | ---------------------------------- | --------------------------------------------------------------------------- |
| Supabase function secret | `ADOPTION_INVITE_INVOKE_SECRET`    | long random string                                                          |
| Supabase function secret | `ADOPTION_INVITE_EMAIL_PROVIDER`   | `resend`                                                                    |
| Supabase function secret | `ADOPTION_INVITE_EMAIL_FROM`       | verified sender                                                             |
| Supabase function secret | `ADOPTION_INVITE_REPLY_TO`         | optional                                                                    |
| Supabase function secret | `ADOPTION_INVITE_SITE_URL`         | public `https` origin                                                       |
| Supabase function secret | `ADOPTION_INVITE_POSTAL_ADDRESS`   | sender's postal address, printed in every email; nothing is sent without it |
| Supabase function secret | `RESEND_API_KEY`                   | shared with the other mailers                                               |
| GitHub secret            | `ADOPTION_INVITE_INVOKE_SECRET`    | same string                                                                 |
| GitHub variable          | `ADOPTION_INVITE_FUNCTION_URL`     | deployed function URL                                                       |
| GitHub variable          | `ADOPTION_INVITE_SCHEDULE_ENABLED` | `true` turns on the hourly run (`.github/workflows/adoption-invites.yml`)   |
