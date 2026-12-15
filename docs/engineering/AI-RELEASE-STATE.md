# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.8 Reward builder and Pawtner onboarding release is frozen at a575e96. R5.7 remains the last accepted production release; R5.2 founder acceptance is open.
CURRENT_CHECKPOINT: The founder approved the bounded release repair and go-live after required checks pass on 2026-12-15. The candidate includes the production baseline and the frozen R5.8 application. No production database or configuration changes are in this package.
NEXT_CHECKPOINT: Verify required checks on the repaired candidate, then merge and verify the production deploy. Run focused changed-route smoke and request founder phone acceptance. Supabase Auth settings for CL-08, R5.2 acceptance, customer-data prerequisites, and giving and verified-savings gates stay open.
OWNER_DECISION_REQUIRED: NO
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: 2ca5a43cfd674271c1efc741eb9b4773787de5bf
ACCEPTANCE_RUNTIME: LOCAL_HEAD
ACCEPTANCE_DEPLOYED_SHA: NONE

## Contract

The required top-level fields are `STATUS`, `CURRENT_PHASE`,
`CURRENT_CHECKPOINT`, `NEXT_CHECKPOINT`, `OWNER_DECISION_REQUIRED`,
`SAFE_TO_CONTINUE`, and `ACCEPTED_CODE_SHA`. Workflows and
`scripts/update-ai-ops-status.sh` parse this path directly.

`docs/AI-HANDOFF.md` remains a field-compatible legacy adapter for inbound
links and integrations. Its status block is generated from the same source
(`docs/engineering/state/release-state.yaml`) and kept synchronized
automatically; it is not independently hand-edited.
