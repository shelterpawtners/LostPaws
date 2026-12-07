# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: COMPLETE
CURRENT_PHASE: R4 live on main and accepted by the founder; integration carries Directory Phase A (#433) and CX-04-07/B6 for the next release
CURRENT_CHECKPOINT: R4 released 2026-12-07 on founder approval in chat (#325 comment 7468052176). Production database: 4 R4 migrations pushed (IF-05, D6, D5, D7), 97 local = 97 remote, Slice C left out. main 2ed60b7bae96343a9dd7ff3f7189b503e0ac18ed (merge of #432, release/r4 434264823abbb50b11e3a4ccf8678f9be40aba61), Vercel production deployed. Founder acceptance on the live site passed 2026-12-07 ('R4 accepted'). R3 is included in this accepted state. integration bba88dbec688cee90c99180a3fbeca99cd315d82 holds post-freeze work not in production.
NEXT_CHECKPOINT: Plan the next release from integration (Directory Phase A #433, CX-04-07 #417-#420, B6 #421). Founder go/no-go is required for any production database push, main merge, live data writes, Supabase Pro before customer data, and the verified-savings and money gates.
OWNER_DECISION_REQUIRED: YES
SAFE_TO_CONTINUE: YES
ACCEPTED_CODE_SHA: 2ed60b7bae96343a9dd7ff3f7189b503e0ac18ed
ACCEPTANCE_RUNTIME: OWNER_UAT_2026_12_07_PRODUCTION
ACCEPTANCE_DEPLOYED_SHA: 2ed60b7bae96343a9dd7ff3f7189b503e0ac18ed

## Contract

The required top-level fields are `STATUS`, `CURRENT_PHASE`,
`CURRENT_CHECKPOINT`, `NEXT_CHECKPOINT`, `OWNER_DECISION_REQUIRED`,
`SAFE_TO_CONTINUE`, and `ACCEPTED_CODE_SHA`. Workflows and
`scripts/update-ai-ops-status.sh` parse this path directly.

`docs/AI-HANDOFF.md` remains a field-compatible legacy adapter for inbound
links and integrations. Its status block is generated from the same source
(`docs/engineering/state/release-state.yaml`) and kept synchronized
automatically; it is not independently hand-edited.
