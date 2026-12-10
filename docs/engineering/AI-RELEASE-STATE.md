# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5 release candidate: database live in production, app on release/r5 (integration e74f2ad) for the main merge
CURRENT_CHECKPOINT: R5 released to the production database 2026-12-10 on founder approval in chat (#442 comment 7577121112): manual backup (data, roles, schema) taken first; 11 R5 migrations pushed, 108 local = 108 remote. Rehearsals passed on a main replay (pgTAP 73 files / 1774 tests) and on the production schema. App candidate release/r5 = integration e74f2ad (CI and Database QA green). claim-verification Edge Function not yet deployed; adoption-verification-outreach stays undeployed by design.
NEXT_CHECKPOINT: Merge release/r5 into main (Vercel production deploy), run hosted acceptance, deploy claim-verification with the founder, then founder acceptance on the live site; record ACCEPTED_CODE_SHA at COMPLETE.
OWNER_DECISION_REQUIRED: YES
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: NONE
ACCEPTANCE_RUNTIME: OWNER_UAT_PENDING_R5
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
