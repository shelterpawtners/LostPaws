# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.7 directory paging (#513, PD-4) release PR #573 to main merging on green, founder yes given in chat 2026-12-13; R5.4 and R5.6 accepted at ed5c68b; R5.2 founder acceptance still open
CURRENT_CHECKPOINT: R5.7 = main 265085b plus #571 (PD-1 batch 1 import tooling) and #572 (PD-4: public_directory_listings gains type filter, offset and true counts; the shelters and rescues Directory shows real totals and Show more). Production database already on migration 20261213120000 after a verified backup (R5.7.md); 192 public listings and 5 events live from batch 1. Local: pgTAP 131 assertions, npm run check, real-backend paging run at 375 px and the intercepted directory spec (9 tests) green (docs/engineering/releases/R5.7.md).
NEXT_CHECKPOINT: Merge the R5.7 release PR into main on green, check the live /shelters and /directory?category=shelters-rescues at phone and desktop, then the founder accepts R5.7 on a phone (R5.7.md acceptance list) and the accepted SHA is recorded at COMPLETE. Owner settings still open for CL-08: Auth redirect allow-list and OTP expiry 1800 s. R5.2 founder acceptance stays open. Founder go/no-go stays required for production database pushes, main merges, live data writes, Supabase Pro before customer data, email setup and the verified-savings and money gates.
OWNER_DECISION_REQUIRED: NO
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: ed5c68b60b642a8973de182d8320be8d3eb9a527
ACCEPTANCE_RUNTIME: OWNER_UAT_2026_12_12_R5_4_R5_6_PRODUCTION
ACCEPTANCE_DEPLOYED_SHA: ed5c68b60b642a8973de182d8320be8d3eb9a527

## Contract

The required top-level fields are `STATUS`, `CURRENT_PHASE`,
`CURRENT_CHECKPOINT`, `NEXT_CHECKPOINT`, `OWNER_DECISION_REQUIRED`,
`SAFE_TO_CONTINUE`, and `ACCEPTED_CODE_SHA`. Workflows and
`scripts/update-ai-ops-status.sh` parse this path directly.

`docs/AI-HANDOFF.md` remains a field-compatible legacy adapter for inbound
links and integrations. Its status block is generated from the same source
(`docs/engineering/state/release-state.yaml`) and kept synchronized
automatically; it is not independently hand-edited.
