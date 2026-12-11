# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.4 PawsPort release (#558) ready for founder acceptance; R5.3 accepted at 2b09a0d and live on main 390d427; R5.2 live with its founder acceptance still open
CURRENT_CHECKPOINT: R5.4 release PR #565 to main: release/r5.4 = integration f544c06 (PawsPort P1, P1c, P2/P3 book, /verify page, P4 claimed-offer page; LP1 listing sections; CL-08 signed-out claim link; phone hero logo) plus main merged without conflicts. Founder GO in chat 2026-12-11 ('Yes, release R5.4', recorded on #558). All five migrations (LP1, CL-08, P1, P1c, P4) applied to production 2026-12-11 with md5 guards and rolled-back rehearsals: 115 migrations = 115 repository files; smoke passed (docs/engineering/releases/R5.4.md).
NEXT_CHECKPOINT: Merge #565 on green, then founder acceptance of R5.4 on the live site: phone smoke of the PawsPort book, an offer stamp to its claim page, and a real-phone scan of the certificate QR to /verify; then record the accepted SHA at COMPLETE. Owner settings still open for CL-08: Auth redirect allow-list and OTP expiry 1800 s. R5.2 founder acceptance stays open. Founder go/no-go stays required for production database pushes, main merges, live data writes, Supabase Pro before customer data, email setup and the verified-savings and money gates.
OWNER_DECISION_REQUIRED: NO
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: 2b09a0d138f81b6373bbfbebbfa0062f0e2aa9c8
ACCEPTANCE_RUNTIME: OWNER_UAT_2026_12_11_R5_3_PR_HEAD
ACCEPTANCE_DEPLOYED_SHA: 390d4270aa3c98261cc146d6ca860d959e4a02b4

## Contract

The required top-level fields are `STATUS`, `CURRENT_PHASE`,
`CURRENT_CHECKPOINT`, `NEXT_CHECKPOINT`, `OWNER_DECISION_REQUIRED`,
`SAFE_TO_CONTINUE`, and `ACCEPTED_CODE_SHA`. Workflows and
`scripts/update-ai-ops-status.sh` parse this path directly.

`docs/AI-HANDOFF.md` remains a field-compatible legacy adapter for inbound
links and integrations. Its status block is generated from the same source
(`docs/engineering/state/release-state.yaml`) and kept synchronized
automatically; it is not independently hand-edited.
