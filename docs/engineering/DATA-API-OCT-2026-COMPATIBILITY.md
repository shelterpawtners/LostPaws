# October 2026 Supabase Data API compatibility and shared-header regression

Status: repository compatibility candidate for issue #316. Merge and deployment require separate approval.
Owner request: October 20, 2026. Deadline: October 30, 2026.
Source: https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically

## Hosted migration history and clean-environment replay

The October migration is additive and intended for disposable clean environments. It checks RLS and grants existing objects the required privileges. It changes neither data nor policies. Keep historical Git migration files intact.

The December 2 read-only verification found RLS enabled on all 62 public tables and all 704 proposed privileges already granted on the hosted target. The October migration remains absent from hosted history. The required hosted grant delta is zero.

| Git version      | Hosted version   | Evidence                                                                   |
| ---------------- | ---------------- | -------------------------------------------------------------------------- |
| `20260916090000` | `20260916091931` | Identical stored SQL after line-ending and outer-whitespace normalization. |
| `20260916135500` | `20260916183129` | Identical stored SQL after the same normalization.                         |
| `20261020120000` | Absent           | Current hosted grants already cover the snapshot.                          |
| `20261201120000` | `20261201120000` | Ledger entry and four live corrected policies verified.                    |
| `20261202000000` | `20261202000000` | Applied under the Git version according to the #340 checkpoint.            |

[A1 metadata verification](https://github.com/shelterpawtners/LostPaws/issues/316#issuecomment-7367265185) · [#340 hosted checkpoint](https://github.com/shelterpawtners/LostPaws/issues/316#issuecomment-7368688258)

Keep hosted apply and history disposition separate from this integration. A bulk push is unsuitable because the two September aliases differ from the preserved Git versions. October parity requires no hosted write. Run database resets only on disposable synthetic environments. The owner deferred backup readiness for demo-only data and retained it as a prerequisite before real customer data.

## Inventory: repository migrations that CREATE public tables

All 62 hosted public tables reconcile to this known migration family; tables created in the early prototype baseline must still be verified against a _clean_ local replay.

- **`20260906025003_festival_mvp_foundation.sql`**: profiles, participant_roles, organizations, organization_memberships, pets, guardianships, adoption_verification_requests, offers, organization_connections, offer_comments, conversations, conversation_participants, messages
- **`20260906091449_phase_1_platform_data_foundation.sql`**: role_definitions, user_roles, organization_types, organization_relationship_types, organization_relationships, organization_locations, partner_categories, organization_categories, provenance_types, source_systems, pet_identifiers, pet_external_identifiers, import_jobs, lifecycle_event_types, pet_lifecycle_events, offer_versions, offer_eligibility_rules, offer_locations, offer_claims, redemptions, economic_events, economic_event_lines, giving_providers, donation_recipients, donation_intents, donation_transactions, donation_allocations
- **`20260907100000_phase_2_partner_organization_foundation.sql`**: organization_onboarding_drafts, organization_candidate_dismissals, organization_access_requests, organization_duplicate_review_cases
- **`20260908090000_phase_2_checkpoint_2_partner_profiles.sql`**: organization_partner_profiles, organization_private_contacts, organization_social_links, organization_business_hours
- **`20260909100000_phase_2_offer_and_redemption_engine.sql`**: redemption_events
- **`20260909120000_phase_2_checkpoint_6_impact_reputation_giving.sql`**: partner_contribution_commitments, partner_contribution_settlement_evidence, partner_contribution_evidence_reviews, partner_good_standing_reviews
- **`20260910162500_data_architecture_pet_media_guardian_feed.sql`**: pet_media
- **`20260911002000_mvp_support_os_foundation.sql`**: support_tickets, support_ticket_messages, support_ticket_events
- **`20260912120000_track2_events_foundation.sql`**: events, event_participants
- **`20260914050000_issue_154_event_attendance_and_offer_linkage.sql`**: event_attendees
- **`20260915190000_store_products_foundation.sql`**: store_products
- **`20260915204000_store_requests_foundation.sql`**: store_requests

Some migrations contain comments about DROP TABLE or create objects in the non-API `private` schema; neither is a basis for recreating a public table. No `DROP TABLE public...` operation is introduced here.

## Compatibility patch and grants

`20261020120000_public_data_api_explicit_grants.sql` captures the **observed hosted grant envelope**, by Postgres role/table/operation, on October 20. It covers 62 public tables and the four existing public identity sequences. After the October 30 opt-in change, a fresh database replay reaches the same grant envelope without relying on implicit defaults. The safety guard fails if any public table has RLS disabled.

**This is backward-compatibility parity, not a claim that the historical grants are least-privilege.** Older defaults include broad anon DML grants for some tables; RLS currently prevents unauthorized row access. Tightening them is a separate reviewed security project with positive/negative API tests, not an incidental October 30 migration. No CRM permissions are granted by this patch.

New public tables must receive **explicit and minimal** `GRANT` statements alongside RLS/policies in their own migration (or use a documented `-- data-api-private: public.table_name` exemption). `scripts/check-data-api-grants.mjs` runs with `npm run check` to catch new tables missing that declaration. Dynamic SQL table creation requires manual review.

`supabase/config.toml` now explicitly sets `[api] auto_expose_new_tables = false` to exercise the upcoming default in local/preview environments.

## Candidate validation

1. Run CI Gate with the explicit-grant guard, public browser suite, intercepted form-submit regressions, and shared-header spec.
2. Run Database QA Gate in the disposable synthetic stack. Clean replay with implicit API exposure disabled must pass the grant assertions, guardian and organization row-access regressions, and all existing pgTAP tests.
3. Preserve the existing classifier, Persona QA and Hosted QA gate contracts. Record actual check results against the candidate revision and keep release acceptance separately owner-gated.

## Shared visual-system fix

The global header in `src/main.tsx` is assigned `siteHeader`; `src/site-header.css` scopes the dark opaque background, white navigation links, dropdown summary, focus/hover colors, and dark mobile panel to that actual shell. It does not globally style other `header` elements or change auth routes and business logic. A route-wide Playwright test verifies computed color, background, and keyboard-operable open/close controls on 12 public routes.

The base palette remains the brand-approved navy/purple/teal set. The public site is **not confirmed visually fixed in production** until the PR is merged, deployed, and browser-validated.
