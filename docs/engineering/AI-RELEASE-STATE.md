# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: BLOCKED
CURRENT_PHASE: Post-restart reconciliation (Issue #325); launch stabilization acceptance (#273/#283/#310) pending
CURRENT_CHECKPOINT: Status reconciled 2026-12-02 against main 1354f785e1f76b18f58e356221d478155d0608e4; release acceptance is blocked. Owner-authorized packets are tracked in Issues and do not open the release gate. COMPLETED (merge or local evidence, not release acceptance): security fix #331 with advisory published (#325); AI governance #324 (#326); product regression fixes #335 (#327); project skills #337 and primary checkout sync (#336); owner-accepted local synthetic QA baseline (#330, local only). ACCEPTED: none for release -- #273 hosted chain, #283 hosted acceptance and owner phone review of #310 remain open. REVIEWED: Codex read-only #318 compatibility review complete under #316; #318 is open, unmerged and conflicting. HOSTED MIGRATION HISTORY: #318 records the persistence-recovery version in hosted history as 20260916091931 (repo file 20260916090000); 20260916135500 (#300) is reported applied by name with no hosted version recorded; reconcile privately before any apply and never replay historical migrations. HISTORICAL: the 2026-11-26 read-only checkpoint on #326 verified production at 126d05278eecc2329952871152b6c8b0fba7fa6c; it is not current deployment evidence.
NEXT_CHECKPOINT: Owner decided 2026-12-02 to rerun the #283 offer path on current main as part of hosted acceptance. Owner approvals needed: one read-only hosted metadata pass for #316 before any #318 integration or hosted apply; a real authorized vendor account for the #283 rerun; and an isolated QA target for authenticated #273/#283 and the #310 phone check (synthetic records only in isolated QA). Establish hosted backup and restore before real customer data grows and finish the safety prerequisites tracked on #336. Production verification, hosted application and release approvals remain separate. Set no acceptance SHA from public smoke, local QA or documentation evidence. Set STATUS=READY_FOR_ACCEPTANCE, OWNER_DECISION_REQUIRED=NO, SAFE_TO_CONTINUE=YES only when the owner authorizes resumption on a GitHub Issue. The .github/agent-ops UAT queue is historical. Recover authorized work from the exact Issue and approval.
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
