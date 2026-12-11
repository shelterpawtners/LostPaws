# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: COMPLETE
CURRENT_PHASE: R5 (through R5.1) accepted by the founder on the live site; R5.2 live on main e0d5450 with its founder acceptance still open
CURRENT_CHECKPOINT: R5 accepted 2026-12-11 04:32 UTC: founder said "R5 accepted" in chat after the phone checklist from docs/engineering/releases/R5-release-pack.md (#442). Accepted code: R5.1 plus the logout autopatch (#524, #525), main e7ac54305c12639462f7b168d5df5a5f7e561bd2. The check ran on production, which by then served R5.2, main e0d5450 (#544, deployed 04:11 UTC). Hosted QA on e7ac543 (run 48693277247): only the stale Create a new offer heading failed (test fixed in #535, shipped in R5.2). Known gaps at acceptance: claim-verification, adoption-verification-outreach and support-delivery Edge Functions not deployed (claim PIN email waits on email setup); Royal Oak Locals program not provisioned.
NEXT_CHECKPOINT: R5.2 founder acceptance on the live site (R5.2.md steps 7-8: app smoke, Pages, Hosted QA and Persona QA on e0d5450, founder UAT); record its SHA at COMPLETE. Phone hero logo change (#547) is on integration for the next release. Founder go/no-go stays required for production database pushes, main merges, live data writes, Supabase Pro before customer data, email setup and the verified-savings and money gates.
OWNER_DECISION_REQUIRED: YES
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: e7ac54305c12639462f7b168d5df5a5f7e561bd2
ACCEPTANCE_RUNTIME: OWNER_UAT_2026_12_11_PRODUCTION
ACCEPTANCE_DEPLOYED_SHA: e0d5450c5c1d40daa61900a547ab023b2700864d

## Contract

The required top-level fields are `STATUS`, `CURRENT_PHASE`,
`CURRENT_CHECKPOINT`, `NEXT_CHECKPOINT`, `OWNER_DECISION_REQUIRED`,
`SAFE_TO_CONTINUE`, and `ACCEPTED_CODE_SHA`. Workflows and
`scripts/update-ai-ops-status.sh` parse this path directly.

`docs/AI-HANDOFF.md` remains a field-compatible legacy adapter for inbound
links and integrations. Its status block is generated from the same source
(`docs/engineering/state/release-state.yaml`) and kept synchronized
automatically; it is not independently hand-edited.
