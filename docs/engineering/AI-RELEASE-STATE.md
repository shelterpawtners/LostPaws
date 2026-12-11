# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.3 navigation-only release (#551) ready for founder acceptance; R5 accepted at e7ac543; R5.2 live on main e0d5450 with its founder acceptance still open
CURRENT_CHECKPOINT: R5.3 release PR #554 to main: the community-first header, phone bar, footer and /sitemap from #552 (integration 6a0cd34), cherry-picked onto main eb28ed9 as 75c24ab. Navigation only: no migrations, Edge Functions, env or other integration work (#545-#550 stay on integration). Founder asked to push the navigation live and chose the full release check in chat 2026-12-11 11:15 UTC. Web CI, public-release-matrix and CodeQL green on 75c24ab; Hosted QA and Persona QA run on this head (LOCAL_HEAD: exact PR-head code, since this PR has no Vercel preview). Test-only sync in e2e/hosted-design-qa.spec.ts: wait for sign-out to finish before the next page load, so the expected logout-retry 403 is not logged as a console error.
NEXT_CHECKPOINT: Founder acceptance of R5.3 after Hosted QA and Persona QA pass on the #554 head; then record that SHA at COMPLETE, merge #554 and check the live header, phone bar, footer and /sitemap. R5.2 founder acceptance stays open. Founder go/no-go stays required for production database pushes, main merges, live data writes, Supabase Pro before customer data, email setup and the verified-savings and money gates.
OWNER_DECISION_REQUIRED: NO
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: e7ac54305c12639462f7b168d5df5a5f7e561bd2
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
