# D3/E1 execution runbook — Claude lead and specialist team

**Purpose:** One manually started, coordinated architecture and product-readiness review. This is the entry point for the lead Claude Code session, not a new assignment, standing agent policy or implementation approval.

## 1. Read the authoritative packet

- [Issue #253](https://github.com/shelterpawtners/LostPaws/issues/253): exact [D3](https://github.com/shelterpawtners/LostPaws/issues/253#issuecomment-7369914553), [E1](https://github.com/shelterpawtners/LostPaws/issues/253#issuecomment-7380216757), [consolidated handoff](https://github.com/shelterpawtners/LostPaws/issues/253#issuecomment-7380471717) and [specialist clarification](https://github.com/shelterpawtners/LostPaws/issues/253#issuecomment-7381075140).
- [Full assignment and specialist protocol](https://github.com/shelterpawtners/LostPaws/blob/439a529e4900f7edce2a737ee00114f80902e500/docs/data/MASTER-DATA-ARCHITECTURE-D3-E1-ASSIGNMENT.md), pinned commit 439a529e4900f7edce2a737ee00114f80902e500, blob 92812f0c88b03db84f908b725c4ccbcb0d0fd1f6. Read in full; Sections 0/0A govern orchestration, Sections 1–21 define requirements and acceptance. This runbook indexes those instructions and adds explicit ownership counts and handoff format, not a competing architecture.
- [Complete Codex C3 proposal](https://github.com/shelterpawtners/LostPaws/blob/bece95709612364c97f27877bea359c179924aec/docs/data/MASTER-DATA-ARCHITECTURE-C3.md), blob 11f0945286f791daab548269ca17d25f44ad5521. Verify full retrieval, not just the summary.
- Read current main, AGENTS.md, CLAUDE.md, AI Controller, current owner decisions on #311/#325 and all relevant sources listed in the full assignment. Check #316 E2, #318, #343/#344 and #273/#283/#310 without repeating completed work. Record actual main and source revisions. Latest owner decisions supersede conflicting proposals; unmerged documents and prototypes are not deployed behavior.

## 2. Lead-only go/no-go (before delegation)

Founder wants a functioning redesigned site, not more planning for its own sake. Compare full architecture first, minimum launch contracts plus schema-independent redesign, and bounded UI-first. Distinguish old deployed pages, approved prototype, actual implementation and acceptance. Check open writers, prerequisites, preview safety, security, recovery and current scope.

Post a concise **AGREE / DISAGREE / BLOCKED** verdict on #253 with evidence, recommended critical path and exact next decision. If DISAGREE/BLOCKED, stop and recommend the smallest prerequisite assignment. If AGREE, continue existing design-only D3/E1. Do not implement or publish. Record actual available subagent support, concurrency and selected roles. Use highest available reasoning for the lead and difficult decisions; use lower effort for routine evidence work if selectable. No claim of model/effort settings unless observed.

## 3. Team ownership

Claude lead owns source manifest, strategy, shared interfaces, conflict resolution, final package and GitHub comments. The founder approves decisions; ChatGPT independently verifies; Codex implements separately approved vertical slices.

| ID | Role / expertise | Exclusive scope and local output |
| --- | --- | --- |
| A1 | Senior product experience architect | Route/prototype delta, mobile signup and catalog/offer journeys, design system, truthful schema-independent changes, photo UX and My Pets missing states. A1-PRODUCT-EXPERIENCE.md |
| A2 | Senior QA/accessibility/release specialist | Test inventory, retain/change/retire decisions, candidate-specific responsive, keyboard, persistence, negative, authenticated and release acceptance plans. A2-QA-READINESS.md |
| B1 | Principal commerce and relational architect | Business sides, catalog, versioned offers/rewards, claims/redemption and commercial ledger. B01–B07, I01–I04, O01–O10, C01–C14 (35 IDs). B1-COMMERCE.md / B1-CONTRACTS.csv |
| B2 | Principal pet lifecycle and clinical architect | Pet/Guardian/shelter/vet/Passport, verification, custody, provenance and care. P01–P08, G01–G06, V01–V08, S01–S09, D01–D08 (39 IDs). B2-PET-LIFECYCLE.md / B2-CONTRACTS.csv |
| B3 | Senior interoperability specialist | Licensed source evidence, external field mapping, standards and integration uncertainty. No ownership of B1/B2 rows. B3-INTEGRATION-CROSSWALK.csv / B3-EVIDENCE.md |
| X1 | Principal security and consistency reviewer | Challenge high-risk designs, RLS/tenant/privacy/financial invariants and coverage arithmetic after drafts; findings only. X1-ASSURANCE-FINDINGS.md |

The above ranges were checked against the pinned C3 dictionary: 74 distinct original IDs, 35 + 39, with no missing or overlapping ownership. Lead rechecks priority flags (62), evidence and all successor IDs. Every original contract must be reconciled. Specialist findings can challenge another scope, but cannot overwrite its deliverables. X1 is internal assurance, not a substitute for ChatGPT verification.

## 4. Coordination and execution order

1. Lead pins sources and creates a local REVIEW-MANIFEST.md (or JSON), distinct output paths and shared interface register.
2. Start A1 and B1; involve B2 early for identity, verified adoption, consent and photo access. Add A2 as journey requirements stabilize. Default maximum 3 simultaneous specialist tasks; fewer if useful. No recursive delegation or unattended execution. Do not restart completed scope. If actual delegation is unsupported, execute these scopes sequentially.
3. Synchronize organization/side identity, product/service identifiers, offer version/applicability, benefit tiers, certification, eligibility, photo/public projection and audience access, publication and redemption states, API/route binding, contribution evidence and legacy compatibility. Each shared interface has one owner, consumers, proposed invariant, evidence, dependency and decision status. Lead reconciles contradictions; nothing is owner-approved by agent fiat.
4. Post launch-critical readiness checkpoint before broad clinical/integration review: smallest truthful redesign slices, minimum data contracts, dependency order, planned regression and new acceptance tests, actual blockers and exact next owner decision. Continue remaining B2/B3 work within scope; don't wait for speculative integrations to propose first usable slices.
5. X1 challenges B1/B2 and cross-track outputs. Lead resolves or flags findings, verifies all 74 IDs/62 priority IDs, coverage arithmetic, field dictionary/ERDs, UI and revenue mapping, integration evidence, conceptual scenarios and test/implementation readiness.
6. Produce one consolidated review package per full assignment, not six independent proposals. Return baton to founder/ChatGPT and stop.

## 5. Durable GitHub evidence

**Single writer:** lead posts attributed, public-safe specialist progress to #253. Specialists supply structured local checkpoints at start, first material finding, completion or blocker. Lead records role allocation, launch-critical synthesis, material blocker or interruption, and final completion. Batch updates to avoid noise; don't wait until the very end. Link relevant issues/PRs rather than duplicate their contents. No issue creation, label changes or direct specialist writes to shared repository files. If posting is unavailable, prepare exact checkpoint text and state it is not posted.

Checkpoint template:

- Role ID, status (NOT STARTED/RUNNING/PARTIAL/BLOCKED/COMPLETE), actual execution mode
- Reviewed commit, source links, owned contract IDs/routes
- Completed findings and evidence, unresolved decisions, dependencies and blockers
- Artifact paths/checksums, validation done versus pending, exact next action

Local manifest tracks ownership, actual delegation, progress, conflicts, budget/context, evidence, and recovery. Preserve before interruption. Do not claim local outputs are accessible on GitHub; list files founder must attach if not otherwise accessible.

## 6. Non-negotiable outcome and boundaries

The launch-critical plan must enable the approved new UI, not accept old visuals as proof. Retain valid regression evidence; plan actual candidate-based local/isolated database, browser, accessibility, real-device and authorized hosted acceptance separately. The 50 conceptual scenarios are not runtime tests. Reconcile original C3 coverage and proposed denominator with meaningful business scope, not arbitrary table counts. Account for latest mandatory certified rewards on both marketplace sides, separate items/offers, verified giving versus pledges, approved single public profile photo/private gallery sharing and legacy privacy transition. Flag unresolved partner audience/reuse and other owner gates.

Design/research/planning only; no competing application or database changes, tool installs, paid APIs or additional spending, permissions/workflows, hosted access/writes, branches/PRs, merge, deployment, financial activation, autonomous continuation or release gate changes. Preserve original C3 and canonical documents. Release BLOCKED / YES / NO; both acceptance SHAs NONE. Follow exact owner authorization and repository policy if any conflict; stop affected work. Completion requires actual evidence, not simulated specialist results. ChatGPT independent review and founder approval precede implementation.

