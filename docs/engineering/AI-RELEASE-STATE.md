# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.1 release candidate: release/r5.1 (integration 6548071) prepared for founder approval; R5 live on main 7cba066
CURRENT_CHECKPOINT: R5.1 prepared 2026-12-10 (#442): app candidate release/r5.1 = integration 6548071 (CI and Database QA green), carrying the impeccable page redesigns (#486, #496, #509), R5.1 logout and self-hosted fonts (#500), the RAVE eligible-sales copy fix (#497) and Codex design and test packets. One migration, 20261210160000_cl07_adoption_activation (additive; app does not call it yet). Rehearsal on a main replay plus this migration: pgTAP 75 files / 1920 tests PASS. Read-only production checks: 108 migrations = main, the four rewritten check constraints exist by name, no rows violate the widened checks, no new objects pre-exist. R5 remains live on main 7cba066.
NEXT_CHECKPOINT: With the founder yes: manual production backup, db push of the one R5.1 migration (109 local = 109 remote), merge release/r5.1 into main (Vercel production deploy), hosted acceptance, then founder acceptance on the live site; record ACCEPTED_CODE_SHA at COMPLETE.
OWNER_DECISION_REQUIRED: YES
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: NONE
ACCEPTANCE_RUNTIME: OWNER_UAT_PENDING_R5_1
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
