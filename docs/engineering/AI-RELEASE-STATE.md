# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: COMPLETE
CURRENT_PHASE: R5.3 navigation-only release (#551) accepted by the founder and live on main 390d427; R5 accepted at e7ac543; R5.2 live with its founder acceptance still open
CURRENT_CHECKPOINT: R5.3 accepted 2026-12-11: founder answered "Yes, merge #554" in chat when asked to accept R5.3 and merge it to production (recorded on #551 and #554). Accepted code: #554 head 2b09a0d138f81b6373bbfbebbfa0062f0e2aa9c8 (the #552 navigation cherry-picked onto main as 75c24ab, plus a test-only sign-out wait), with CI Gate, Merge Gate, Hosted QA Gate, Persona QA Gate and Database QA Gate green. Merged to main as 390d4270aa3c98261cc146d6ca860d959e4a02b4; Vercel production deploy succeeded. Live check: / and /sitemap return 200 and the served bundle carries the new navigation. Navigation only: claim-flow work (#545, #546, #547, #550) stays on integration.
NEXT_CHECKPOINT: R5.2 founder acceptance on the live site (R5.2.md steps 7-8); record its SHA at COMPLETE. Next release from integration: claim flow (#545, #546, #550) and the phone hero logo (#547), which need their Supabase settings before going live. Founder go/no-go stays required for production database pushes, main merges, live data writes, Supabase Pro before customer data, email setup and the verified-savings and money gates.
OWNER_DECISION_REQUIRED: NO
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: 2b09a0d138f81b6373bbfbebbfa0062f0e2aa9c8
ACCEPTANCE_RUNTIME: OWNER_UAT_2026_12_11_R5_3_PR_HEAD
ACCEPTANCE_DEPLOYED_SHA: 390d4270aa3c98261cc146d6ca860d959e4a02b4

## Contract

The required top-level fields are `STATUS`, `CURRENT_PHASE`,
`CURRENT_CHECKPOINT`, `NEXT_CHECKPOINT`, `OWNER_DECISION_REQUIRED`,
`SAFE_TO_CONTINUE`, and `ACCEPTED_CODE_SHA`. Workflows and
`scripts/update-ai-ops-status.sh` parse this path directly.

`docs/AI-HANDOFF.md` remains a field-compatible legacy adapter for inbound
links and integrations. Its status block is generated from the same source
(`docs/engineering/state/release-state.yaml`) and kept synchronized
automatically; it is not independently hand-edited.
