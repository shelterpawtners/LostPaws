# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.9 MVP persona journeys release package is prepared and waits for the founder. R5.8 is live on main at c1b7004.
CURRENT_CHECKPOINT: R5.9 is proposed only: not approved, merged or deployed. It includes one owner-gated migration, 20261215200000_gb1_giveback_pilot.sql, with give-back off by default.
NEXT_CHECKPOINT: Run required checks and real-backend Persona QA on the release PR. With the founder yes: apply the migration, merge, run read-only smoke and request phone acceptance. R5.2 acceptance, Resend secrets, Supabase Pro, and giving and verified-savings gates stay open.
OWNER_DECISION_REQUIRED: YES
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
