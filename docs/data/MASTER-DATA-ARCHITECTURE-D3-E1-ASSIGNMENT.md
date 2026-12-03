# ShelterPawtners — Enterprise master data architecture assurance and implementation readiness

**Status:** Owner-directed review brief supplementing existing D3/E1, not implementation authorization or canonical architecture.  
**Primary issue:** [#253](https://github.com/shelterpawtners/LostPaws/issues/253).  
**Roles:** Claude lead architect; ChatGPT independent verifier and Control Tower; founder final approval; Codex implements separately approved slices.

## 0. Mandatory sequencing checkpoint before the full review

First inspect fresh main, active issue/PR evidence, existing D3/E1 progress, the approved prototype and current implementation route inventory. The founder sees old pages online and wants to move from design to functioning redesigned application, not prolong planning or repeat obsolete visual acceptance. Distinguish actual implementation, deployment, prototype and owner acceptance; do not infer that the prototype is live. Compare these options: (A) full architecture first, (B) launch-critical contracts first with schema-independent UI slices prepared in parallel, (C) UI-first with explicit temporary compatibility boundaries. Recommend the least-cost, lowest-rework path and explain dependencies. Identify which old tests remain valuable regression tests, which new tests are required, and what must precede a safe publication. Include the compatibility candidate E2/#316, E3 documentation reconciliation, draft #343 if still relevant, outstanding real authenticated acceptance and recovery readiness. Do not repeat completed checks.

Return a concise sequencing verdict: AGREE (continue existing D3/E1 within scope), or DISAGREE / BLOCKED (record proposed first assignment, rationale, evidence, exact authorization needed, and stop for owner review). If agreeing, prioritize launch-critical data contracts and design a reviewable implementation/test plan before expanding the remaining architecture. This does not authorize implementing or publishing redesigns, opening PRs, hosted writes or modifying release gates. If a prerequisite requires such action, propose it, do not execute it. A short sequencing checkpoint may be posted to #253; one consolidated completion checkpoint follows only when complete.

## 1. Role and mission

Act as enterprise solution architect, PostgreSQL/Supabase and relational data architect, veterinary/animal welfare information systems architect, master data and integration specialist, security/privacy/governance architect, commercial marketplace architect and assurance reviewer. Independently verify, challenge and reconcile Codex C3, not simply endorse or replace it. Optimize evidence, integrity, requirements coverage, realistic trade-offs and implementation readiness, not document length or table count. Use highest available reasoning within current permissions and subscription; no extra spending.

## 2. Business objectives

Encourage shelter adoption and reward verified adopters throughout pet care; reduce ownership costs; improve lifelong pet care continuity; connect Guardians, shelters/rescues, vets, pet and People businesses, sponsors and other participants. One canonical pet identity supports Shelter Report Card and Digital Pet Passport. ShelterCARD/Certified Shelter Pet benefits, For Pets/For People marketplaces, sustainable commercial revenue and measurable welfare impact; integrations reduce duplicate entry; responsible AI reduces administration. Near-term priority: simplified mobile signup, business onboarding, products/services, offer applicability, preview, publishing, discovery, redemption and management. Target 80–90% of agreed foreseeable core data contracts, not mandatory collection or implementation of all future features. Separate logical design, schema, integrity, application, integration, activation and runtime verification. Startup cost discipline and enterprise-quality extensibility.

## 3. Authority and context

Read fresh main, AGENTS.md, CLAUDE.md, AI Controller, decision register and exact Issue authorizations. D3 and E1 are one existing assignment; recover evidence, avoid repeat analysis, verify isolated workspace and no competing writers. Do not change permissions or assume remembered authorization. Sources:
- [D3](https://github.com/shelterpawtners/LostPaws/issues/253#issuecomment-7369914553)
- [E1](https://github.com/shelterpawtners/LostPaws/issues/253#issuecomment-7380216757)
- [Consolidated handoff](https://github.com/shelterpawtners/LostPaws/issues/253#issuecomment-7380471717)

## 4. Mandatory source package

- COMPLETE [Codex C3](https://github.com/shelterpawtners/LostPaws/blob/bece95709612364c97f27877bea359c179924aec/docs/data/MASTER-DATA-ARCHITECTURE-C3.md), pinned commit bece95709612364c97f27877bea359c179924aec, expected blob 11f0945286f791daab548269ca17d25f44ad5521. Retrieve full file from review branch/Git object; verify completeness and blob, not just issue summary. [C3 checkpoint](https://github.com/shelterpawtners/LostPaws/issues/253#issuecomment-7369506863).
- [Canonical architecture](https://github.com/shelterpawtners/LostPaws/blob/main/docs/data/MASTER-DATA-ARCHITECTURE.md), effective migrations/functions/policies, app bindings and tests; pin reviewed main.
- [C2 approval](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7371360837), [founder decisions](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7371715791), [updated prototype](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7380320482), version 1796305478-2c94, private [artifact](https://claude.ai/artifact/Qh8mj6KztPVVpV5uLsa5cV). Check newer owner decisions. If artifact inaccessible, use recorded specifications and disclose limitation.
- [C4](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7369026548), docs/business/REVENUE-STREAMS.md, docs/data/FINANCIAL-LEDGER-AND-GIVING.md.
- E3 review revision 9d5fea06496ae7ffa8c16dd6f74a26dedbebada8: [product requirements](https://github.com/shelterpawtners/LostPaws/blob/9d5fea06496ae7ffa8c16dd6f74a26dedbebada8/docs/product/PRODUCT-REQUIREMENTS.md), [decisions](https://github.com/shelterpawtners/LostPaws/blob/9d5fea06496ae7ffa8c16dd6f74a26dedbebada8/docs/DECISIONS.md), [brand](https://github.com/shelterpawtners/LostPaws/blob/9d5fea06496ae7ffa8c16dd6f74a26dedbebada8/docs/design/BRAND-DESIGN-SYSTEM.md), [completion](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7380270865), [Claude review](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7380429791). Unmerged evidence, not implementation authority; ID collisions with #343, prototype version, pink accents and taxonomy wording need reconciliation; no competing edit.
- [#48 integration](https://github.com/shelterpawtners/LostPaws/issues/48), [#252 data integrity](https://github.com/shelterpawtners/LostPaws/issues/252), docs/data/SHELTER-DATA-STANDARDS.md.
- Current main docs/product/PRODUCT-VISION.md, PRODUCT-REQUIREMENTS.md, ROADMAP.md, roadmap/PHASE-3.md, roadmap/PHASE-4.md, docs/DECISIONS.md.
- [E2 compatibility](https://github.com/shelterpawtners/LostPaws/issues/316#issuecomment-7380217385), [local evidence](https://github.com/shelterpawtners/LostPaws/issues/316#issuecomment-7369351667), #273/#283/#310 acceptance, #194 design system.

If a mandatory source is unavailable, mark it and continue unaffected work without claiming completion of dependent findings.

## 5. Source authority

Explicit founder decisions establish intended behavior; actual repository evidence establishes existing implementation; prototypes and unmerged docs are not implemented or authorized releases. Label VERIFIED-REPO, VERIFIED-EXTERNAL, OWNER-APPROVED, PROPOSED, INFERRED, UNKNOWN, DEFERRED. Document conflicts, authority and consequences; never silently resolve consequential product questions.

## 6. Execution passes

1. Inventory effective schema, fields/types, PK/FK, constraints, cardinality, indexes, reference data, functions, grants/RLS, storage, bindings, tests and integrity gaps, accounting for superseding migrations. No hosted access.
2. Independently reconcile all 74 original C3 contracts including 62 prioritized; verify evidence and classifications, map original ID to accept/revise/reject/consolidate/defer, rationale, existing/proposed model, relationships, constraints, authorization, dependencies, UI/business requirements and successor IDs. No omissions.
3. Identify missing domains and decide reuse/column/reference/relationship/entity/derived/external/defer. Avoid unrestricted EAV/JSON for relational, clinical or financial facts; constrained provider extensions may be justified.
4. Targeted industry integration research, actual documented source shapes and standards; reuse #48, no unrelated competitor audit.
5. Compare consequential alternatives for integrity, security, scalability, performance, integration, migration, compatibility, cost, lock-in and maintenance; simplest defensible choice.
6. Adversarial conceptual scenarios, resolve design gaps.
7. Dependency-aware vertical slices and deterministic local artifact consistency checks; no execution of migrations or application modification.

## 7. Domain completeness checklist

Evaluate, not automatically build tables for, the following:
- Identity/Guardians: auth versus domain identity, profiles, household, co-guardian, foster/delegated caregivers, emergency contacts, representatives, temporal guardianship and transitions, revocable access, consent/preferences, verification, privacy/retention; multi-role/multi-org.
- Pet: canonical ID, names/history, species, breed/mix, sex, reproductive state, estimated DOB precision, characteristics/marks, measurements/history, chips/external IDs, photos/docs, life stage, adoption origin/certification, lost/found/deceased, lifecycle and controlled reconciliation.
- Veterinary: org/facility/practitioner, provider grants, encounters, diagnoses/conditions, symptoms/observations, procedures/treatments, vaccinations, medications/prescriptions (dose/route/frequency/units), allergies/adverse reactions, lab orders/results, imaging references, preventive/dental/chronic care, care plans/recommendations/follow-up, clinical source/verification/corrections/terminology. Longitudinal care model, not full hospital PIMS; AI extraction not verified clinical evidence.
- Daily care: nutrition, feeding/diet restrictions, weight/activity, grooming/training/behavior/socialization/exercise, routines, special/accessibility needs, preferences, observations and reminders. Distinguish state/history/plan.
- Shelter: org/facility, intake/source/stray/surrender, foster/custody/transfer, assessments/behavior/medical summaries, readiness, adoption/outcomes/verification/returns/re-adoption, origin evidence, Report Card → Passport, scoped post-adoption access and impact reporting.
- Business: legal/trading names, organization type/location/franchise/parent, membership/roles, credentials, public contact/listing, service areas, taxonomy primary/secondary, moderation, participation sides/campaigns. One business can serve both sides with separate side-scoped items and offers.
- Catalog: product/service ID, hierarchy, variants, SKU/GTIN, service duration, price/currency/unit/package, location/availability, lifecycle, external IDs, media/description, species/care categories, search/versioning. First usable catalog versus external ERP/inventory/shipping.
- Offers: all/category/one/many items; percent/fixed/special-price/free/buy-one; standard/certified/certified-only/doubled reward; dates/location/side/campaign/audience/terms/exclusions/limits; draft/published/paused/archived/expired, preview/validation, claims/redemption, immutable terms. All new/future offers on both sides require certified reward; demo exemption. Free-item/buy-one certified-only OR standard for everyone and doubled certified benefit. Numeric benefit greater where both tiers; no fictitious base. Resolve category future membership, retirement fail-closed, rounding/limits, comparison of nonmonetary benefits, multiple certified pets, transfer/revocation, first-time eligibility. People adopter meaning remains to confirm. Preserve historical claims and routes.
- ShelterCARD: trusted verification/source/requests/history/revocation/correction, active authorized relationship, minimal merchant disclosure and fraud prevention; no self-certification.
- Commercial: R1 Store margin, R2 commission, R3 subscriptions/placements, R4 sponsorship, R5 affiliates, R6 commercial tip; D1 vendor pledges, D2 gifts/round-ups, D3 grants, D4 Store proceeds. Map economics/lines, version, merchant, savings evidence, fees/refunds/corrections, attribution, campaigns/entitlements, pledge/accrual/verification/recipient/settlement, reporting/restricted funds. Separate revenue/savings/pledge/verified/settled/charitable/tip. Lead with verified amounts, label subordinate unverified pledges. Free Guardian and founding commitments; no charitable custody, activation or financial gate waiver; prefer external commerce system of record where sensible.
- Community: Pets/People, RAVE Shelter, LostPaws, campaigns/referrals/sponsors/events/attribution/engagement/impact. Separate audience, business and item taxonomy, channel/campaign and eligibility. Events low priority.
- Integration/AI: source/tenant/object/record/version identities, imports/staging, validation/reconciliation, occurrence/source/import timestamps, cursor, idempotency, conflict/duplicate authority, provenance/mapping versions, retry/error, consent/retention/deletion/disconnection, audit, AI extraction/confidence/review/correction. No unnecessary PII or unrestricted clinical targeting.

## 8. External standards and integration assurance

Use authoritative documentation where materially useful: Shelterluv, PetPoint, Petstablished, Animals First, Animal Shelter Manager, RescueGroups.org, Petfinder, Adopt a Pet, ezyVet and relevant PIMS, Gingr, PetExec, Time To Pet, commerce sources. Evaluate Shelter Animals Count, VeNom, veterinary applicability/licensing of SNOMED CT, HL7 FHIR patterns (not assumed veterinary standard), clinical/lab/med vocabularies, UCUM, microchip standards, GS1, geo/time/currency. Distinguish documented public API, partner access, export/import, hypothetical and unknown; no invented proprietary fields or access. Capture URL/title/version/date/review date/license. Crosswalk source system/entity/field/type/cardinality → canonical target, transformation/vocabulary/direction/matching/conflict/validation/sensitivity/access/evidence. Mark unknown with required evidence.

## 9. Architecture principles

One pet identity/shared platform, auth separate from domain identity, normalized relational design, temporal roles/relationships, tenant isolation, integrity/reference codes/stable keys, provenance, immutable offer terms, append-only corrections, minimization/consent/revocation, scoped projections, lifecycle and archival, interoperability/deterministic rules, backward-compatible additive migrations, atomicity/concurrency/idempotency/indexes. Explain logical versus physical entities and internal versus external system ownership. No premature microservices, duplicated databases or speculative infrastructure.

## 10. Field dictionary

For important fields: stable contract ID, domain/logical entity, current/proposed physical table/column, business definition, PostgreSQL type, required/optional/conditional/default, validation/vocabulary, PK/FK/cardinality/uniqueness/checks, source of truth/provenance/verification, sensitivity/access/retention, integration/UI/API binding, derived/stored, index/backfill/priority/status/evidence. Classify first participation, profile completeness, import, enrichment, derived or unjustified collection. Provide structured CSV or JSON dictionary and reconciliation matrix if practical, consistent with narrative.

## 11. Relationships and lifecycle

Modular Mermaid ERDs for overall, identity/pet/guardian, shelter/adoption/transfer, veterinary/clinical, organization/catalog/offer, certified reward/claim/redemption, commercial/ledger/contribution, integration/provenance. Cardinalities and shared keys. Define creation, ownership, validation, publication, update/version, transfer, suspension, archival, correction, deletion/anonymization, audit, allowed transitions and prohibited states.

## 12. Security, privacy and governance

Role × resource × operation matrix for anonymous, active/former Guardians/co-guardians, shelter/foster/vet, businesses/members, admins, integration services. Relationship expiry/revocation and post-adoption access, tenant isolation/cross-tenant FKs, public/private projections, scoped sharing and storage, RLS/table/sequence grants/RPC, audit/financial integrity, sensitive identifiers/imports/AI processing. Derived consented need signals rather than clinical disclosure. Preserve private Guardian photo defaults; public visibility not blanket reuse rights. Legal review for jurisdictional claims. Design negative security and abuse tests; no live exploit testing.

## 13. Conceptual stress tests (not executed runtime tests)

For each scenario map entities, invariants, state transitions, authorization, failure modes, support/gaps and future acceptance test. Cover these 50:
1 shelter import existing ID; 2 same pet multiple sources; 3 shelter transfer; 4 temporary foster; 5 adoption; 6 Report Card → Passport; 7 second Guardian; 8 former Guardian denied; 9 reversed adoption; 10 re-adoption; 11 claim existing identity; 12 lost-pet minimal public page.
13 two vets; 14 unverified vaccination; 15 conflicting verified evidence; 16 differing lab units; 17 changed prescription; 18 corrected allergy; 19 ended provider relationship; 20 AI document human review.
21 Pets signup; 22 add People side; 23 multiple locations; 24 category offer; 25 new qualifying item; 26 retired referenced item; 27 multiple services; 28 standard/certified tiers; 29 certified-only free item; 30 doubled buy-one; 31 People redemption; 32 multiple certified pets; 33 ended qualifying relationship; 34 merchant self-certification denied; 35 duplicate publish; 36 edit after claim; 37 demo exemption; 38 revoked publisher.
39 recorded savings; 40 unverified pledge; 41 verified contribution evidence; 42 refund; 43 sponsor attribution; 44 affiliate report; 45 import retry; 46 source schema change; 47 conflict with verified data; 48 revoked consent; 49 deletion and historical links; 50 cross-tenant unauthorized access. Add material high-risk cases.

## 14. Coverage

C3: 74 total, 62 prioritized, 23 existing/19 partial/20 missing prioritized, 37.1%; full 23/74 = 31.1%. Verify original arithmetic/classification and retain comparable original denominator with corrections. Revised inventory: retained/revised/consolidated/rejected/deferred/new IDs, existing/partial/missing/unverified counts, rationale for denominator changes, domain scores and path to 80–90%. Full credit only supported schema + relationships + integrity + authorization. Separate logical design, schema, integrity/auth, app binding, integration, runtime metrics. No credit for mockups, unused fields or proposed designs; critical safeguards cannot be waived to reach percentage.

## 15. Implementation sequencing and test readiness

Propose bounded vertical slices, IDs/business objective/contracts/dependencies/additive schema/app changes/RLS/compatibility/backfill/recovery/tests/acceptance/effort/risk/value/owner gates/implementer. Dependency graph and critical path; build now/design now/build later/external. Prioritize mobile participation, catalog, applicability/reward, preview/publication, discovery/redemption/management, then adoption/Passport and interoperability.

**Redesign-aware validation plan:** identify old deployed routes and new prototype targets; retain security, persistence, accessibility, auth and compatibility regressions where behavior remains valid; retire or adapt old visual expectations explicitly rather than treating old pages as acceptance of new UI. Map each redesigned route and user journey to acceptance criteria and actual candidate SHA. Propose schema-independent design-system/home/navigation/marketplace slices only where existing semantics are truthful; new benefit/side/catalog UX must not advertise unavailable capabilities. Plan local synthetic fixtures and isolated disposable DB tests, responsive browser checks (320/390px, tablet, desktop), keyboard/focus/contrast/loading/error/empty states, exact-head CI and Database QA, real phone signed-out and authorized authenticated end-to-end vendor/Guardian tests, eligibility/claims/reversal and negative tenant tests. Separate conceptual design scenarios from actual test execution. No production synthetic data. Verify preview safety, recovery readiness before real customer data, media rights, financial gates, rollback and explicit publication approval. Existing local tests are baseline, not evidence of redesigned application. Report remaining old routes, gaps, dependencies and launch-critical versus deferred work. Do not execute implementation, hosted tests, publishing or merges.

## 16. Deliverable

One coherent package, primary MASTER-DATA-ARCHITECTURE-D3-E1-REVIEW.md, supporting structured artifacts. Include founder summary/verdict, recommendations, source register, repo baseline, complete C3 disposition/disagreements, missing requirements, ERDs/dictionary, integration standards, product/UI/revenue traceability, role matrix/governance/lifecycle, trade-offs, scenarios, coverage, slices, redesign-aware test plan, risks/assumptions, founder decisions, proposed canonical changes and independent GPT verification checklist. Layer executive summary, technical detail and structured appendices; avoid duplication.

## 17. Quality assurance

Deterministically verify 74 original IDs and 62 priority traceability, unique IDs/successor mapping, counts, dictionary/ERD consistency, valid FK targets/cardinality, invariants, access and lifecycle, approved requirements and revenue mapping, evidence/unknown integration claims, compatibility/dependencies, no approval/implementation confusion, no confidential public content. Targeted disjoint read-only specialist review only if available and permitted (relational integrity, veterinary/shelter standards, privacy/security, commercial rewards, sequence). No redundant parallel re-reading, extra spending or invented independent validation. Report actual methods/results and gaps.

## 18. Founder decisions

For each unresolved issue: ID/OD, question, importance, alternatives/recommendation/tradeoffs, affected contracts/dependency, blocks now or safe deferral. Use conditional designs rather than stall unaffected analysis. Prioritize launch-critical eligibility, both sides, catalog, rewards, finance and photo privacy. No implied approval.

## 19. Context recovery

Isolated local review artifacts. Before interruption/compaction/usage limit record exact revision, sources, completed/remaining IDs, findings/decisions/assumptions, file locations, validation complete/pending and exact next action. Reuse evidence; avoid unnecessary calls/research. If incomplete, provide partial package and honest resume checkpoint, not completion claim.

## 20. Handoff

On #253 record sequencing verdict and, if proceeding, one consolidated completion checkpoint: main revision, full pinned C3 and blob confirmation, reconciled counts/dispositions/new contracts, comparable coverage, major changes/disagreements, remaining founder decisions, first slices and redesign test/publication prerequisites, actual verification and limits, exact package paths/checksums, next action. Make package available via approved review process; if local, tell founder files to attach. No new branch/PR publication without separate authorization where safety unresolved. No confidential commercial/PII/exploit content in public repo. Baton to ChatGPT verification; stop.

## 21. Boundaries

Existing D3/E1 design/research/planning and permitted checkpoints only. No production code, migration execution, hosted DB access/writes, configuration/secrets/permissions changes, tool installs, paid APIs, spending, workflow changes, competing branch edits, opening PRs, merges, deployment, financial activation, broad Phase 3 implementation, automatic next assignment, release-state changes. Preserve original C3 and canonical architecture pending separate approval. STATUS BLOCKED; OWNER_DECISION_REQUIRED YES; SAFE_TO_CONTINUE NO; ACCEPTED_CODE_SHA NONE; ACCEPTANCE_DEPLOYED_SHA NONE.
