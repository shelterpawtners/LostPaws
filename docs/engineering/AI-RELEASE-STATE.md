# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: BLOCKED
CURRENT_PHASE: R1 and R2 live on main; R3 milestone (R3a merged, R3b held) and IF-05 build on integration; release acceptance for R3 pending
CURRENT_CHECKPOINT: Status refreshed 2026-12-06. main 99c6e530debc8af0f06ea5cd1ae2a111eefb921a carries R1 and R2 (R2 app tag r2 at 252a91b); the demo rebaseline ran on production. integration eff5a2789100db74af2d706e11e4252ee30baec2 holds R3a (database and app). R3b (legacy offer path removal) is PR #394, held green until the Codex CODEX-23 app PR is ready. The founder approved the R3 milestone (#325 comment 7452057816) and the IF-05 build (#325 comment 7455497681), both on integration only. integration deploys nowhere. ACCEPTED: none for release. The 2026-12-02 reconciliation (#316/#318 hosted metadata, #273/#283/#310 hosted acceptance) remains historical context in docs/AI-CONTROLLER.md.
NEXT_CHECKPOINT: Merge R3b (#394) and the Codex CODEX-23 PR into integration once required checks are green; build the IF-05 database contract on integration. Per founder direction 2026-12-06, the full release rehearsal, production dry run and hosted acceptance run just before each production release. Founder go/no-go is required for R3a and R3b in production, any main merge, live database writes, Supabase Pro before customer data, and the verified-savings and money gates. Set no acceptance SHA from local, CI or documentation evidence.
OWNER_DECISION_REQUIRED: YES
SAFE_TO_CONTINUE: NO
ACCEPTED_CODE_SHA: NONE
ACCEPTANCE_RUNTIME: OWNER_UAT_2026_09_15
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
