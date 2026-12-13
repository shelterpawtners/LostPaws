# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: COMPLETE
CURRENT_PHASE: R5.4 and R5.6 (with R5.5) accepted by the founder 2026-12-12 and live on main ed5c68b; R5.2 founder acceptance still open
CURRENT_CHECKPOINT: Founder answered Accept both for R5.4 and R5.6 in chat 2026-12-12 (#558). Release evidence: docs/engineering/releases/R5.6.md.
NEXT_CHECKPOINT: No release is waiting on a merge. Owner settings still open for CL-08: Auth redirect allow-list and OTP expiry 1800 s. R5.2 founder acceptance stays open. Founder go/no-go stays required for production database pushes, main merges, live data writes, Supabase Pro before customer data, email setup and the verified-savings and money gates.
OWNER_DECISION_REQUIRED: NO
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: ed5c68b60b642a8973de182d8320be8d3eb9a527
ACCEPTANCE_RUNTIME: OWNER_UAT_2026_12_12_R5_4_R5_6_PRODUCTION
ACCEPTANCE_DEPLOYED_SHA: ed5c68b60b642a8973de182d8320be8d3eb9a527

## Contract

The required top-level fields are `STATUS`, `CURRENT_PHASE`,
`CURRENT_CHECKPOINT`, `NEXT_CHECKPOINT`, `OWNER_DECISION_REQUIRED`,
`SAFE_TO_CONTINUE`, and `ACCEPTED_CODE_SHA`. Workflows and
`scripts/update-ai-ops-status.sh` parse this path directly.

`docs/AI-HANDOFF.md` remains a field-compatible legacy adapter for inbound
links and integrations. Its status block is generated from the same source
(`docs/engineering/state/release-state.yaml`) and kept synchronized
automatically; it is not independently hand-edited.
