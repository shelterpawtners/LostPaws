# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.15 (ShelterCARD motion set and its placement on site pages, #715 and #716) is approved and releasing from integration to main. R5.14 is on main. R5.7 remains the last accepted production release.
CURRENT_CHECKPOINT: R5.15 approved by the founder in chat on 2026-12-17 with only required checks. Frontend only, no database changes. R5.14 (#714, b5fae3f) released 2026-12-17 with GB-3 applied first. VITE_GIVING_COMMITMENTS_ENABLED stays off. See docs/engineering/releases/R5.15.md.
NEXT_CHECKPOINT: Signed-out smoke after the R5.15 deploy; founder signed-in phone review of R5.9 to R5.15 later.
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
