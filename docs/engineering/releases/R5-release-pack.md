# R5 release pack (prepared, not run)

Status: **prepared 2026-12-08 for #442 (CB6), refreshed 2026-12-09 (CB22). Nothing here has been run against production.** Every production step below needs the founder's yes for R5 in chat, as R1–R4 did. Refresh the manifest when more PRs merge into `integration`.

Base when refreshed: `main` `2bbc65f` (R4 accepted at `2ed60b7`), `integration` `0deb89f`.

## What R5 contains

Merged into `integration`:

| PRs                          | Change                                                                      | Kind                   |
| ---------------------------- | --------------------------------------------------------------------------- | ---------------------- |
| #433                         | Directory Phase A: published partner directory                              | App                    |
| #417, #418, #419, #420, #421 | CX-04 to CX-07 (ecosystem, personas, savings calculator, Royal Oak), B6     | App                    |
| #441, #456, #457, #469       | C1 design system, readable-text rule, pill colours, A1 palette B            | App, CI, docs          |
| #443, #451, #459, #460       | X0 audit, X1 Guardian, X2 partner and X3 public pages on the design system  | App                    |
| #444                         | C2: business logo in public directory, profile and offer reads              | **Database**, app      |
| #447, #448, #449, #445, #446 | CB2 token ratchet, CB3 web manifest, CB4 Store cancel, Dependabot, evidence | CI, app, **DB**        |
| #452, #454                   | CB10 PP-2 PawsPort offer history read, CB11 hide suspended organizations    | **Database**           |
| #453, #463                   | CB9 CL-04 directory listings and ownership claims, XB7 claim screens        | **Database**, app      |
| #458, #462                   | CB13 CL-05 community programs (Royal Oak Locals), XB9 Royal Oak page        | **Database**, app      |
| #464, #465                   | CB14 CL-04B email PIN verification (Edge Function), CB16 auth controls      | **Database**, **Edge** |
| #467, #468                   | XB6, XB4                                                                    | App                    |
| #461, #416, #344, #450       | CB15 shelter list, contracts, decisions, this pack                          | Docs                   |

Open, to add if merged before the release: #466 XB8 PP-2 history in PawsPort (app), the run-19 CL-04B PIN screens (app), #470 CB15 `public_directory_listing` (**DB**), #471 CB20 advisor fixes (**DB**).

## Migration manifest (`integration` minus `main`)

| File                                                        | What it does                                                                                                           | Safe with the R4 app running?                                                              |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `20261208120000_r5_c2_public_business_logo.sql`             | Recreates `public_partner_directory` and `public_structured_offers` with a logo column; `logo_path` in profile details | **Yes.** One transaction, grants re-applied. The R4 app ignores the extra field            |
| `20261208130000_cb4_store_request_requester_cancel.sql`     | `store_requests.cancelled_by_requester_at`, requester read policy, `cancel_store_request`                              | **Yes.** Additive                                                                          |
| `20261208140000_cb10_pp2_pawsport_offer_history.sql`        | Two read functions over existing claims (PawsPort history); writes nothing                                             | **Yes.** Additive                                                                          |
| `20261208150000_cb9_cl04_directory_listings_and_claims.sql` | Directory listings, ownership claims, private claim evidence, curation and review RPCs                                 | **Yes.** New tables and functions only                                                     |
| `20261208160000_cb11_hide_suspended_org_profiles.sql`       | Profile and directory reads drop suspended, rejected and expired organizations                                         | **Yes.** A behaviour fix: such businesses stop showing publicly, as intended               |
| `20261208170000_cb13_cl05_program_org_type.sql`             | Adds the `community_program` organization kind (enum value, own file)                                                  | **Yes.** Must commit before the next file; `db push` applies files separately              |
| `20261208170100_cb13_cl05_royal_oak_locals.sql`             | Community programs, stewardship, reference rows, the Royal Oak program row and `provision_community_program`           | **Yes.** Does **not** create the program organization: that is a separate owner-gated call |
| `20261209100000_cb14_cl04b_claim_verification.sql`          | Listing `public_email`, PIN verification state, claim-verification RPCs                                                | **Yes.** Nothing sends mail until the Edge Function and its secret exist                   |
| `20261209200000_cb15_public_directory_listing.sql` (#470)   | One-listing public read for the claimable page                                                                         | **Yes.** Additive                                                                          |
| `20261209210000_cb20_advisor_fixes.sql` (#471)              | Fixed search path on `private.all_https`, drops a duplicate index, 77 foreign-key indexes                              | **Yes.** Index builds take a brief write lock per table; tables are small                  |

Order: **database first, then Edge Function, then the app.** Each migration is additive for the running R4 app, and the R5 app needs the new reads.

**Edge Function (new in R5):** `claim-verification` (`verify_jwt = true`), with `supabase/functions/_shared/claim-pin-provider.ts`. With no PIN email secret set it sends nothing. Setting the hosted secret is a separate owner gate.

## Rehearsal (local, before asking for the production yes)

1. Take a fresh **read-only** schema dump of production (`supabase db dump --linked`, schema only). This reads production, so ask the founder first.
2. Rebuild "production now" locally from the dump **plus** what a dump omits: storage buckets and policies, the `auth.users` profile trigger and the reference-table rows. Take these from a clean replay of `main` (pattern: `rehearse_prod_now.sh` in the private scratch tools).
3. Apply only the manifest files above, in order, one transaction per file. Expect no errors and no prompts.
4. Run the R5 pgTAP files: `r5_c2_public_business_logo`, `cb4_store_request_requester_cancel`, `cb10_pp2_pawsport_offer_history`, `cb9_cl04_directory_listings_and_claims`, `cb11_lifecycle_readback`, `cb13_cl05_royal_oak_locals`, `cl04b_claim_verification`, plus `cb15_public_directory_listing` and `cb20_advisor_fixes` if included. Also run the boundary suites: `anon_org_public_boundary`, `launch_demo_public_isolation`, `launch_public_program_boundary`, `phase_2_checkpoint_6_rpc_security`, `d6_offer_end_choice`.
5. Run the Edge Function tests (`supabase/functions/claim-verification/handler.test.ts`) and serve the function locally with no secret. Confirm that it sends nothing.
6. Run `supabase db push --dry-run` against production and confirm it lists exactly the manifest files.
7. Record the evidence on the R5 release issue.

## Production (founder yes required at each gate)

1. **Backup.** The project is on the free Supabase plan with no automatic backups. Take a manual data dump first and store it in restricted storage.
2. `supabase db push` (manifest files only). Check as anon: `public_partner_directory()`, `public_structured_offers()` and `public_directory_listings()` return rows, and `public_partner_profile_details` includes `logo_path`.
3. `supabase functions deploy claim-verification`, with no secret yet.
4. Promote the R5 app: merge `integration` into `main` with the founder's yes for that PR. Vercel deploys `main`.
5. Run the hosted acceptance (Pages workflow, hosted QA) and the founder UAT below. If marketplace data is thin, re-run the "Sample:" acceptance pack with a new tag (separate production-write yes).
6. Record `ACCEPTED_CODE_SHA` in `docs/engineering/state/release-state.yaml` only after acceptance.

**Separate owner gates, not part of the release yes:** `provision_community_program('royal-oak')`, the hosted PIN email secret, and production entry of the CB15 shelter rows (low-confidence rows checked first).

**Rollback.** App: redeploy the R4 commit on Vercel. Database: R5 changes are additive and the R4 app works with them, so no schema rollback is needed. Edge Function: delete `claim-verification`. If a read must be restored, recreate the R4 definitions from `20261206130000_d6_offer_end_choice.sql` and `20260910030000_launch_demo_public_isolation.sql`.

## Founder UAT checklist (phone first, then desktop)

Use one phone (about 390 px wide) and one desktop browser. Tick each line or note what you saw.

**Look and feel (C1, X1–X3, A1)**

- [ ] Header: dark navy with the ShelterPawtners lockup. The logo lifts slightly on hover and stays still when reduced motion is on in the OS.
- [ ] Buttons mean the same everywhere: a green ✓ saves, a red-tint ✕ cancels, the colourful gradient is only for publish/go live, and violet marks the main next step.
- [ ] Links and accents use the darker palette B and are easy to read on white.
- [ ] "Continue with Google" is a white button with dark text and is easy to read.
- [ ] No page scrolls sideways on the phone, and nothing is cut off.

**Businesses and offers (C2, Directory)**

- [ ] A business that uploaded a logo shows it on its offer, its business page and in the directory. One without a logo shows its initials.
- [ ] The business name on an offer opens its business page only when the business has published its profile.
- [ ] Offer pages still show value, eligibility, dates and terms before the claim button.
- [ ] A suspended business no longer appears in the directory or on its page.

**Guardian (X1, PP-2)**

- [ ] PawsPort, pet pages and "my offers" ("as claimed") look right and save as before.
- [ ] PawsPort shows your offer history with your own claims only, newest first. _(If #466 is included.)_

**Directory claims (CL-04, CL-04B)**

- [ ] A listed business that has not joined shows "Is this your organization? Claim this page".
- [ ] Signed in, start a claim. The listing then shows that a claim is being reviewed.
- [ ] PIN step: the screen asks for the code emailed to the listing's address. Before the email secret is set, note what the screen says. It must not claim that a code was sent. _(If the run-19 screens are included.)_
- [ ] A local business is approved by a correct PIN. A shelter or rescue then waits for an administrator to confirm it. Either way, the new organization starts as a draft.

**Royal Oak (CL-05, CX-07, XB9)**

- [ ] The Royal Oak page shows Royal Oak Locals and its participants, with no empty fields.
- [ ] Shelter listings from the CB15 list appear only after staff entry (owner-gated).

**Public pages (X3, CX-04 to CX-07, B6)**

- [ ] Home, Marketplace, RAVE Shelter (approved tagline only), Royal Oak, savings calculator, Support, login and register.

**Other**

- [ ] CB3: on Android Chrome, "Add to Home screen" shows the ShelterPawtners icon and name.
- [ ] CB4: signed in, request a Store item, see it and cancel it. The admin queue shows it as cancelled by you.

Decision at the end: **accept R5** (record the SHA), or list fixes for one more pass.
