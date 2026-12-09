# R5 release pack (prepared, not run)

Status: **prepared 2026-12-08 for #442 (CB6). Nothing here has been run against production.** Every production step below needs the founder's yes for R5 in chat, as R1–R4 did. Refresh the manifest when more PRs merge into `integration`.

Base when written: `main` `2bbc65f` (R4 accepted at `2ed60b7`), `integration` `b1da378`.

## What R5 contains

| PR                           | Change                                                                       | Kind              |
| ---------------------------- | ---------------------------------------------------------------------------- | ----------------- |
| #433                         | Directory Phase A: published partner directory                               | App               |
| #417, #418, #419, #420       | CX-04 to CX-07: connected ecosystem, personas, savings calculator, Royal Oak | App               |
| #421                         | B6 support                                                                   | App               |
| #441                         | C1: Impeccable tokens, primitives, one `Button`, header, brand assets        | App, CI, docs     |
| #444                         | C2: business logo in public directory, profile and offer reads               | **Database**, app |
| X1–X3 (Codex, pending)       | Page migration onto the design system                                        | App               |
| #447, #448, #449 (if merged) | CB2 token ratchet, CB3 web manifest, CB4 Store requester cancel              | CI, app, **DB**   |
| #416, #344 (if merged)       | Contracts and decisions (docs only)                                          | Docs              |

## Migration manifest (`integration` minus `main`)

| File                                                                          | What it does                                                                                                                                                                            | Safe with the R4 app running?                                                                                                                          |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `20261208120000_r5_c2_public_business_logo.sql`                               | New `private.public_business_logo_path`; drops and recreates `public_partner_directory` and `public_structured_offers` with one extra column; adds a `logo_path` key to profile details | **Yes.** One transaction, grants re-applied inside it. The R4 app ignores the extra field. A request during the apply waits on the lock, then succeeds |
| `20261208130000_cb4_store_request_requester_cancel.sql` (only if #449 merges) | Adds `store_requests.cancelled_by_requester_at` (nullable) and its check, a requester read policy and `cancel_store_request`                                                            | **Yes.** Additive. Signed-in requesters can read their own rows; the R4 app never asks                                                                 |

Order: **database first, then the app.** Each R5 migration is additive for the running R4 app, and the R5 app needs the new fields.

## Rehearsal (local, before asking for the production yes)

1. Take a fresh **read-only** schema dump of production (`supabase db dump --linked`, schema only). This is a production read: ask the founder.
2. Rebuild "production now" locally from the dump **plus** what a dump omits: storage buckets and policies, the `auth.users` profile trigger and the reference-table rows, taken from a clean replay of `main` (pattern: `rehearse_prod_now.sh` in the private scratch tools).
3. Apply only the manifest files above, in order. Expect no errors and no prompts.
4. Run the pgTAP files for R5 (`r5_c2_public_business_logo.sql`, plus `cb4_store_request_requester_cancel.sql` if included) and the public-boundary suites (`anon_org_public_boundary.sql`, `launch_demo_public_isolation.sql`, `d6_offer_end_choice.sql`).
5. Run `supabase db push --dry-run` against production and confirm it lists exactly the manifest files.
6. Record the evidence on the R5 release issue.

## Production (founder yes required at each gate)

1. **Backup.** The project is on the free Supabase plan with no automatic backups: take a manual data dump first and store it in restricted storage.
2. `supabase db push` (manifest files only). Check: `public_partner_directory()` and `public_structured_offers()` return rows as anon; `public_partner_profile_details` includes `logo_path`.
3. Promote the R5 app: merge `integration` into `main` with the founder's yes for that PR; Vercel deploys `main`.
4. Run the hosted acceptance (Pages workflow, hosted QA) and the founder UAT below. Re-run the "Sample:" acceptance pack with a new tag if marketplace data is thin (separate production-write yes).
5. Record `ACCEPTED_CODE_SHA` in `docs/engineering/state/release-state.yaml` only after acceptance.

**Rollback.** App: redeploy the R4 commit on Vercel. Database: R5 changes are additive; the R4 app works with them, so no schema rollback is needed. If one is wanted, recreate the R4 definitions of the three read functions from `20261206130000_d6_offer_end_choice.sql` and `20260910030000_launch_demo_public_isolation.sql`.

## Founder UAT checklist (phone first, then desktop)

Use one phone (about 390 px wide) and one desktop browser. Tick each line or note what you saw.

**Look and feel (C1, X1–X3)**

- [ ] Header: dark navy, ShelterPawtners lockup, the logo lifts slightly on hover, and does not move when reduced motion is on in the OS.
- [ ] Buttons mean the same everywhere: green ✓ saves, red-tint ✕ cancels, the colourful gradient only for publish/go live, violet for the main next step.
- [ ] "Continue with Google" is a white button with dark text and is easy to read.
- [ ] No page scrolls sideways on the phone; nothing is cut off.
- [ ] Colours: approve the final values, or list changes (assumption A1).

**Businesses and offers (C2, Directory)**

- [ ] A business that uploaded a logo shows it on its offer, its business page and in the directory; one without a logo shows its initials.
- [ ] The business name on an offer opens its business page only when the business has published its profile.
- [ ] Offer pages still show value, eligibility, dates and terms before the claim button.

**Guardian (X1)**

- [ ] PawsPort, pet pages and "my offers" ("as claimed") look right and save as before.

**Business (X2)**

- [ ] Profile stepper, offer builder, Manage Offers and redemption work with the new buttons; publishing still asks for terms.

**Public pages (X3, CX-04 to CX-07, B6)**

- [ ] Home, Marketplace, RAVE Shelter (approved tagline only), Royal Oak, savings calculator, Support, login and register.

**If included**

- [ ] CB3: on Android Chrome, "Add to Home screen" shows the ShelterPawtners icon and name.
- [ ] CB4: signed in, request a Store item, see it, cancel it; the admin queue shows it as cancelled by you.

Decision at the end: **accept R5** (record the SHA), or list fixes for one more pass.
