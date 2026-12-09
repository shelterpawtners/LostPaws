# CL-07: shelter adoption activation (design only)

**Status: PROPOSED design, awaiting founder approval. Design only:** no new adoption activation workflow, live integration, real invitation or data import is authorized by this document ([#325](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7462453479), [#400](https://github.com/shelterpawtners/LostPaws/issues/400#issuecomment-7462461452), research [#48](https://github.com/shelterpawtners/LostPaws/issues/48)). Not part of the R4 release candidate.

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
| `send_adoption_activation(p_activation_id)`                                                         | shelter member               | One invitation email with a single-use token (digest stored); at most one reminder; expiry proposed 30 days                                                                                                                                                       |
| `preview_adoption_activation(p_token)`                                                              | the invitee (signed in)      | Shelter name, pet basics, adoption date. Nothing else                                                                                                                                                                                                             |
| `accept_adoption_activation(p_token, p_link_existing_pet_id uuid = null)`                           | the invitee (signed in)      | One transaction: create the pet **or** link the invitee's existing pet (only after the invitee confirms the match), create the primary guardianship, the external identifier and the verified adoption record with its `shelter_record` source; audit; `accepted` |
| `decline_adoption_activation(p_token)`, `withdraw_adoption_activation(p_activation_id, p_reason)`   | invitee / shelter            | Terminal states                                                                                                                                                                                                                                                   |

## Conflict handling

| Case                                                                     | Result                                                                             |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Same `(source_system, source_adoption_id)` sent again                    | Same row; changed fields recorded only while `staged`                              |
| `source_animal_id` already linked to a pet in `pet_external_identifiers` | `conflict` (`existing_external_id`); platform review. Never a second pet           |
| Invitee already has a pet with the same microchip                        | Accept screen offers to link that pet; nothing merges without the invitee's choice |
| Pet already has a different active primary Guardian                      | `conflict` (`other_guardian`); no access is granted; platform review               |
| Invitee's account email differs from the invited email                   | Allowed: the token proves the invitation reached them. Both are recorded           |
| Shelter is not active, or the member's membership ends before sending    | Refused (`42501`)                                                                  |

## Privacy and retention

- The adopter's email and name are used for one invitation and one reminder only, never for marketing, and are visible only to the recording shelter's active members and platform administrators.
- Unaccepted activations are purged (contact data cleared, `purged`) after a retention period (proposed 90 days); accepted ones keep only the provenance needed for the adoption record.
- No business, other shelter or other Guardian can read an activation.

## Acceptance criteria for the later implementation packet

1. Migration-only; clean replay; full pgTAP suite passes.
2. Tests for every conflict row above, idempotent re-send, token single use and expiry, cross-shelter isolation, non-member refusal, and that acceptance produces exactly one pet, one primary guardianship and one verified adoption record that IF-05 previews as `certified`.
3. Synthetic local data only. No real emails sent, no real shelter data, no provider connection.

## Parked for the founder

- **P-CL07-1:** Consent wording shelters must have in their adoption agreement, and legal review of it.
- **P-CL07-2:** Retention period for unaccepted activations (proposed 90 days) and invitation expiry (proposed 30 days).
- **P-CL07-3:** Which provider integrations to pursue after the CSV path (research on #48; no agreements authorized).
