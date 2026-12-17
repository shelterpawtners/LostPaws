# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.14 (GB-3 default shelter, Wave 2 design tokens, D-053 ShelterCARD terms) is approved and releasing from integration to main. R5.7 remains the last accepted production release.
CURRENT_CHECKPOINT: R5.14 approved by the founder on 2026-12-17 with no backup and only required checks. Migration 20261217140000 (GB-3, additive) applied to the production database first. R5.13 (#690) and R5.12 are on main. VITE_GIVING_COMMITMENTS_ENABLED stays off. See docs/engineering/releases/R5.14.md.
NEXT_CHECKPOINT: Signed-out smoke after the R5.14 deploy; founder signed-in phone review of R5.9 to R5.14 later; ShelterCARD S1 card for founder review.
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
