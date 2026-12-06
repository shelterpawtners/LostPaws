# R3: retire the legacy offer path (plan)

Status: **plan, owner-requested 2026-12-05** (#355: "we should not try keeping old ways"; "Yes, plan R3 now"). Nothing here is applied. Database work is built on a held branch and merged to `integration` only after R2 ships, so `integration` stays releasable. R3 goes live only with founder approval, after a rehearsal like R2's.

## Goal

One offer path. Every offer is a structured offer with a fixed side (Pets or People), scope, standard and certified benefits, immutable published versions and the public structured list. The legacy offer commands, the legacy Marketplace list and the separate side table go away.

## Order

1. **R2 live:** structured builder (DB-1 A) and Codex's offer editor (#361).
2. **Demo rebaseline:** removes most legacy offers (demo and test ones).
3. **R3:** converts or ends the legacy offers that remain, then removes the legacy path.

## Database (Claude)

| Step | Change                                                                                                                                                                                                                     |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Handle surviving legacy offers per the founder's decision (convert to structured, or end them). Their claims and redemptions stay as history.                                                                              |
| 2    | `offers.market_side` becomes a required column (from the side record), and the scope and benefit tables point at `offers` directly. `offer_market_sides` is dropped. The `shared` channel is retired.                      |
| 3    | A structured claim operation (standard tier only; certified eligibility stays blocked until IF-05) writes the claim and its claim-time evidence. **Needs founder approval** (claim packet).                                |
| 4    | Drop `create_partner_offer`, `revise_partner_offer`, `set_partner_offer_state`, `duplicate_partner_offer`, `public_active_offers` and `claim_offer`. Keep `set_partner_offer_image_path` (it works for structured offers). |
| 5    | `INTERFACES.md`, types and pgTAP. Every removed command gets a test that it is gone and that its replacement covers the same case.                                                                                         |

## App (Codex), before R3 can ship

| Today (legacy)                                                      | Switch to                                                                                           |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `src/components/OfferManager.tsx`: create, revise, state, duplicate | Structured builder screens (#361), `set_structured_offer_status`, `start_structured_offer_revision` |
| `src/lib/offer-media.ts`                                            | Same media rules on structured offers                                                               |
| `src/components/OfferMarketplace.tsx`: `public_active_offers`       | `public_structured_offers`                                                                          |
| `src/components/marketplace/MarketplaceOffer.tsx`: `claim_offer`    | The new structured claim operation (step 3)                                                         |
| e2e covering the legacy paths                                       | Structured equivalents                                                                              |

## Release

Same as R1 and R2: a fresh read-only schema dump, a local rehearsal, a dry run listing exactly the R3 files, a manual backup, database first only where the running app is unaffected. Because R3 removes commands the R2 app uses, **the app switch (Codex) ships before or together with the removals**: removals apply only after the new app is live.

## Progress

- Step 1 (held branch `claude/r3-legacy-conversion`): `convert_legacy_offer` lets a business turn its own legacy offer into a structured draft in place, keeping the offer id, image, claims and history. The business sets the standard and certified benefits itself, because a legacy offer recorded one value for everyone and the certified tier is a pricing decision. Public programs and ended offers do not convert (#355 CLAUDE-14). Offers nobody converts are ended when the legacy path is removed (step 4).
- Step 3 (held draft PR #366): `claim_structured_offer`, standard tier only.
- R3b (steps 1, 2 and 4; branch `claude/r3b-removals`, PR to `integration`): unconverted legacy offers end with one audit row each; `offers.market_side` is required and the scope, benefit and evidence tables point at `offers`; `offer_market_sides`, `offers.channel`, the `shared` channel and the `market_channel` type are gone; the six legacy commands are removed. `convert_legacy_offer` is retired too, because no legacy offer remains to convert (#355 CLAUDE-15). Ended legacy offers take their side from their channel (`shared` maps to Pets). Only business offers can be live again.

## Founder decisions needed

- What happens to legacy offers that survive the rebaseline: convert, or end.
- Approve the claim packet (standard-tier structured claims).
