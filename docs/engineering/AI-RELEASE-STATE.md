# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.19 (business approval and offer screening, pilot money records, public ShelterCARD page, claim codes by email) is on main. R5.7 remains the last accepted production release.
CURRENT_CHECKPOINT: R5.19 released 2026-12-30 (#778, 6c57977) by the owner's chat approval, with four migrations applied and required checks and Persona QA green. The two hosted email templates are still to be pasted. VITE_GIVING_COMMITMENTS_ENABLED stays off and the server pledge switch is off. See docs/engineering/releases/R5.19.md.
NEXT_CHECKPOINT: Owner pastes the two email templates and reviews waiting businesses at /administration; shop addresses and the adoption confirmation queue wait on integration for the next release (#607).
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
