# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.4 PawsPort (#558) and R5.5 PawsPort home story (#558, P5) ready for founder acceptance in one phone pass; R5.3 accepted at 2b09a0d and live on main 390d427; R5.2 live with its founder acceptance still open
CURRENT_CHECKPOINT: R5.4 live on main 5f4da34 (release PR #565). R5.5 release PR to main: release/r5.5 = main 5f4da34 plus P5 (#566 head c335966): the home banner where the Pet PawsPort lands and opens, and the network-story carousel, each feature labelled Today or Planned. Front end only, no migration. Owner authorized P5 and R5.5 with a lean-testing exception in chat 2026-12-11 (#558 comment 7637700603). Local: lint, typecheck, unit tests, contrast, design tokens, bundle (entry 139.3 KB gzip) and the new home smoke spec green (docs/engineering/releases/R5.5.md).
NEXT_CHECKPOINT: Merge #566 into integration and the R5.5 release PR into main on green (including Hosted QA), then the founder accepts R5.4 and R5.5 together in one phone pass (R5.5.md acceptance list: PawsPort book, offer stamp to claim page, real-phone QR scan to /verify, then the home banner and the next-big-thing carousel); record the accepted SHA at COMPLETE. Owner settings still open for CL-08: Auth redirect allow-list and OTP expiry 1800 s. R5.2 founder acceptance stays open. Founder go/no-go stays required for production database pushes, main merges, live data writes, Supabase Pro before customer data, email setup and the verified-savings and money gates.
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
