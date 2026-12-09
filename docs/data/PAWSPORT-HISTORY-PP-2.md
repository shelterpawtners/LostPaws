# CL-06: PawsPort PP-2 offer history (contract)

**Status: APPROVED by the founder 2026-12-06 ([#398](https://github.com/shelterpawtners/LostPaws/issues/398#issuecomment-7463433785)), with default P-PP2-1 (own claims only)** ([#398 activation](https://github.com/shelterpawtners/LostPaws/issues/398#issuecomment-7462461820), [#325](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7462453479)). Implementation and the Codex CX-11 handoff start only after approval on #398. Not part of the R4 release candidate. **No monetary savings**: OD-003 (verified-savings standard) is still open, so this contract returns no savings amounts or totals.

## What PP-1, IF-05 and D7 already give (reused)

| Existing                                                                                            | Gives                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `offer_claim_details(p_claim_id = null)` (D7)                                                       | The caller's own claims, rendered **as claimed** from the frozen `offer_versions` row and the claim-time evidence (tier, benefit, item). Pet name and photo only while the caller is still the pet's active Guardian |
| `offer_claims` (`claimed`, `reserved`, `utilized`, `expired`, `cancelled`, `no_show`; `expires_at`) | Claim state                                                                                                                                                                                                          |
| `redemptions` (`pending`, `confirmed`, `reversed`, `disputed`; `confirmed_at`)                      | Redemption facts. Amount columns exist but are not customer-facing until OD-003                                                                                                                                      |
| `organizations.logo_path`, `public_name`                                                            | Stamp branding                                                                                                                                                                                                       |
| `offer_versions.market_side` via the offer (`pets`, `people`)                                       | Pet versus Guardian/household attribution                                                                                                                                                                            |

**No new table.** No stamps table, no copied claim rows, no totals table. One read RPC and one summary RPC over the existing facts.

## Interfaces

**`pawsport_offer_history(p_pet_id uuid = null, p_attribution text = null, p_before timestamptz = null, p_limit int = 25)`**

Signed in only (`42501`). Rows: the caller's own claims, newest first, keyset paged by `claimed_at` (`p_before`), `p_limit` 1–100.

- `p_pet_id`: only claims that named this pet. The caller must have claimed for it; there is no access through the pet itself (see privacy).
- `p_attribution`: `pet` or `household`; null for both.

Columns: every `offer_claim_details` column, plus:

| Column               | Meaning                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attribution`        | `pet` when the claim named a pet on a Pets-side offer; otherwise `household` (People-side offers and claims without a pet). A claim is never counted for both       |
| `display_state`      | `claimed` (open, not past `available_until`), `redeemed` (a `confirmed` redemption), `expired`, `cancelled`, `reversed` (its redemption was reversed), `disputed`   |
| `redeemed_at`        | `confirmed_at` of the confirmed redemption, else null                                                                                                               |
| `available_until`    | The earlier of the claim's `expires_at` and the claimed version's `offer_ends_at`; null when both are open                                                          |
| `business_logo_path` | Current logo of the business (stamp art); null when none. Same value and guard as R5 C2 (`private.public_business_logo_path`: own folder, JPEG/PNG/WEBP only; #444) |

**`pawsport_offer_summary(p_pet_id uuid = null)`** → one row: `open_claims`, `redeemed`, `expired`, `household_redeemed`, `pet_redeemed` (counts only, the caller's own claims). **No currency columns** until OD-003 is decided; the app shows benefit terms ("20% off"), not amounts saved.

## Privacy rules

- **Own claims only.** A Guardian sees the claims they made. A co-Guardian does not see another co-Guardian's claims for the same pet, and a new primary Guardian after a transfer does not see the previous Guardian's history (P-PP2-1 asks whether current co-Guardians should share pet history).
- After a transfer away, the former Guardian keeps their own history, with pet name and photo removed (as in D7).
- Businesses, shelters and administrators get no rows from these RPCs. Redemption codes are never returned (only digests exist).
- No clinical or adoption-evidence data is joined.

## Acceptance criteria

1. Migration-only (two `security definer` read functions, `search_path = ''`); clean replay; full pgTAP suite passes.
2. pgTAP: own claims only; co-Guardian and post-transfer isolation; pet filter refuses another Guardian's pet history by returning no rows; attribution never double counts (a People-side claim with a pet is `household`); each `display_state` from real claim/redemption rows including reversal; paging is stable; anonymous `42501`.
3. As-claimed fields equal `offer_claim_details` for the same claim (shared helper, no divergence).
4. `INTERFACES.md` and types in the same PR; CX-11 renders stamps from these rows only.

## Parked for the founder

- **P-PP2-1:** Should current co-Guardians see each other's claims for a shared pet? Default proposed: no (each sees their own).
- **OD-003 (existing):** Customer-facing verified savings. Until decided, no savings amounts or totals appear anywhere in PawsPort.
