# AI Release State

This is the canonical machine-readable release-state contract for repository
automation. It is intentionally compact. Human live status, blockers, and next
actions belong in [`../AI-CONTROLLER.md`](../AI-CONTROLLER.md).

<!-- GENERATED FILE -- do not hand-edit. Source of truth is
     docs/engineering/state/release-state.yaml. Regenerate with
     `node scripts/release-state.mjs generate`. -->

STATUS: READY_FOR_ACCEPTANCE
CURRENT_PHASE: R5.6 home story rework (#558) release PR to main awaiting the founder's merge yes; R5.4 and R5.5 live on main 1dcc076, not accepted (founder change request 2026-12-11); R5.3 accepted at 2b09a0d; R5.2 live with its founder acceptance still open
CURRENT_CHECKPOINT: R5.6 release PR to main: release/r5.6 = main 1dcc076 plus #568 (head bac8539): the home page and /participate/guardians as one story, with the working Pet PawsPort as the hero, business Pawtners, standard and Shelter Certified PawsPorts side by side, the network story and where each role fits; redundant home sections moved to /how-it-works, /participate/guardians and /participate. Front end only, no migration. Packet approved with adjustments in chat 2026-12-12 (#558 comments 7660338719 and 7661151787); release prepared on the founder's 'Prepare R5.6 release'. Local: lint, typecheck, unit tests, taglines, contrast, design tokens, bundle (entry 133.3 KB gzip), home-pawsport-story, site-hygiene, r4 and r5 responsive and U1 lanes green (docs/engineering/releases/R5.6.md).
NEXT_CHECKPOINT: Founder yes to merge the R5.6 release PR into main; merge #568 into integration and the release PR into main on green (including Hosted QA); then the founder accepts R5.4 and R5.6 together in one phone pass (R5.6.md acceptance list) and the accepted SHA is recorded at COMPLETE. Owner settings still open for CL-08: Auth redirect allow-list and OTP expiry 1800 s. R5.2 founder acceptance stays open. Founder go/no-go stays required for production database pushes, main merges, live data writes, Supabase Pro before customer data, email setup and the verified-savings and money gates.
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
