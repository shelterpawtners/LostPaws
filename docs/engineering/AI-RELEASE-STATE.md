# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.11 adoption follow-through and hidden give-back tiles release is proposed from integration. R5.10 is live on main at 86ca712; R5.7 remains the last accepted production release.
CURRENT_CHECKPOINT: The founder approved preparing R5.11 on 2026-12-16. Release PR from integration with one migration (20261216200000); VITE_GIVING_COMMITMENTS_ENABLED stays off. Nothing merged to main or applied.
NEXT_CHECKPOINT: Founder manual Supabase backup and release decision for R5.11; founder phone review of R5.9 to R5.11.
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
