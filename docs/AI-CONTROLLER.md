# ShelterPawtners AI Controller

This is the compact human control-plane document for Codex Work, Claude Code,
Copilot/VS Code, and the ChatGPT advisor.

## Current authority

1. Current GitHub `main` is implemented repository truth.
2. `AGENTS.md` is the universal startup contract.
3. This controller is the live human status, blocker, and next-action authority.
4. The active GitHub Issue/PR supplies task scope and acceptance.
5. `docs/engineering/AI-RELEASE-STATE.md` is the machine-readable workflow
   contract. `docs/AI-HANDOFF.md` is its field-compatible inbound adapter.

Use `docs/engineering/AGENT-OPERATIONS.md` for detailed operating rules. Do
not treat dated prompts or archived material under `docs/archive/**` as live
status.

## Active work and remaining acceptance

### Snapshot 2026-12-16

Verify newer `main`, `integration` and Issue records before relying on this snapshot.

- **Production (`main` `86ca712`):** R5.10 is live (shelter adopted-out list and one-time sign-up code, W-052). R5.8 (Reward builder), R5.9 (persona journeys, give-back pilot schema behind a default-off flag) and the R5.9.1 offer-book autopatch shipped the same week. Records: [#607](https://github.com/shelterpawtners/LostPaws/issues/607).
- **Direction:** the Local ShelterCARD pivot ([#582](https://github.com/shelterpawtners/LostPaws/issues/582)), Royal Oak first. ShelterCARD leads; the PawsPort name steps back.
- **Live plan:** the [next boulders on #607](https://github.com/shelterpawtners/LostPaws/issues/607#issuecomment-7766107234) (2026-12-16 to 12-17). The founder approved ungated #607 work on `integration` only.
- **Codex:** run C under D-046 follows the [#311 run C handoff](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7766114439), one packet per run through the local run queue.
- **Founder-gated:** the signed-in R5.10 adoption journey on a real phone; claim-PIN email secrets ([#582](https://github.com/shelterpawtners/LostPaws/issues/582)); OD-004 and OD-007 give-back decisions ([#583](https://github.com/shelterpawtners/LostPaws/issues/583)); Supabase Pro before customer data; the Michigan data load (#513); every `main` release.

### Snapshot 2026-12-06 (superseded)

Verify newer `main`, `integration` and Issue records before relying on this snapshot.

- **Production (`main` `99c6e53`):** R1 and R2 are live. The R2 app is tagged `r2` (`252a91b`). The demo rebaseline ran on production.
- **R3 milestone on `integration`:** approved by the founder as one milestone ([#325](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7452057816)). `integration` deploys nowhere.
  - R3a (structured offers, claim, item order and event link, plus the app) is merged at `eff5a27`.
  - R3b, which removes the legacy offer path, is [#394](https://github.com/shelterpawtners/LostPaws/pull/394): held green until Codex's CODEX-23 app PR is ready beside it.
- **IF-05 certified eligibility:** the founder approved the build on `integration` ([#325](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7455497681)), following D-045 and `docs/data/CERTIFIED-ELIGIBILITY-IF-05.md`. Claude builds the database contract; Codex builds the screens from a later handoff.
- **Working mode:** founder direction on 2026-12-06 is to build for speed.
  - The full release rehearsal, the production dry run and hosted acceptance run just before each production release.
  - CI, Database QA and Dependency Review stay required on every PR to `integration`.
  - Claude starts Codex runs under [D-046](DECISIONS.md) through the latest `CLAUDE → CODEX HANDOFF` on #311. The off switch is the label `codex-autostart-off`.
- **Founder-gated:** the R3a and R3b production go/no-go, the signed-in R2 phone check, hosted acceptance and Google sign-in, Supabase Pro before any customer data, any production data cleanup, and the verified-savings and money gates.

### Earlier snapshot (2026-12-02)

Reconciled 2026-12-02 against `main` at `1354f785e1f76b18f58e356221d478155d0608e4`. Superseded where the 2026-12-06 snapshot differs.

The release gate is closed: `release-state.yaml` is `STATUS: BLOCKED`, `OWNER_DECISION_REQUIRED: YES`, `SAFE_TO_CONTINUE: NO`, with no accepted code or deployed SHA. The state is not authorization, and PR-triggered Hosted QA and Persona QA skip. Resume only on an explicit owner authorization recorded on a GitHub Issue, one bounded packet at a time.

**#316 / #318 (October Data API grants).** Codex completed the read-only compatibility review ([result](https://github.com/shelterpawtners/LostPaws/issues/316#issuecomment-7366130832)): one workflow conflict in `ci.yml`, current hosted grant parity unknown, and hosted metadata to reconcile before integration. #318 is open, unmerged and conflicting with `main`. **Next owner approval:** one read-only hosted metadata pass as worded in that result. Integration, merge with its automatic deployment, and any hosted apply each need separate approval.

### Completed since the 2026-11 pause

Merge, deployment and local results below are not release acceptance.

- **Security integration:** #331 merged, hosted state verified read-only and the advisory published ([checkpoint](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7336748364)). Do not re-apply the migration.
- **AI governance and instructions:** #324 merged ([checkpoint](https://github.com/shelterpawtners/LostPaws/issues/326#issuecomment-7360856339)).
- **Product regressions:** Quick Offer double submission and the Passport microchip form reset fixed in #335 ([checkpoint](https://github.com/shelterpawtners/LostPaws/issues/327#issuecomment-7361902337)). Evidence is intercepted-backend tests and CI; no real-backend, hosted or phone check.
- **Local checkout and skills:** three project skills merged in #337 and the primary checkout synchronized. Codex discovery after the sync is not verified ([checkpoint](https://github.com/shelterpawtners/LostPaws/issues/336#issuecomment-7365645255)).
- **Local QA baseline:** the owner accepted the synthetic local results as the development baseline ([decision](https://github.com/shelterpawtners/LostPaws/issues/330#issuecomment-7336048840)). Local acceptance only.

### Launch acceptance still open

Synthetic writes need a separately approved isolated target. Do not create synthetic public vendor data.

- **#273:** after the merged messaging change (#285), run the hosted chain: LostPaws landing, vendor signup or returning business management, event-linked offer publish, public event offer visibility, Swag request. Close the issue only when hosted-verified.
- **#283:** the September records report owner acceptance of one path: a new Human/RAVE offer saved, published, associated with Lost Lands and visible in both surfaces ([record](https://github.com/shelterpawtners/LostPaws/issues/283#issuecomment-5704516559)). It predates #303, #310 and #335. Afterwards a vendor signup/onboarding pass with a real authorized email was requested ([record](https://github.com/shelterpawtners/LostPaws/issues/283#issuecomment-5704850959)). The issue's full chain also covers photo upload and reload, offer edit, pause and delete, and event create, edit, publish and remove. No record shows that signup pass or full chain accepted.
- **#310:** owner real-phone review and isolated signed-in QA of the mobile-first forms.

Comprehensive adoption-benefit eligibility also remains pending where applicable. Narrow CRUD audit gaps for pets/passports and requester cancellation remain backlog.

**Owner decision (2026-12-02):** rerun the #283 offer path on current `main` as part of hosted acceptance. The September result is historical and does not satisfy it. The rerun needs a real authorized vendor account and its own authorization; this decision does not open the release gate.

### Recovery and safety prerequisites

Details stay in private records; do not copy them into the repository.

- A hosted backup and restore plan is needed before real customer data grows.
- Before any hosted apply for #318: reconcile hosted migration history, verify backup and recovery, preview the SQL and obtain release approval.
- Migration history: #318 records the persistence-recovery migration as hosted version `20260916091931` (repository file `20260916090000`); `20260916135500` (#300) is reported applied by name with no hosted version recorded. Both are pending reconciliation. A bulk push is unsuitable while histories differ. Do not retry or replay historical migrations.
- The local permission-state checks listed in [Agent Operations](engineering/AGENT-OPERATIONS.md#tooling-shortlist-for-controlled-planning) are not all complete; they are tracked on #336. Resolve them before hosted-connected agent work.

### History

- Merged before the pause: #283 P1-A to P1-D with persistence recovery (#294), RAVE publish validation (#300), #273 slices (#275, #277, #280, #285) and the mobile-first forms sprint (#310, `126d052`).
- The [November 26 public smoke](https://github.com/shelterpawtners/LostPaws/issues/326#issuecomment-7199060873) verified production at `126d052`; the configured QA URL pointed to production. This does not describe current deployments.
- The September UAT sprint queue (`.github/agent-ops/uat-*.yaml`, `docs/operations/UAT-OVERNIGHT-OPERATIONS.md`) is historical. No workflow or script reads it, so its HISTORICAL header plus the closed state gate are the only lock; moving it under `docs/archive/` is a separate follow-up.

## Current status

- The **AI-first documentation and operations migration is complete**
  (2026-09-14, PRs #172-#175 approximately — see the merge commits on
  `main` for exact SHAs). `docs/` root now holds only `README.md`,
  `AI-CONTROLLER.md`, `AI-HANDOFF.md`, and `DECISIONS.md`; every other
  document moved into a domain subtree (`engineering/`, `product/`,
  `security/`, `data/`, `design/`, alongside the existing `legal/` and
  `support/`) or `docs/archive/2026-mvp/**`. `docs/engineering/state/release-state.yaml`
  is now the single writable release-state authority;
  `docs/engineering/AI-RELEASE-STATE.md` and this file's own sibling
  `docs/AI-HANDOFF.md` are generated from it and drift-checked in CI
  (`scripts/check-doc-authority-drift.sh`, `scripts/release-state.mjs check`).
  A confirmed classifier bug (authority-chain file edits silently skipping
  web CI) is fixed and regression-tested. See
  `docs/archive/2026-mvp/retired-plans/DOCUMENTATION-MIGRATION-MATRIX.md`
  and `docs/archive/2026-mvp/retired-plans/REPOSITORY-INFORMATION-ARCHITECTURE-PLAN.md`
  for the full historical audit trail and planning record behind this
  migration; both are archived now that the migration they scoped is done.
- Issue #136 and Issue #107 (repository normalization, branch-protection
  hardening) are **complete**, historically superseded by the migration
  above for anything documentation-shaped. 18 stale branches were deleted
  in #107; 11 branches with closed-but-unmerged PRs remain, per
  `docs/archive/2026-mvp/checkpoints/BRANCH-CLEANUP-2026-09-11.md`'s own
  "kept for your review" judgment call — not touched, and should not be
  deleted without a content review first.
- Current product work already merged on `main` includes Store MVP, navigation
  and UX polish, event attendance/event-scoped offers, rich vendor media and
  external-commerce links, and database-backed Swag requestability with
  signed-in requester autofill (#280). Do not reopen accepted behavior without
  regression evidence.
- Owner-approved legal policy decisions are merged. Draft/reconciliation work
  may continue; final legal publication remains owner/legal-gated.
- Meta/Facebook remains intentionally deferred. Keep Facebook disabled and do
  not spend work cycles on Meta.
- Google OAuth is accepted; do not repeat OAuth acceptance unless auth changes.
- Documentation-only commits do not justify Vercel inspection. For a
  product-affecting pending deployment, inspect Vercel at most once; do not poll
  or force deployment.

## Completed launch UI work

- **#296 — Offer Manager UI stabilization is complete.** PR #297 fixed layout/state clarity and PR #298 delivered the concise Human/RAVE workflow, optional event wording, and immediate-cover-photo guidance. Its vendor-specific hosted acceptance remains correctly tracked under #283.

## Remaining closeout actions

Repo-side documentation/operations normalization is complete. What remains is
intentionally non-blocking or owner-gated, not implementation work:

1. #10's native GitHub-event → Work webhook gap, #12's dashboard re-scope,
   and #48/#54's backlog items remain open by design — see their own triage
   comments.
2. #119 (Meta/final legal publication) remains owner/legal-gated.
3. **OD-005** in `docs/DECISIONS.md`: the ShelterPawtners legal-entity/LLC
   formation question is still genuinely unresolved in the real world —
   confirm with the owner before any product surface asserts it as complete.
4. `docs/engineering/TECHNICAL-DEBT.md` records the known frontend-bundle
   and dead-legal-scaffolding debt found during the migration; neither
   blocks anything, both are tracked there rather than in a dated status
   narrative.
5. **Historical (September 2026), not a current instruction.** The recommended
   freeze SHA was the merge commit of the last AI-first migration PR, with
   `npm run check` (lint/typecheck/release-state check/50 unit tests) and
   `npm run build` passing on every migration branch prior to merge.

## Boundaries

Do not change production DNS, secrets, RLS, production data, payments, paid
services, Meta/Facebook enablement, or final legal publication without explicit
owner authority. If provider authentication is unavailable, do not spin: record
the exact pending action and continue independent safe work.
