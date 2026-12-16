# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.12 request queues, claim review, pet archive and anonymous hardening is on main (2d0d06e). R5.7 remains the last accepted production release.
CURRENT_CHECKPOINT: R5.12 was released on 2026-12-16 with founder approval: main 2d0d06e, migrations 20261216210000, 20261217100000, 20261217110000 and 20261217120000 applied after a full backup to restricted storage. VITE_GIVING_COMMITMENTS_ENABLED stays off. Signed-out phone smoke passed.
NEXT_CHECKPOINT: Founder signed-in phone review of R5.9 to R5.12 (pet archive, listing claim review, shelter sign-up, Store requests, access requests); 12-18 real-account walkthrough.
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
