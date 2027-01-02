# ShelterPawtners Decisions

Canonical durable-decision and open-owner-gate record for ShelterPawtners/LostPaws. Consolidates `docs/OWNER-DECISION-BACKLOG.md`, `docs/DECISION-LOG.md`, `docs/AUTONOMOUS-DECISIONS.md`, and the still-open legal-entity item from `docs/OWNER-REVIEW-DRAFTS-2026-09-12.md` into one place, per the AI-first architecture migration (see `docs/AI-FIRST-MIGRATION-MANIFEST-2026-09-14.md`, Phase 2). IDs, dates, statuses, and resolutions are preserved exactly as recorded in their source documents; nothing here has been reworded or reinterpreted.

`docs/AI-CONTROLLER.md` remains the live human-status authority. This file is the durable-decision and open-gate record; it does not carry current blocker/next-action narrative.

## How to use this file

- **OD- entries** are product-owner gates: `BLOCKING` (a RED decision or explicit phase gate an agent must not cross without resolution) or `PROVISIONAL` (a reversible YELLOW choice an agent made and recorded so Jim can revisit it later), or `RESOLVED`.
- **D- entries** are the canonical architecture/implementation decision log — durable choices with product, security, sequencing, or financial-meaning consequences.
- **AD- entries** are autonomous decisions an agent made without asking first, kept for traceability and review.
- New entries in any series use the next unused number in that series and should never silently overwrite a prior entry — mark the old one `Revised`/`Reversed`/`RESOLVED` and reference its replacement.
- Never record secrets, private customer data, credentials, or production keys in this file.

---

## Open owner/business gates (OD-)

### OD-001 — Phase 2 Checkpoint 5 authorization

Status: RESOLVED
Category: PRODUCT
Introduced by: ChatGPT
Date: 2026-09-08
Review by: Before beginning Phase 2 Checkpoint 5

Question:
May agents begin Phase 2 Checkpoint 5 under the autonomous execution policy?

Provisional assumption:
N/A. Existing product-owner instruction required authorization before starting Checkpoint 5.

Why safe to defer:
The gate remained blocking until explicit product-owner authorization.

Affected areas:
Phase 2 roadmap/progression only.

Resolution:
APPROVED 2026-09-08. Jim explicitly authorized autonomous completion of the remainder of Phase 2 under the repository's autonomous execution policy (now canonically `docs/engineering/AGENT-OPERATIONS.md`). Agents may advance checkpoint-to-checkpoint through the remaining Phase 2 work without seeking routine approval, but all RED gates, production restrictions, no-auto-merge policy, and the Phase 3 gate remain in force.

### OD-002 — Phase 3 authorization

Status: BLOCKING
Category: PRODUCT
Introduced by: ChatGPT
Date: 2026-09-08
Review by: Before beginning Phase 3

Question:
May agents begin Phase 3 under the autonomous execution policy?

Provisional assumption:
N/A. Existing product-owner instruction explicitly requires authorization before starting Phase 3.

Why safe to defer:
Agents can complete and validate all authorized Phase 2 work first. They must stop before Phase 3.

Affected areas:
Phase 3 roadmap/progression only.

Resolution:
PARTIAL (owner, 2026-12-05, [#325](https://github.com/shelterpawtners/LostPaws/issues/325)). Schema-only Phase 3 development is authorized on the `integration` branch: veterinary organizations and practitioners, clinical encounters, vaccinations, medications, allergies, conditions, measurements, care records, documents, provenance and integration staging, with RLS and tests. Not authorized: Phase 3 UI, production apply, data collection or sharing, and certification. Releasing these tables to production needs separate privacy and security approval.

### OD-003 — Customer-facing verified-savings standard

Status: BLOCKING
Category: FINANCIAL
Introduced by: ChatGPT architecture acceptance review
Date: 2026-09-08
Review by: Before enabling any customer-facing `verified savings` total or verified lifetime-savings reporting

Question:
What evidence and calculation rules qualify a redemption value as customer-facing `verified savings`, including reference-value sources, Partner-entered values, receipts/order evidence, bundles/free items, refunds, corrections, reversals, and lifetime-total treatment?

Provisional assumption:
N/A for customer-facing verified totals. The system may preserve raw/reference/paid amounts, provenance, candidate savings, relationship classification, and append-only correction history, but must not label those values verified.

Why safe to defer:
The provider-/rule-independent CP5 foundation and later Phase 2 work can proceed without making a financial claim to Guardians. This blocks only verified-savings labeling/calculation behavior that depends on the approved standard.

Affected areas:
Guardian/Partner savings labels and totals, reporting, dashboards, exports, analytics, and any derived verified-savings read model.

Resolution:
PENDING

Amendment (owner, 2026-12-15, [#607](https://github.com/shelterpawtners/LostPaws/issues/607#issuecomment-7750202609)):

- Offers may be ranked or sorted by the offer value the business states. That value is labeled "as set by the business".
- Paid placement is allowed when the placement is labeled "Sponsored". This does not authorize billing or money movement.
- The rule against unverified savings claims stays: no `verified savings` label or total, and no claimed saving, until this decision is resolved.

**Amended by D-059 (2026-12-30):** estimated savings amounts and totals may be shown for used offers (row 1). "Verified savings" stays unapproved. See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### OD-004 — Charitable giving provider / production money movement

Status: BLOCKING
Category: FINANCIAL
Introduced by: ChatGPT architecture acceptance review
Date: 2026-09-08
Review by: Before provider-dependent charitable money movement or production settlement integration in Phase 2 Checkpoint 6

Question:
Which giving/settlement provider and production flow should ShelterPawtners use for charitable contributions after current provider research and review?

Provisional assumption:
N/A for production money movement. CP6 may implement provider-agnostic participation/reputation states, contribution commitments, accrual semantics, externally verified settled-contribution evidence, audit history, and permission-safe reporting using existing Phase 1 foundations.

Why safe to defer:
The provider-agnostic domain model can be made truthful and testable without collecting/routing production funds. Provider-specific APIs, settlement, receipts, webhooks, batching, and real money movement remain isolated behind this gate.

Affected areas:
Giving-provider integration, donation settlement, receipts, reconciliation, production payment/fund movement, and provider-specific webhooks.

Resolution:
PENDING

**Amended by D-059 (2026-12-30):** no money moves before launch; a third-party provider is intended after it, not yet chosen (row 4). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### OD-005 — Legal operating entity name and formation status

Status: BLOCKING
Category: LEGAL
Introduced by: ChatGPT (drafted while owner was away)
Date: 2026-09-12
Review by: Before Meta business verification, banking, vendor contracts, tax records, or any legal page that names an operating entity

Question:
What exact legal entity name should Meta and the ShelterPawtners website ultimately identify as the operator/controller of the current application — is ShelterPawtners itself the legal LLC name, or does a separate LLC own/operate the ShelterPawtners brand? Has a Michigan LLC formation and EIN actually been completed, or is this still a preparatory checklist?

Provisional assumption:
N/A. This is a real-world legal/business-formation fact, not an engineering decision an agent can provisionalize. **As of the last verification of this record, ShelterPawtners LLC has not been confirmed as formally created** — this entry preserves the original preparatory checklist (state LLC formation, EIN, verification packet, normalizing public/company records) drafted 2026-09-12 in `docs/OWNER-REVIEW-DRAFTS-2026-09-12.md`, and nothing found in the repository during the 2026-09-14 architecture-migration review shows it has since been completed. Do not represent formation as complete in any product surface, legal page, or business record until the owner confirms it explicitly.

Why safe to defer:
Engineering, Meta app-review readiness work (other than final submission), and the current architecture/documentation migration can all proceed without this being resolved. Meta stays disabled and no legal page asserts a specific operating entity in the meantime.

Affected areas:
Meta Business/Developer verification, legal pages (`docs/legal/*`), banking, vendor/business contracts, tax records, and any future giving-provider agreement (also gated separately by OD-004).

Resolution:
PENDING. Recommended sequence when the owner is ready to resolve this (from the original draft): confirm the legal operating entity name; form/confirm the Michigan LLC through the official State of Michigan/LARA process; obtain/confirm an EIN through the official IRS process; assemble a verification packet (Articles of Organization, EIN confirmation, legal name/address/phone, domain, owner/authorized-representative information); then normalize the name/address/contact information everywhere it appears (Meta settings, website legal pages, Supabase/project business records, vendor onboarding, future banking/payment/giving-provider records) before Meta submission. A qualified attorney/CPA should review the intended structure (separate mission entity vs. technology/platform entity) before formal filings multiply.

### OD-006 — Separate pet marketplace, RAVE Shelter marketplace, and Store

Status: BLOCKING
Category: PRODUCT
Introduced by: Claude Code (owner-directed proposal), reviewed by ChatGPT on Issue #325
Date: 2026-11-25
Review by: Before further marketplace navigation, onboarding, or impact-copy work

Question:
Confirm three surfaces with separate routes, navigation, branding, eligibility, onboarding copy, impact rules and metrics:

- the ShelterPawtners (pet) Marketplace and the RAVE Shelter Marketplace, which share one offer engine and the `channel` model;
- Store/Swag, a separate first-party seller with its own fulfillment boundary.

Provisional assumption:
The current shared-platform, two-storefront model (`docs/product/DUAL-MARKETPLACE-RAVE-SHELTER-EXECUTION-PLAN.md`) stays as built.

Why safe to defer:
No schema change is proposed.

Affected areas:
Marketplace routes and navigation, vendor onboarding, Store, `docs/business/REVENUE-STREAMS.md`.

Resolution:
PARTIAL. The direction was approved by the owner on 2026-11-25 (https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7175427307):

- one modular platform with distinct persona experiences;
- no separate domains or databases now;
- existing channels kept;
- Guardians and the founding core accounts stay free;
- the Store is described as requestability, not live checkout.

Updated 2026-12-03: [owner decision](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7371715791) permits one business on both Pets and People sides with separate offers and products/services for each. The product-level dual-listing choice is resolved; channel-specific permission, entitlement, migration and enforcement details remain pending architecture review. RAVE Shelter is a community category within People in the approved experience direction. The #317 CRM boundary and OD-002, OD-004 and OD-005 are unchanged.

**Amended by D-059 (2026-12-30):** one Shelter Saver marketplace with a toggle; RAVE Shelter events and music are a later separate project (row 35). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### OD-007 — Donation basis, discount separation, and tax wording

Status: BLOCKING
Category: FINANCIAL
Introduced by: Claude Code (owner-directed proposal), reviewed by ChatGPT on Issue #325
Date: 2026-11-25
Review by: Before any public donation, Hero Vendor, or tax wording

Question:
Approve the Hero basis and the status model in `docs/business/DONATION-ECONOMICS.md` §1–3:

- a discount is not a gift;
- a vendor-funded pledge is not a customer donation;
- a separate voluntary customer gift _may_ qualify, including under the capped non-itemizer deduction from tax year 2026, with no blanket guarantee;
- the Hero basis is net attributed sales after discount, excluding tax, shipping and fees, net of refunds.

Still to specify:

- rounding;
- caps;
- partial refunds;
- reconciliation;
- post-disbursement adjustments.

This answers `docs/product/OWNER-DECISIONS-NEXT-SPRINT.md` #2 and #5. A CPA must confirm.

Provisional assumption:
Existing copy rules stay in force: no deductibility claims, and pledged is shown separately from settled.

Why safe to defer:
Stage 0 shows intent only.

Affected areas:
Hero Vendor copy, the `partner_contribution_commitments` basis, the business giving docs.

Resolution:
PARTIAL. The direction was approved on 2026-11-25 (https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7175427307), including the corrected tax framing. The basis parameters, CPA confirmation and attorney review of the solicitation analysis are still pending. The OD-003 verified-savings gate is separate and unchanged.

**Amended by D-059 (2026-12-30):** every offer carries a pledge, with a set recipient order; pledges stay off until a recipient agrees in writing (rows 5 and 6). See [D-059](#d-059--owner-rules-review-of-2026-12-30). [D-062](#d-062--pledges-are-part-of-the-mvp-and-every-offer-needs-one) makes the pledge required in the MVP.

### OD-008 — Staged verification and integrated commerce

Status: BLOCKING
Category: FINANCIAL
Introduced by: Claude Code (owner-directed proposal), reviewed by ChatGPT on Issue #325
Date: 2026-11-25
Review by: Before any payment design or Phase 3 planning (also gated by OD-002, OD-004, OD-005, OD-007)

Question:
Adopt the staged path in `docs/business/DONATION-ECONOMICS.md` §4–5:

- Stage 0: intent only.
- Stage 1: vendor POS attribution plus attestation, with settlement evidence reviewed.
- Stage 2: integrated commerce, only after the legal and owner gates.

The design keeps the existing non-payment claim/redemption workflow. Vendors set up routine items themselves; recipient eligibility, KYC, fraud review, disputes and settlement exceptions go through verification. Stripe Connect is a candidate, not the approved architecture. Store commerce is a separate pilot.

Also decide who absorbs processing fees and whether to charge a platform fee (privately).

Provisional assumption:
Phase 3 is not authorized, so no payment code is written.

Why safe to defer:
Stages 0 and 1 need no new money movement.

Affected areas:
A future payments design doc, vendor profile settings, `donation_transactions`, legal checklist items 3–7 and 14.

Resolution:
PARTIAL. The staged direction was approved on 2026-11-25 (https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7175427307). The provider, merchant of record, charge model, tax liability, intermediary and fees are pending. Implementation also waits on OD-002, OD-004, OD-005 and OD-007, plus legal review.

**Amended by D-059 (2026-12-30):** plan all three checkouts before launch; no code or provider yet (rows 7 and 8). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### OD-009 — Baton handoffs and the bounded packet contract

Status: BLOCKING
Category: OTHER
Introduced by: Claude Code (owner-directed proposal), reviewed by ChatGPT on Issue #325
Date: 2026-11-25
Review by: Before the Tier 0 governance packet

Question:
Adopt `docs/engineering/briefs/agent-baton-handoff.md` and the "Bounded packet contract" in `AGENTS.md`:

- Complete one explicitly approved packet, record evidence and stop.
- A `turn:*` label is routing, never authorization.
- Every handoff carries the required fields: repository, Issue, expected label, a link to the authorized assignment, scope and stopping condition, the next owner, and an execution ID for automated runs.
- Tier 0 is notify-only.
- Tier 1 and Tier 2 are experimental and not authorized.
- There is no Copilot routing.

Provisional assumption:
Agents start only when the owner prompts them. Automated agent execution is disabled.

Why safe to defer:
Manual prompting works.

Affected areas:
`AGENTS.md`, `docs/engineering/AGENT-BRIDGE-PROTOCOL.md`, `docs/engineering/AGENT-OPERATIONS.md`, a future `.github/workflows/baton-notify.yml`, `scripts/ai-dispatch.ps1`.

Resolution:
PARTIAL. On 2026-11-25 (https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7175427307) the owner approved the direction "Tier 0 only; automated agent execution disabled", plus the bounded-packet contract wording in this PR. Implementing Tier 0 is a separate packet that needs its own approval. Tier 1 and Tier 2 need separate approval and a measured pilot.

---

## Architecture and implementation decisions (D-)

This is the canonical review list for implementation choices and explicit user-approved project decisions that affect product behavior, architecture, trust, sequencing, or financial meaning. Newer explicit user decisions supersede older choices. Historical decisions remain recorded even when later superseded.

### D-001 — Additive reconciliation

- **Status:** Approved and active
- **Decision:** Preserve both existing profiles and all prototype objects while expanding the schema additively.
- **Reason:** Jim explicitly approved profile preservation and prohibited destructive reconciliation.
- **Consequence:** Compatibility objects remain until a later approved cleanup.

### D-002 — Locked private security stores

- **Status:** Approved and active
- **Decision:** Enable RLS on private audit/token tables, create no browser policies, and revoke browser privileges.
- **Reason:** Audit evidence and opaque token digests must be server-controlled.
- **Consequence:** Future access requires narrowly scoped trusted endpoints.

### D-003 — Normalized role bridge

- **Status:** Active
- **Decision:** Retain `participant_roles` for compatibility while making `user_roles` and `role_definitions` the new authorization model.
- **Reason:** One identity may hold several roles; privileged assignment must be auditable.
- **Consequence:** Signup assigns only a nonprivileged starting role.

### D-004 — Reference data over rigid enums

- **Status:** Active
- **Decision:** Use controlled tables for organization types, relationships, categories, lifecycle events, provenance, and source systems.
- **Reason:** These vocabularies must expand without migrations.

### D-005 — Immutable commercial terms

- **Status:** Active
- **Decision:** Separate durable offers from versioned terms; claims and redemptions reference the exact version.
- **Reason:** Editing a live offer must not rewrite history.

### D-006 — Accounting event model

- **Status:** Active
- **Decision:** Store integer minor units and append-oriented event lines; corrections are new events.
- **Reason:** Floating-point amounts and silent edits are unsafe.

### D-007 — Reserved demo identities

- **Status:** Active
- **Decision:** Seed deterministic personas only with `example.invalid` addresses and demo markers.
- **Reason:** Demo data must never contact real people or resemble real partnerships.

### D-008 — Migration creation fallback

- **Status:** Active
- **Decision:** Create the migration file directly after the environment blocked the CLI file-creation call, then apply the exact committed SQL through Supabase migration tooling.
- **Reason:** Work could continue safely without an unmanaged dashboard change.
- **Consequence:** Future environments should return to `supabase migration new` and `db pull` when available.

### D-009 — V2 RAVE Shelter asset family

- **Status:** Active
- **Decision:** Use the approved V2 animated GIF for normal RAVE Shelter presentation, the V2 static PNG for reduced-motion preference, and retain the V2 SVG as the scalable source asset.
- **Reason:** This honors the approved logo motion while providing a stable accessible fallback.
- **Consequence:** The prior RAVE asset remains untouched for historical compatibility but is no longer used by the RAVE landing page.

### D-010 — Organization creator ownership

- **Status:** Active
- **Decision:** Assign the person who creates an organization the normalized `owner` membership role.
- **Reason:** It establishes explicit accountability and supports future multi-member administration without treating every creator as a generic administrator.
- **Consequence:** Additional organization staff will be invited or assigned through later authorized administration flows.

### D-011 — Advisory-led foreign-key indexes

- **Status:** Active
- **Decision:** Add the missing covering indexes reported by the Supabase performance advisor, then re-query the catalog for remaining Phase 1 foreign keys.
- **Reason:** Foreign-key enforcement and lifecycle reporting should remain performant as festival signups grow.
- **Consequence:** Remaining early-stage advisor notices concern unused indexes and deliberate overlapping RLS read policies, not absent foreign-key coverage.

### D-012 — No substitute platform administrator

- **Status:** Active
- **Decision:** Do not grant `platform_admin` until the intended `jim@shelterpawtners.com` identity has actually signed into Supabase.
- **Reason:** Privileged access must attach to a verified real identity, never a guessed or temporary account.
- **Consequence:** The post-build setup action is to sign in once, then perform the documented explicit bootstrap assignment.

### D-013 — Frozen five-phase program structure

- **Status:** User-approved and active
- **Decision:** The canonical delivery sequence is: (1) Platform + Data Foundation, (2) Partner Marketplace MVP, (3) Guardian + Shelter Passport MVP, (4) Impact + Giving + Financial Intelligence, and (5) Integrations + Marketplace + Production Launch.
- **Reason:** The user explicitly froze this phase structure after reconciling older ShelterPawtners plans.
- **Consequence:** Older Phase 2-10 numbering and earlier festival-MVP sequencing are superseded as execution authority. Useful ideas may remain as backlog or acceptance references only.

### D-014 — Monitored Partner self-publication

- **Status:** User-approved; applies to Phase 2
- **Decision:** Partners may create and publish a basic public profile and eligible offers without manual ShelterPawtners preapproval once minimum safe publication requirements are met. Publication remains subject to moderation, suspension, correction, and removal.
- **Reason:** Lower onboarding friction is important for early marketplace growth while platform controls preserve trust.
- **Consequence:** Registration and publication do not imply business licensing, quality verification, charitable status, or ShelterPawtners endorsement.

### D-015 — Partner participation states

- **Status:** User-approved; applies to Phase 2
- **Decision:** Use the progression `Basic Partner` → `Participating Partner` → `Redemption Verified` → `Shelter Impact Partner` unless later explicitly renamed.
- **Reason:** Positive progression rewards real participation without using punitive language.
- **Consequence:** `Redemption Verified` means at least one legitimate non-demo ShelterPawtners redemption has been confirmed. `Shelter Impact Partner` requires stronger demonstrated mission participation and must not be awarded from a pledge alone.

### D-016 — Organization discovery, claims, franchises, and duplicates

- **Status:** Partially superseded by D-024
- **Decision:** Existing organizations cannot be casually claimed. Membership/access or ownership claims require a controlled workflow and administrative resolution where necessary. Platform administrators control duplicate merge/deprecation actions. The earlier mandatory search-before-create UX in this decision is superseded by D-024.
- **Reason:** Business names are not sufficient proof of control and real-world structures include chains, franchises, multi-location independents, and coincidentally similar names.
- **Consequence:** One organization may manage multiple locations. Corporate parent/child relationships may represent controlled chains. Independently owned franchises may share a brand relationship such as `franchise_of` or `branded_as` without sharing account control, private contacts, redemptions, finances, or administration. Matching should consider name, legal/DBA name, website/domain, phone, address, location, parent brand, and known organization relationships.

### D-017 — Verified savings truth standard

- **Status:** User-approved; applies to Phase 2
- **Decision:** Report dollar savings as verified only when a confirmed redemption has a defensible baseline/value comparison and actual redeemed value. Otherwise record utilization without inventing a savings amount.
- **Reason:** Savings reporting must remain trustworthy and useful for later Partner, Guardian, shelter, and impact reporting.
- **Consequence:** Detailed savings formulas remain an implementation-time discussion and must be documented before customer-facing totals are enabled.
- **Amended by D-059 (2026-12-30):** estimated, not verified, savings may be shown for used offers (row 1). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-018 — Redemption automation principle

- **Status:** User-approved; applies to Phase 2
- **Decision:** Redemption must be mobile-first, extremely easy, and designed for progressive automation. The preferred MVP direction is claim or offer context → unique redeemable record/code/QR → Partner scan/open → minimal confirmation, with the system carrying as much context as possible.
- **Reason:** A workflow requiring employees to search for customers or manually re-enter transaction context will not scale operationally.
- **Consequence:** Phase 2 should establish a simple confirmation path and data model that can later support QR deep links, automated pricing/savings calculations, ecommerce attribution, POS/API connections, or other integrations without a rewrite.

### D-019 — Giving state separation and positive Partner participation

- **Status:** User-approved; applies to Phase 2 and later phases
- **Decision:** Distinguish contribution commitment, accrued impact, externally verified contribution, and settled contribution. A commitment or accrued amount must never be represented as money already donated or settled.
- **Reason:** Financial truth is required while giving should still be positioned as a positive Partner participation and customer-acquisition feature rather than only a donation request.
- **Consequence:** Partner experiences may support constructs such as a fixed amount per verified redemption, percentage-based support, recurring commitments, one-time campaigns, or designated shelter support when legally and operationally supported. Recognition and impact displays must be based on the correct state.

### D-020 — Giving provider before charitable-money implementation

- **Status:** User-approved principle; `OPEN DECISION` for provider selection (tracked as OD-004 above)
- **Decision:** Research and select an appropriate qualified fundraising, donation, payment, or charitable-intermediary service before implementing production charitable-money movement. Do not assume ShelterPawtners itself is the charitable recipient.
- **Reason:** Provider capabilities affect settlement, receipts, eligible recipients, APIs, fees, reconciliation, compliance, and reporting.
- **Consequence:** Phase 2 may build provider-agnostic data/UX foundations and support administrator-verified external contributions where appropriate. Production provider integration and accounting maturity belong to later approved phases unless an earlier bounded integration is explicitly approved.

### D-021 — Michigan-first, nationwide-capable MVP

- **Status:** User-approved and active
- **Decision:** Launch operations focus on Michigan, especially Metro Detroit, while the MVP supports nationwide participation from launch for online/national Partners, LostPaws/RAVE community participants, testers, and other eligible users.
- **Reason:** Local concentration makes Partner and shelter acquisition operationally manageable while nationwide participation increases feedback, community reach, and marketplace learning.
- **Consequence:** Michigan is a go-to-market focus, not an architectural restriction. Marketplace geography must support local locations/service areas, statewide/regional coverage, nationwide coverage, and online availability.

### D-022 — Make remains out of the active architecture

- **Status:** User-approved and active
- **Decision:** Make is on hold and is not part of the current LostPaws application architecture.
- **Reason:** The fresh build should use the implemented repository architecture rather than inheriting older automation ideas.
- **Consequence:** Do not introduce Make as a dependency or integration requirement unless it is explicitly re-approved later.

### D-023 — Current legal/business structure remains unasserted

- **Status:** Active; `OPEN DECISION` for future legal structure (tracked as OD-005 above)
- **Decision:** Product records and customer-facing claims must not assume ShelterPawtners is an approved nonprofit, charitable recipient, B Corp, fiscal sponsor, or official festival partner unless that status is separately established and verified.
- **Reason:** Older project ideas discussed possible nonprofit and LLC structures, but the current repository correctly treats the organization as a startup initiative.
- **Consequence:** Future legal/entity structure is a separate business decision and must not be encoded into MVP product behavior prematurely.

### D-024 — Entry-first assisted organization matching

- **Status:** User-approved; applies to Phase 2 Checkpoint 1; supersedes D-016 only where D-016 required a search-first UX
- **Decision:** Partner onboarding begins with normal business-detail entry. ShelterPawtners uses the information being entered to evaluate likely existing organization matches and surfaces those candidates as assistive guidance beside the form on desktop, with an accessible equivalent on mobile. The user is not forced to complete a separate organization search before entering business details. Before final creation of a new organization, available identifying data must still be checked for likely matches to reduce obvious duplicates.
- **Reason:** Early in the marketplace, most businesses are unlikely to have an existing record. A mandatory search-first flow adds friction before the user has provided useful data. Entry-first matching feels natural, preserves useful submitted information, and still provides a path to align with existing accounts when matches exist.
- **Consequence:** Candidate matches are suggestions only and never prove representation or grant control. A Partner can request access or ownership review from a candidate, dismiss a false-positive candidate, or continue creating a genuinely separate organization without restarting or re-entering the form. Draft/onboarding data may be preserved before final organization resolution, but the implementation must avoid creating duplicate final organization records merely because business details were captured. Matching should be conservative, explainable, extensible, and based on signals such as name, legal/DBA name, domain, phone, address, geography, parent brand, and known relationships.

### D-025 — Conservative exact-signal candidate matching

- **Status:** Active; autonomous Checkpoint 1 implementation decision
- **Decision:** Initial candidate matching uses explainable normalized exact signals only: website, phone, public name, legal/DBA name, primary street address, city, and state. Website and phone rank above names; matching returns reasons and never automatically resolves ownership, membership, or duplicates.
- **Reason:** The earliest partner dataset is small and uncertain. Exact signals reduce false-positive pressure while preserving a replaceable path for later enrichment.
- **Consequence:** Similar names can remain separate organizations. Fuzzy matching, paid enrichment, automatic merges, and any control transfer require later explicit scope and review.

### D-026 — Relationship control boundary

- **Status:** Active; autonomous Checkpoint 1 implementation decision
- **Decision:** A corporate child can name a parent only when the creator already manages that parent. An independently owned franchise instead creates a separate organization and a pending typed relationship to a surfaced brand candidate.
- **Reason:** Parent/child hierarchy is a control-bearing structure, while franchise/brand association is not proof of shared ownership.
- **Consequence:** Neither siblings nor franchises inherit memberships, private contacts, redemption data, finances, or administration. Disputed control remains a review workflow.

### D-027 — Atomic organization creation and revocable control

- **Status:** Active; autonomous Checkpoint 1 QA remediation
- **Decision:** Partner organization creation commits the organization, first owner membership, locations, permitted pending franchise relationship, and draft resolution through one authenticated database operation. `created_by` is provenance and can bootstrap only the first owner; ongoing edit authority requires active owner or administrator membership. Revocation retains a `revoked` membership record.
- **Reason:** Separate browser writes could leave incomplete organizations after partial failure, while permanent creator authority could survive a legitimate control change.
- **Consequence:** A retry cannot create a partially initialized organization through the supported UI, and revoking a membership removes edit authority without deleting the historical membership state. A future staff-management experience must use membership status transitions rather than deleting revocation evidence.

### D-028 — Partner profile publication boundary

- **Status:** Active; autonomous Checkpoint 2 implementation decision
- **Decision:** A Partner profile is independently publishable only after server-side validation of a public description, public contact path, and either location context or an online/service model. Private operational contacts are stored separately and never returned by public profile RPCs.
- **Reason:** This permits low-friction Basic Partner publication without confusing incomplete registrations for trustworthy public listings.
- **Consequence:** Profiles remain subject to suspension/removal and publication is not a verification or endorsement claim.

### D-029 — Public profile-details allowlist

- **Status:** Active; autonomous Checkpoint 2 QA decision
- **Decision:** Public profile detail rendering uses an allowlisted RPC that requires published state and omits private-contact data.
- **Reason:** Rich public profiles must not broaden the public data surface accidentally.
- **Consequence:** Any new public field requires an explicit allowlist update and privacy review.

### D-030 — Partner-managed profile completeness without public contact leakage

- **Status:** Active; autonomous Checkpoint 2 completion decision
- **Decision:** The Partner editor manages approved public profile data and separate primary/operational contacts in one authenticated workflow. Private contacts never appear in public profile RPCs or public UI. Save preserves an already-published state; only Publish and Unpublish change listing visibility.
- **Reason:** Partners need a practical single place to maintain their listing, while the public directory must remain an intentionally narrow data surface.
- **Consequence:** Invalid social URLs are rejected before browser writes, and the server remains the final enforcement point for publication, membership, state, and public visibility.

### D-031 — Transactional immutable offer commands

- **Status:** Active; autonomous Checkpoint 3 implementation decision
- **Decision:** Partner offer creation, revision, lifecycle changes, and duplication use organization-authorized database commands. Material saves append a numbered version, and ordinary browsers cannot directly mutate offer/version records.
- **Reason:** Exact historical terms and cross-organization authorization must survive UI defects and concurrent actions.
- **Consequence:** Public consumers use an allowlisted current-active RPC; scheduled, paused, expired, archived, and historical versions do not appear in ordinary marketplace results.

### D-032 — Opaque single-use redemption capability

- **Status:** Active; autonomous Checkpoint 4 implementation decision
- **Decision:** Guardian claims return a 64-character opaque code while only its SHA-256 digest is retained privately. Partner validation and confirmation are atomic organization-scoped commands, with manual entry always available beside camera capability detection.
- **Reason:** Scan/open/confirm should carry context without exposing PII, permitting replay, or requiring dedicated hardware.
- **Consequence:** Claims remain distinct from utilization; confirmation consumes the token once, creates an exact-version redemption and audit events, and corrections append history rather than deleting the original.

### D-033 — Atomic idempotent Guardian onboarding save

- **Status:** Active; autonomous blocker remediation under the QA automation policy
- **Decision:** Guardian pet onboarding captures form data before authentication work and saves the pet plus its active primary guardianship through one authenticated database function keyed by a per-form submission UUID. The database enforces one pet per user/submission and one active instance of the same guardian-pet relationship.
- **Reason:** The former browser-only sequence could lose the React form target after an asynchronous call, leave partial data if the second write failed, and create duplicate records on retry.
- **Consequence:** A supported retry returns the same pet, pet identity remains separate from the human profile, RLS remains authoritative for reads, and the UI advances only after the atomic operation succeeds. This does not add Phase 3 Passport features or settle future co-guardian/transfer policy.

### D-034 — Active-guardianship dashboard and narrow pet detail

- **Status:** Active; user-directed Issue #4 blocker remediation
- **Decision:** The Guardian dashboard resolves every pet through the signed-in user's active, non-ended guardianships. Existing pets open a read-only current-scope detail route, while creating another pet remains a separate explicit action.
- **Reason:** A permanent static setup prompt concealed saved pets and could send an existing Guardian back through create-new onboarding.
- **Consequence:** Empty and populated Guardian states are now distinct, multiple pets remain first-class, and no full Phase 3 editing, transfer, co-guardian, lifecycle, or Passport expansion is implied.

### D-035 — Shared-development preview isolation

- **Status:** Active; user-directed Issue #6 QA infrastructure
- **Decision:** Human QA uses branch-scoped Vercel Preview deployments connected only to `shelterpawtners-dev` through the project URL and publishable client key. Deterministic shared data comes from the idempotent committed seed; hosted browser tests never receive privileged Supabase credentials.
- **Reason:** Reviewers need a normal HTTPS surface without local Docker while production hosting, DNS, data, and credentials remain separately gated.
- **Consequence:** Preview success is evidence for review, not production promotion. Shared Auth rate limits make seeded identities the stable automation path; disposable hosted-test pets are clearly prefixed and administrative cleanup remains deliberate.

### D-036 — Delegated, audited test-only Admin QA sessions

- **Status:** Active; Issue #7 implementation decision
- **Decision:** QA persona switching uses a server-issued, one-time session exchange for reserved `@example.invalid` accounts. The persisted administrator session is never replaced; a separately scoped client carries the acting test user's actual Supabase JWT.
- **Reason:** This preserves real RLS fidelity without revealing passwords or server credentials, and makes return-to-admin immediate.
- **Consequence:** Server functions remain role-authorized, environment-guarded, and audited. Arbitrary production-user impersonation is explicitly unsupported.

### D-037 — Tab-scoped QA persona continuity

- **Status:** Active; Issue #8 QA remediation decision
- **Decision:** The separate acting-user client uses its own `sessionStorage` key so an active QA persona survives a page reload in the same browser tab, while the real administrator remains in the normal persisted Supabase storage key.
- **Reason:** Hosted regression and human QA both need to test navigation and refresh without silently reverting identity; a tab boundary limits this temporary delegated session to the current QA tab.
- **Consequence:** Closing the tab ends the acting-session continuity, `Return to Admin` removes the dedicated key and restores the existing admin session without credentials, and neither client overwrites the other.

### D-038 — Profile/data review locks relationship-first MVP sequencing

- **Status:** Active; Issue #9 review decision
- **Decision:** Preserve the existing normalized identity, organization, pet, guardianship, offer, and verification foundations without speculative schema expansion. Treat `created_by` as provenance rather than permanent pet authority, and activate shelter-created Passport transfer, co-guardian control, and responder-linked adoption verification only through dedicated transactional vertical slices.
- **Reason:** The necessary base relations already exist, while premature nullable fields or form edits would not solve the real access-control and provenance risks.
- **Consequence:** No migration is added for Issue #9. The documented transfer, co-guardian, organization-claim, and adoption-response gates become prerequisites for their respective future UI slices.

### D-039 — Hosted QA as default Phase 2 acceptance lane

- **Status:** Active; Issue #6 implementation decision
- **Decision:** Hosted QA now runs automatically for push events on `qa/guardian-registration-personas` and pull requests targeting `build/festival-mvp`, while Persona QA remains a manual deterministic lower-level local-Supabase/pgTAP regression gate. Hosted acceptance includes an explicit handoff-authorization guard (`SAFE_TO_CONTINUE: YES` and `OWNER_DECISION_REQUIRED: NO`) plus a practical Partner → Guardian golden-path regression that preserves the Issue #11 profile persistence check.
- **Reason:** Jim's normal acceptance workflow must use Vercel + shared `shelterpawtners-dev` instead of local Docker resets, but progression still needs explicit repository-state authorization and diagnosable automated evidence.
- **Consequence:** Hosted acceptance evidence becomes the routine signal for ongoing Phase 2 QA while maintaining non-production boundaries, seeded deterministic personas, and no privileged credential exposure in browser tests.

### D-040 — What the founding business account includes

- **Status:** Owner-directed 2026-12-03; site wording approved by the owner 2026-12-03 ([#342](https://github.com/shelterpawtners/LostPaws/issues/342)); firm terms pending legal review. Amended 2026-12-15: founding period now runs until March 1, 2027 (was January 1, 2027), per the owner's decision on [#581 comment](https://github.com/shelterpawtners/LostPaws/issues/581#issuecomment-7725099069). Amended 2027-01-01: founding registration runs through December 31, 2027, per the owner's approval recorded on [#607](https://github.com/shelterpawtners/LostPaws/issues/607)
- **Decision:** For founding business accounts (businesses registering by December 31, 2027), advanced insights and email messages to customers are not paid extras. Text messaging is not part of the free founding promise.
- **Early-registration perks (owner-approved 2027-01-01, [#607](https://github.com/shelterpawtners/LostPaws/issues/607)):** one tier per founding business, used after launch. Registered before March 1, 2027: two spotlights and one sponsor placement. Before July 1, 2027: two spotlights. Before October 1, 2027: one spotlight. How spotlights and placements are delivered is not built or defined yet.
- **Reason:** The owner chose to offer insights and email as partner value. Text messaging adds per-message costs that grow with use, plus carrier registration fees.
- **Consequence:** Neither advanced insights nor customer email messaging exists yet, so public copy must describe them as planned. Still open: fair-use limits; founding conditions (eligibility, one account per business, transferability, abuse controls); how opt-in works (per business, proposed; the approved site wording already says customers opt in); whether and how texting is priced; and whether businesses registering from 2027 get insights and email free. Public wording stays "intended" until the terms are approved.

### D-041 — State the Michigan launch focus on public pages

- **Status:** Owner-directed; wording approved by the owner 2026-12-03 ([#342](https://github.com/shelterpawtners/LostPaws/issues/342))
- **Decision:** Public pages say that sign-ups are accepted nationwide and that the current focus is Metro Detroit and the state of Michigan.
- **Reason:** D-021 set this direction, but the public pages did not say it.
- **Consequence:** The statement appears on the home page, signup pages, the FAQ and the empty partner-directory search. No geographic restriction is added. Revisit the wording when the focus expands.
- **Amended by D-059 (2026-12-30):** the public line adds "Michigan in 2027, expanding in 2028" (row 36). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-042 — Master data design defaults

- **Status:** Owner-approved 2026-12-05 ([#325](https://github.com/shelterpawtners/LostPaws/issues/325))
- **Decision:**
  1. Organizations use a neutral `business` kind with marketplace-side participation; veterinary practices use a `veterinary` kind. Legacy kinds stay valid.
  2. Existing offers stay legacy until edited; new offers are structured, with a fixed side.
  3. Each pet has one primary Guardian, optional co-Guardians, and transfer by invitation.
  4. Health records are Guardian-entered in the MVP and practice-attested later.
  5. A Guardian-reported death, reviewable by an administrator, starts the one-year compassionate transition.
  6. When an account is deleted, its authored records are kept and the actor is replaced by an anonymous marker.
- **Reason:** These choices set foreign keys, uniqueness rules and delete behaviour across the master data foundation.
- **Consequence:** Database milestones build on these defaults. Changing one later needs a migration and an owner decision.

### D-043 — Integration branch and milestone approvals

- **Status:** Owner-approved 2026-12-05 ([#325](https://github.com/shelterpawtners/LostPaws/issues/325))
- **Decision:** Development integrates continuously on a non-production `integration` branch under milestone approvals; `main` stays production and changes only through owner-approved release packages or PRs. Owner approvals may be given in chat as one-click choices and are recorded on the Issue.
- **Reason:** Per-packet approvals and production-coupled merges were producing many isolated local candidates and little integrated work.
- **Consequence:** Agent Operations describes the branch, ownership and release rules. Production safeguards and required checks on `main` are unchanged.

### D-044 — Owner decisions queue while the owner is away

- **Status:** Owner-approved 2026-12-05 ([#325](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7445022060))
- **Decision:** While the owner is away, agents log every question and every decision made on the owner's behalf as comments on [#355](https://github.com/shelterpawtners/LostPaws/issues/355). Reversible choices inside the approved scope are made and marked ASSUMED; risky choices (money, legal, privacy, permissions policy, production, deleting data, out of scope) are marked PARKED and set aside. Each entry names the one place to change and how to undo it.
- **Reason:** The owner asked agents to "log it and keep going" so every choice is easy to review and easy to fix on return.
- **Consequence:** Agent Operations describes the queue. Assumptions stay on `integration` or in open PRs until the owner reviews them; nothing reaches production without a release approval.

### D-045 — Certified eligibility at claim time (IF-05 design)

- **Status:** Owner-decided 2026-12-06 in chat; design only, build not yet approved ([#253](https://github.com/shelterpawtners/LostPaws/issues/253), [#325](https://github.com/shelterpawtners/LostPaws/issues/325))
- **Decision:** A pet is a Certified Shelter Pet at claim time when it has a `verified` canonical adoption record, from shelter confirmation or administrator-reviewed evidence. Shelter confirmations from unknown contacts need administrator review first. Certification does not expire. Any active Guardian of the pet may claim; a certified claim names the pet and the best tier applies automatically. Revocation affects only new claims (open claims stay valid). For one year after a pet's death, its Guardians keep certified access to People-side offers. Limits: per-pet counting across all Guardians, at most 4 co-Guardians per pet, and a 30-day certified pause after a transfer to a new primary. Businesses see only "certified: yes" and the tier.
- **Reason:** It ties adoption rewards to verified adoption, supports rehomed shelter pets and grieving families, and limits sharing and fraud.
- **Consequence:** [Certified eligibility design](data/CERTIFIED-ELIGIBILITY-IF-05.md) is the specification. The build (database and app) needs a separate approval and comes after R3.
- **Amended by D-059 (2026-12-30):** limits count redemptions, not claims, and unused claims stop when proof is revoked as false (rows 20 and 27). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-046 — Claude may start Codex within an approved milestone

- **Status:** Owner-approved 2026-12-06 ([#325](https://github.com/shelterpawtners/LostPaws/issues/325#issuecomment-7452456510)); revised the same day from a cloud-mention channel to the local Codex CLI
- **Decision:** The AGENTS.md rule "keep automated agent execution disabled" has one exception: Claude, as solution architect, may start one Codex run at a time with the owner's local Codex CLI (`codex exec --approve-for-me`) and the standing line, within an approved milestone and on `integration` only. The `codex-autostart-off` label on #311 turns it off.
- **Reason:** The owner asked that Claude be able to start Codex so the owner is not the bottleneck between agents. GitHub mentions only start Codex reviews, and a cloud run would lack the local database stack, so the local CLI is the channel.
- **Consequence:** Agent Operations ("Claude starting Codex") sets the limits. Codex keeps all its normal boundaries. Each run uses the owner's ChatGPT Codex allowance and is logged on #355.
- **Amended by D-059 (2026-12-30):** Claude needs the owner's approval of its Codex plan for each batch of work (row 39). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-047 — Approved and retired brand taglines

- **Status:** Owner-decided 2026-12-08 in chat (design pilot brief); ShelterPawtners line amended 2026-12-15 (below); supersedes the 2026-09-15 RAVE Shelter tagline direction recorded on #201
- **Decision:** The only approved lines are:
  - ShelterPawtners: "Rewarding Adoption. Everyone Saves."
  - RAVE Shelter: "RAVE Shelter — Rewarding Adoption with Vendor Exclusives". The expansion is the descriptor line; RAVE Shelter has no separate tagline for now.

  Retired, and must never appear in product copy, public files or current docs: "You don't have to donate. Just participate.", "Reward Adoption. Change Lives. Save Together.", "Rave with purpose. Browse with impact.", "Rave with purpose. Shop with impact." and "Deals for ravers". Avoid the word "Shop" in messaging. Copy near "Everyone Saves" must not imply guaranteed savings: mention participating businesses and offer terms.

- **Reason:** One short line per brand, consistent across the site, logo lockups and docs, and without "Shop" or a savings guarantee.
- **Consequence:** `scripts/check-retired-taglines.mjs` (part of `npm run check`) fails when a retired line appears in `src/`, `public/` or `docs/` outside `docs/archive/` and this file. Raster images that still carry an old tagline are not edited by this decision and need regenerated artwork; the D-009 V2 RAVE Shelter PNG and GIFs are among them.
- **Amendment (owner, 2026-12-15, [#607](https://github.com/shelterpawtners/LostPaws/issues/607#issuecomment-7750202609)):** The ShelterPawtners line is now "Exclusive Shelter Pet Discounts & Donations!", with "powered by ShelterCARD". "Donations coming soon" must be visible wherever the line appears until give-back is live ([OD-007](#od-007--donation-basis-discount-separation-and-tax-wording)). "Exclusive" means ShelterCARD-only offers; do not claim an offer is not available anywhere else unless the business attests to it. The RAVE Shelter line is unchanged. "Rewarding Adoption. Everyone Saves." is superseded: the copy sweep replaces it and then adds it to the retired-tagline guard.
- **Amended by D-059 (2026-12-30):** new exclusivity and lifetime lines, not yet in use (rows 23 and 30). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

---

### D-048 — Mandatory Certified Shelter Pet reward

- **Status:** Owner-approved product requirement (2026-12-03; recorded 2026-12-08, first drafted as D-042 in #344). Structured offers enforce it at publish (`certified_benefit_missing`, DB1a/IF-05).
- **Decision:** All new and future partner offers, including People businesses, must include a Certified Shelter Pet reward. Standard-plus-certified offers give a greater certified benefit. Free-item and buy-one offers may instead be certified-only, or give everyone the standard deal and certified adopters double. Existing demo offers need no conversion.
- **Reason:** Reward verified adoption across the shared ecosystem.
- **Consequence:** Versioned benefit and eligibility contracts, server validation, historical compatibility and acceptance tests require approved architecture and bounded implementation. OD-003 remains separate.
- **Amendment (owner, 2026-12-24, [#582](https://github.com/shelterpawtners/LostPaws/issues/582)):** Percentage and dollar discounts may also be certified-only, as requested in the Royal Oak MVP sprint brief. This closes B1-OD-04. A smaller reward for everyone else stays the default, and no existing offer changes.
- **Evidence:** [Owner decisions](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7371715791).
- **Amended by D-059 (2026-12-30):** the shelter pet reward must be at least double the standard one (row 22). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-049 — Participation experience and giving display

- **Status:** Owner-approved direction; not implemented.
- **Decision:** Approve prototype version 1796283833-d30e and revisions 6–8 as visual direction for mobile-first participation. The owner then had the prototype [updated with the later decisions](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7380320482) as version 1796305478-2c94. One business may serve both marketplace sides with separate items and offers (OD-006). Lead with verified shelter amounts; clearly label any subordinate unverified pledges.
- **Consequence:** No implied permission change, financial activation, or verified amount without evidence. OD-004 and OD-007 remain gated. Fifth People category delegated to Claude; the updated prototype shows Local Services & Activities, with data mapping pending. Pet photo visibility (owner decision, 2026-12-03): the single profile photo is public; the gallery and other photos stay private unless the Guardian turns on sharing for vets, partners or the general public. Reuse and marketing rights are not granted by viewing; access design and legal upload terms are still required.
- **Evidence:** [Design approval](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7371360837) and [owner decisions](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7371715791).
- **Amended by D-059 (2026-12-30):** pet photos and optional sharing default to on, and pledge states are claimed, redeemed and received (rows 6 and 31). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-050 — Autopatch: small owner-approved fixes outside a full release

- **Status:** Owner-approved 2026-12-10 ([#524](https://github.com/shelterpawtners/LostPaws/issues/524))
- **Decision:** A live, high-risk defect may be fixed on `main` without a full release package. Claude or another owning agent finds, fixes, tests and queues the patch within the limits in Agent Operations ("Autopatch"), then asks the owner for one short yes for that patch and deploys right after it. The rule never stands in for that yes: each autopatch needs the owner's own approval for that one fix. The `autopatch-off` label on #311 turns it off.
- **Reason:** The owner asked for a faster path for small fixes to high-risk problems after the R5.1 logout defect, instead of waiting for the next release.
- **Consequence:** Small frontend fixes reach production in one step with evidence and an undo path. Release acceptance (`ACCEPTED_CODE_SHA`) and every other owner gate are unchanged. The first autopatch is #524.

### D-051 — Claim a listing without an account, by emailed link

- **Status:** Owner-requested 2026-12-11 ([#549](https://github.com/shelterpawtners/LostPaws/issues/549)); built on `integration`; the merge needs the owner's yes
- **Decision:** A signed-out person can claim a directory listing with a work email. The email must be the listing's own public email, or a mailbox on the listing's own website domain (the CL-04B rule). Supabase Auth emails a sign-in link; opening it proves the mailbox, signs the person in (a new account is a shelter or business account, never a Guardian one) and submits the claim with a `verified` email check. Every claim made this way waits for a platform administrator. The signed-in claim with a 6-digit code (D-CL-04B, 2026-12-08) stays as it is.
- **Reason:** Shelters were sent to a Guardian account to claim their own page. The owner asked for a claim that needs no account first and uses an emailed unique link.
- **Trade-off against the 2026-12-08 design:** CL-04B chose a code with no links in the email, so the message could not be mistaken for or copied into a phishing template. A link is easier on a phone but trains people to click sign-in links. Mitigations: the link is Supabase Auth's own sign-in email from the verified sending domain, it only signs in (approval still needs an administrator), and the server accepts it for 30 minutes after it is opened. The hosted email template and link lifetime are owner-gated settings.
- **Consequence:** Look-alike domains and "very close" matches are not accepted (see [CL-08](data/CLAIM-EMAIL-LINK-CL-08.md)). People without a matching email sign in or register and send proof, as before.
- **Amended 2026-12-29 (owner, [#549](https://github.com/shelterpawtners/LostPaws/issues/549)):** The same email also carries a 6-digit code. If the link won't open or opens in the wrong browser, the person types the code on the claim screen, which signs them in and finishes the claim through the same server check. Fewer claims should need support. The hosted email templates must include the code before release.

### D-052 — Pet and Guardian data in marketing (after the MVP)

- **Status:** Owner-decided 2026-12-15 ([#607](https://github.com/shelterpawtners/LostPaws/issues/607#issuecomment-7750202609)); future direction, **not part of the MVP and not implemented**.
- **Decision:** Pet data may be used in marketing. Guardian name and contact details may be used in marketing with the Guardian's consent. Other Guardian personal data may not be used.
- **Reason:** Local, pet-relevant offers need pet data and a way to reach the Guardian.
- **Consequence:** Before any such use: update the privacy policy and consent screens, and collect TCPA-compliant prior express written consent for SMS marketing. The clinical-history rule in `AGENTS.md` still applies and changes only in its own owner-approved PR. No collection, sharing or schema change is authorized by this entry.

### D-053 — ShelterCARD is the main name; Passport, PawsPort and Stamp retire from user text

- **Status:** Owner-decided 2026-12-17 ([#610](https://github.com/shelterpawtners/LostPaws/issues/610), decisions D1–D14). Supersedes the PawsPort naming in [#558](https://github.com/shelterpawtners/LostPaws/issues/558) and the 2026-12-11 Stamp entry; D-0xx history is not rewritten. Cross-reference DEC-10.
- **Decision (terms, D1):** **ShelterCARD** is the main name. It holds the pet profile and the Certified Adopted Shelter Pet verification, and is the gateway to exclusive savings for shelter pets and special Guardian offers. All pet owners can use the site and get some offers; buying from a Pawtner with an active pledge helps the local shelter ("Everyone wins"). **Pet profile** is the record inside ShelterCARD; a non-shelter pet can have a profile but no card. **Retired in user text:** Passport, Digital Pet Passport, Pet Passport, PawsPort, petport, Stamp.
- **Decision (identifiers, D2):** Keep every `pawsport_*` table, RPC, column, storage bucket, audit action and migration filename for now. Schedule **one rename-in-place migration** (`ALTER … RENAME`, RPCs, bucket alias, pgTAP; never drop and recreate) as its own packet after the copy and route packets and before customer data grows. Until then, user-visible database error text goes through a client error map.
- **Decision (routes, D3):** `/passport` → `/pet-profile`; `/learn/passport` → `/learn/sheltercard`; `/pets/:id/pawsport` → `/pets/:id/card`. `/sheltercard`, `/pets/:id/book`, `/verify/:code` and `/adopted` are unchanged. Old paths stay as permanent in-app redirects, with Vercel 301s in the next `main` release. The `#passport-evidence` and `#how-pawsport` anchors are aliased.
- **Decision (give-back and lifetime wording, D5, D14):** Until money moves, say "Shop local, help your local shelter. Offers marked Gives back pledge a gift to the shelter, paid by the business, not you." with "Donations coming soon". Give-back stays optional per offer; no "donates with every offer" claim (OD-007 still blocks it). The lifetime promise is allowed only as "Savings for the life of your shelter pet from participating local businesses. Offers vary by business and follow each offer's terms." Bare "for life" stays banned.
- **Decision (card, D6–D13):** The QR code and printed SC code lead to the ShelterCARD pet page (public layer plus signed-in Guardian layer; no Guardian details or clinical history in public). The Guardian's full name appears on the physical card back only. White "CARD" uses a deeper violet token for 7:1. One punch is one redeemed ShelterCARD offer, 10 per card, every 5th violet, no milestone reward until approved with a partner. The Royal Oak shelter logo is stored in the repo and shown only as factual "Adopted from", never as a partnership. City and downtown pages are invitation pages with no partnership claims or City/DDA logos until a written agreement. A privacy notice update is material.
- **Reason:** One name for the product removes the Passport/PawsPort/Stamp split. Keeping database names avoids RLS and migration-replay risk during the copy change.
- **Consequence:** `scripts/check-retired-terms.mjs` (`npm run terms:check`, part of `npm run check`) fails when a retired term appears in `src/**` user text beyond the per-file baseline in `scripts/retired-terms-baseline.json`; later copy packets lower the baseline with `npm run terms:update`. Product docs use ShelterCARD and pet profile going forward; older passages that still say Passport mean the pet profile.
- **Amended 2026-12-31 (owner, in chat):** the gold certification logo is the **Certified Adopted Shelter Pet Seal (CASPS)**, spelled out where it first appears on a page. **Stamp** is allowed again for one thing: an offer in the ShelterCARD rewards offer book, once claimed or sent by a business partner's direct marketing.
- **Amended by D-059 (2026-12-30):** new give-back and lifetime wording (rows 29 and 30). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-054 — Every account is free; shelter-pet benefits follow the pet

- **Status:** Owner-decided 2026-12-29 in chat, recorded on [#582](https://github.com/shelterpawtners/LostPaws/issues/582). Supersedes the 2026-12-24 Guardian membership price direction (365 free days, then $19.99 a year or $100 for life) and resolves the `last_verified_pet_left` question parked as CLAUDE-30 on [#355](https://github.com/shelterpawtners/LostPaws/issues/355). Not implemented.
- **Decision (accounts):** Every account is free today. Guardians are always free with no cost. Partners are free for now and pay only a transaction fee and a donation pledge. Vets and shelters are free. An account is paid only if a monthly or annual fee to register as a partner and make offers is turned on, perhaps in year 2 or 3 after launch.
- **Decision (benefits):** Standard pet versus shelter pet makes the difference: a verified shelter pet unlocks the deeper, exclusive ShelterCARD discounts. After the last verified shelter pet is rehomed, the Guardian keeps shelter-pet benefits for 90 days; after the pet's death, for 12 months. The account stays free. The window counts from the date of the rehoming or death, not the day it is recorded, and claims made inside it stay valid.
- **Decision (co-Guardians):** A co-Guardian of a verified shelter pet gets its shelter-pet benefits while the co-Guardian link is active. Each offer's own limits still apply.
- **Decision (paid add-ons for partners):** After a partner signs up, guide them to make an offer. Once the offer is live, show them how to put it in front of all local pet Guardians as a Premium sponsor: a $50 fee for 30 days of spotlighting that offer. Non-pet corporate companies can sponsor without any offer and set a budget that matches other donations to shelters per transaction.
- **Reason:** The founder clarified that the paid Guardian membership was never the model; ShelterCARD eligibility, not an account fee, separates Guardians.
- **Consequence:** `docs/data/MEMBERSHIP-ENTITLEMENT-CONTRACT.md` records the change; the rules code in `src/lib/membership/` still models the paid plan and needs its own packet to match. No billing, sponsorship checkout, price display or public copy is authorized by this entry.

### D-055 — When a Pawtner's pledge budget runs out, the offer pauses

- **Status:** Owner-decided 2026-12-29 in chat, recorded on [#583](https://github.com/shelterpawtners/LostPaws/issues/583). Resolves the `sellerCapShortfall` policy parked as CLAUDE-31 on [#355](https://github.com/shelterpawtners/LostPaws/issues/355). The in-store part is built on `integration` (GB-4, #607) with pledges switched off; the refill and the Guardian button are not.
- **Decision:** Every offer carries a pledge to a shelter. The Pawtner gets a warning when 80% of the offer's monthly pledge budget is used. When the remaining budget cannot cover a full pledge, the offer shows a red flag that it is out of pledge budget and that donations to shelters are on hold, and the offer stops until the Pawtner adds a new pledge budget. No partial pledge is ever taken. Guardians get a button to ask the Pawtner to refill the budget so the offer can come back.
- **Reason:** Each offer should keep showing that it has a pledge and a donation; when funds run out, that is called out and the offer stops rather than selling without the pledge.
- **Open before build:** The founder described refilling as payment sent to ShelterPawtners. Holding prepaid pledge money for shelters raises the custody, money-transmission and charitable-solicitation questions in the Royal Oak launch decision record, so the refill payment path needs counsel and CPA review first. The Guardian button's form (a message the Guardian sends, or a notice the platform sends, and how often) is a design detail still to settle.
- **Consequence:** `docs/data/MOCK-CHECKOUT-CONTRACT.md` records the policy. The mock checkout in `src/lib/commerce/` still requires `sellerCapShortfall: "unresolved"` and needs its own packet. No payment, refill, collection or public copy is authorized by this entry.
- **Amended by D-059 (2026-12-30):** add email and in-app alerts when the pledge budget runs low or out (row 9). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-056 — Checkout money: fees, partial refunds, refunds after a pledge is paid, and tax

- **Status:** Owner-decided 2026-12-29 in chat, recorded on [#583](https://github.com/shelterpawtners/LostPaws/issues/583). Resolves the remaining checkout policies parked as CLAUDE-31 on [#355](https://github.com/shelterpawtners/LostPaws/issues/355) (`nonrecoverableFeeBearer`, `partialRefundProration`, `refundVestingAfterRemittance`, `taxActor`). The paid-pledge rule is built on `integration` for in-store pledges (GB-4, #607), switched off; the rest is not.
- **Decision (lost card fees):** The Pawtner pays card fees that are not returned when a sale is refunded or a dispute is lost, as it would at its own register.
- **Decision (partial refunds):** When only part of a sale is refunded, the $1 pledge and the $1 platform fee stay whole. Only a full refund cancels them. This matches D-055: no partial pledges.
- **Decision (refund after the pledge is paid):** If a sale is fully refunded after its pledge has already been paid to the shelter, the shelter keeps it and the Pawtner bears that pledge. A shelter is never asked to return a pledge.
- **Decision (tax):** Each Pawtner collects and files its own sales tax as the seller, and checkout is designed so the Pawtner stays the seller. A CPA must confirm this before any checkout is built, because the Michigan Treasury guidance cited in the Royal Oak launch decision record shows that taking the payment can change who must collect tax.
- **Consequence:** `docs/data/MOCK-CHECKOUT-CONTRACT.md` records the policies. The mock checkout in `src/lib/commerce/` still requires each policy as `"unresolved"` and needs its own packet. The receipt and tax treatment of a kept pledge, and the tax role, need CPA review first. No payment, collection or public copy is authorized by this entry.
- **Amended by D-059 (2026-12-30):** the sales tax position needs research and CPA review (row 8). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-057 — Revoked or expired verification, and a lost card dispute

- **Status:** Owner-decided 2026-12-29 in chat, recorded on [#582](https://github.com/shelterpawtners/LostPaws/issues/582) and [#583](https://github.com/shelterpawtners/LostPaws/issues/583). Resolves the two items left PARKED by [#766](https://github.com/shelterpawtners/LostPaws/issues/766). Built on `integration`.
- **Decision (verification):** When a pet's shelter verification is revoked, shelter-pet benefits end with no grace window, because the verification was never valid. When a verification expires, the account keeps shelter-pet benefits for 90 days from the expiry date, the same window as a rehoming.
- **Decision (lost dispute):** When a Pawtner loses a card dispute on a sale, the pledge and the platform fee are handled as for a full refund (D-056): whatever is not yet remitted is cancelled, and a pledge already paid stays with the shelter and is borne by the Pawtner.
- **Consequence:** `src/lib/membership/` and `src/lib/commerce/` follow this. A dispute lost for less than the whole order is handled as a partial refund, so the pledge and fee stay whole; that reading is noted in `docs/data/MOCK-CHECKOUT-CONTRACT.md`. No payment, collection or public copy is authorized by this entry.
- **Amended by D-059 (2026-12-30):** false proof stops unused claims; the card-dispute rule is dropped (row 27). See [D-059](#d-059--owner-rules-review-of-2026-12-30).

### D-058 — Businesses go live by accepting the terms; only flagged offers wait

- **Status:** Direction owner-decided 2026-12-29 on [#607](https://github.com/shelterpawtners/LostPaws/issues/607#issuecomment-8194432666); the readings marked _Assumed_ are Claude's, logged on [#355](https://github.com/shelterpawtners/LostPaws/issues/355), and the owner may correct them. Built on `integration`.
- **Decision (approval):** A new business goes live when one of its owners accepts the current published business terms. No founder step is needed. Shelters and rescues still wait for the founder.
- **Decision (terms):** Terms are versioned, and each acceptance records who accepted, when and which version. Only a clearly marked draft ships, and a draft cannot be accepted, so no business is approved automatically in production until the owner approves real terms ([#750](https://github.com/shelterpawtners/LostPaws/issues/750) OWN-09) and that version is published.
- **Decision (offers):** Every offer is checked against written rules when it is published. No outside AI service is used.
- **Assumed (flagged offers):** Only an offer the check flags waits for the founder. The rest go live at once.
- **Assumed (limits):** A reward over 75% off or over $500 is flagged.
- **Assumed (suspension):** When a business is suspended, codes already claimed stop working at the counter until it is reinstated.
- **Assumed (linked accounts):** A business waits for the founder after acceptance when one of its owners, its creator or the person accepting is linked to another suspended or rejected organization.
- **Assumed (exceptions):** The founder may approve a waiting business that has not accepted the terms, with a reason. The record shows whether terms were accepted.
- **Assumed (existing businesses):** Businesses already live stay live and are not asked to accept.
- **Consequence:** `/administration` gains an "Organizations and offers" section for waiting shelters, held offers, suspension, staff removal and open support requests. Every founder action needs a reason and is recorded. The client contract is BA-1 in `docs/engineering/INTERFACES.md`. This entry approves no legal text.
- **Amended by D-059 (2026-12-30):** 30-day reversal, no founder override, broader linked-business match and terms re-signing (rows 10 and 17 to 19). See [D-059](#d-059--owner-rules-review-of-2026-12-30). The owner approved the interim business terms and they were published on the live database before a company was formed, a change from the 2026-12-29 position.

### D-059 — Owner rules review of 2026-12-30

- **Status:** Owner-decided 2026-12-30 in the sheet "Shelter Pawtners rules review - 2026-12-30" (row numbers below) and in chat the same day. Where the two differ, the chat decision applies. **Built** means it is in the `integration` code or already in force; **Not built** means decided only. This entry approves no legal text, payment, collection or release.

**Savings, sorting and sponsors**

- Savings amounts and totals may be shown from the value the business states, labeled estimated, for used offers only, with reversed redemptions removed. A dollar offer shows dollars. A percent offer with no price shows the percent only. (Row 1.) _Decided, not built._
- Every offer states a current standard price (chat; row 1). _Built for new and edited offers; an offer already published gets one at its next edit._
- While creating an offer the business sees the breakdown: Guardian price and saving, pledge, $1 platform fee and what the business keeps. (Row 1.) _Built._ Payment processing fees are added once a provider is chosen; if a bigger pledge raises ranking, the page says so. _Decided, not built._
- Sorting and filters for offers, including value and title or business A–Z and Z–A. (Row 2.) _Built._ Distance from the Guardian's ZIP code. _Decided, not built._
- Paid placement stays labeled "Sponsored". Sponsor billing is the first priority after the MVP. (Rows 3 and 26.) Billing: _Decided, not built._

**Money, pledges and tax**

- No money moves before launch. After launch, a third-party provider is intended to collect online payments; in-store redemptions continue with a report and a request for the shelter donation. Nothing is built for a provider until one is chosen. (Rows 4 and 11.) No money movement: _Built._ Provider: _Decided, not built._
- Plan all three checkouts before launch: the Shelter Pawtners store (with a built-in donation from each sale), the Shelter Saver checkout (offers, pledge and fee) and in-store redemption. Prefer a ready-made checkout. No code or provider sign-up until the owner picks. (Row 7.) _Decided, not built._
- Every offer carries a pledge. The pledge goes to the shelter on the pet's ShelterCARD first; the business's chosen shelter applies only when the card has none; if there is neither, the Guardian is asked to pick (chat; row 6). _Built, switched off ([D-062](#d-062--pledges-are-part-of-the-mvp-and-every-offer-needs-one))._
- Show three states: claimed (nothing pledged yet), redeemed (pledge owed) and received by the shelter. (Row 6.) _Decided, not built._
- The shelter pet price is shown first and the standard pet price second. (Row 6.) _Built._
- Interim business terms are published only after the owner approves the exact text (chat). The owner approved them on 2026-12-30 and they were published on the live database, so businesses can accept them and go live. Interim user terms are owner-approved in [#795](https://github.com/shelterpawtners/LostPaws/pull/795) to `main`, not yet merged. Pledges stay off until a recipient agrees in writing (chat; row 5). No tax-deductible claims; tax-benefit statements wait for a CPA. Pledges off and business terms published: _Built._ User terms: _Decided, not built._
- The business is warned at 80% of its monthly pledge budget and the offer pauses when a full pledge no longer fits. _Built in the app._ In-app alerts when the budget runs low or out: _Built on `integration`._ Email alerts: _Decided, not built._ (Row 9.)
- Michigan sales tax is researched as soon as possible. The D-056 position that each business collects and files its own tax needs CPA review before the platform takes any payment, because a marketplace that processes sales may have to collect it. No tax engine is chosen. (Row 8.) _Decided, not built._ Partial refunds keep the $1 pledge and $1 fee; a paid pledge stays with the shelter (row 8). _Built for in-store pledges, switched off._
- A business can reverse a redemption within 30 days of it, replacing the "5th of the next month" rule. A billed month shows a credit, a pledge already sent stays with the shelter, and refund processing fees are the business's cost. (Row 10.) _Decided, not built._
- An unanswered redemption report counts after 7 days if the signed agreement says so, warns at 30 days and suspends the business at 45, while in-store collection lasts. (Row 11.) _Decided, not built._ The suspension part and the schedule are replaced by [D-060](#d-060--late-monthly-reports-and-returns-a-shelter-starts).

**Offers and business approval**

- Joining and posting are free. The fee and pledge are per redemption, from the first one. (Rows 12 and 26.) Free joining and posting: _Built._ Recording the fee owed per redemption, with a credit on reversal and an administrator monthly report (`private.company_fee_entries`, `company_fee_report`): _Built on `integration`, not released._ Invoicing and collecting fees: _Decided, not built._
- A business goes live by accepting published terms, with no founder step, and the founder has a list of new partners and offers. (Row 13.) _Built._
- Offers the automatic check flags wait for the founder, including rewards over 75% off or over $500; other offers go live at once. A flagged offer can still be saved. (Rows 14 and 15.) _Built._ Warn the business while it types. _Built on `integration`._
- A suspended business's claimed codes stop working until it is reinstated. _Built._ Message each affected Guardian in the app with the reason, also for budget pauses: _Built on `integration`._ It says that the business is paused, not the administrator's written reason. Email: _Decided, not built._ (Row 16.)
- A new business linked to a suspended or rejected organization is held for review, never auto-rejected. _Built for linked accounts._ Also match the same or similar email and business name. _Decided, not built._ (Row 17.)
- Nobody goes live without accepting the terms; the founder override is removed. A help page and a chat assistant go on the backlog. (Row 18.) _Decided, not built._
- When terms change, show what changed and ask every business to sign again, with 30 days' notice. Live offers keep running; new offers need the new signature. (Row 19.) _Built on `integration` (#607). It applies when a version replaces an earlier one; changing or resuming an offer that was live before does not need the new signature._
- Offer limits and budgets count redemptions, not claims, first come, first served. The business sees claimed, redeemed and remaining, and the claim screen says a claim does not reserve one. (Row 20.) _Built._
- A Guardian's codes stay retrievable (stored encrypted) and "replace code" is removed; old codes get one new code. The business sees a code once it is redeemed. (Row 21.) _Decided, not built._ Only a business account marks an offer redeemed. _Built._
- **Owner, 2026-12-31:** a business marks a claim used only with the customer's code, including from its list of claims. The one-tap mark without a code is removed. _Built, not live until the next release._
- Where an offer covers both, the shelter pet reward is at least double the standard one; shelter-pet-only offers stay allowed. New and edited offers must comply; existing offers get 30 days to update, then pause. (Row 22.) Shelter-pet-only offers and a greater shelter reward: _Built._ The double rule: _Built on `integration`._ The 30 days start when the rule goes live; "pause" means the offer is not listed and gives out no new codes, while codes already given out still work. A reward for everyone above 50% cannot be doubled, so it has to be lower or for shelter pets only.

**Members and verification**

- Every account is free. Shelter-pet benefits last 90 days after the last shelter pet is rehomed or 12 months after its death, and co-Guardians share them. A membership year starts on day one, includes its last day and needs no renewal. (Rows 24 to 26.) Free accounts: _Built._ The benefit windows as membership rules: _Decided, not built._
- Track when a member last signed in and how often, and cover it in the privacy policy. (Row 25.) _Decided, not built._
- Revoked verification ends benefits and expired verification keeps them 90 days. Redeemed offers are never undone, and claimed offers still work when benefits end through rehoming, death or expiry. (Row 27.) _Built._ If proof is revoked as false, unused claims stop. _Decided, not built._ The card-dispute rule is dropped; the payment company's terms will settle disputes when payments go online. _Decided, not built._

**Words**

- ShelterCARD stays the name. (Row 28.) _Built._ Its offers are called the "Offer Rewards Book". _Decided, not built._ Business accounts are called "Pawtners". _Built._
- "Exclusive Shelter Pet Rewards, each with a shelter pledge built in." is used once the business terms include the exclusivity line. (Row 23.) _Decided, not built._
- "Every redeemed offer includes a shelter pledge, paid by the business.", used once pledges are on. An attorney checks before "donation" is used this way. (Rows 5 and 29.) _Decided, not built._
- "ShelterCARD unlocks Savings for the life of your shelter pet from participating local businesses.", with "Offer terms apply" nearby. (Row 30.) _Decided, not built._

**Privacy**

- All optional sharing is on by default and can be turned off. Basic pet details and the Guardian's name, email and user ID cannot be turned off (chat; rows 31 and 32). _Decided, not built._
- Pet photos are public with a notice at upload and a privacy switch. Guardians with photos already uploaded are told first and have 14 days to switch off. Medical files are never public and are shared with vets and partners providing a service. Turning sharing off explains that offers become less personal. (Row 31.) _Decided, not built._
- The wording is "We protect your information", not "we never sell" (chat). No third-party advertising tracking; users are 18 or older and in the United States. (Row 32.) Wording and settings: _Decided, not built._ No ad tracking: _Built._

**Company and product**

- No page claims an LLC exists until it is formed, expected within weeks. (Row 33.) _Built._
- Vet and medical records stay database groundwork only; integrations come later. (Row 34.) _Built._
- One Shelter Saver marketplace holds pet and people offers with a toggle. _Built._ Suggested labels "For your pet" and "For Human Guardians". RAVE Shelter events and music become a separate later project, while sign-ups and offers stay open. (Row 35.) _Decided, not built._ The store takes requests only, with no live checkout. _Built._
- Michigan first, sign-up open from other states, with "Michigan in 2027, expanding in 2028. Sign up now." (Row 36.) Open sign-up: _Built._ The line: _Decided, not built._

**How we work**

- Live releases and live database changes need the owner's yes each time; a yes in chat to the agent doing the release counts. (Row 37.) _Built._
- Until the MVP acceptance pass, test only what changed; required GitHub checks stay on. (Row 38.) _Built._
- Claude may use Codex only after the owner approves its plan for that batch of work, one approval per batch. (Row 39.) _Built (`AGENTS.md`)._

**Open, not decided**

- Which partners receive a Guardian's name and email. Recommendation: only those whose offers the Guardian claims or uses.
- Adding four sales tax rules to the business terms, after CPA review.

- **Reason:** The owner reviewed the rules in force row by row.
- **Consequence:** Each "Not built" item needs its own packet. Privacy changes need an updated privacy policy and attorney review before release. [Owner-approved MVP policy](legal/OWNER-APPROVED-MVP-POLICY-DECISIONS.md) item 11 is updated for estimated savings.

---

### D-060 — Late monthly reports, and returns a shelter starts

- **Status:** Owner-decided 2026-12-31 in chat; the reading marked _Assumed_ is Claude's and the owner may correct it. Built on `integration`, not released. This entry approves no legal text, fee, payment or release.
- **Decision (late reports):** A late monthly redemption report no longer suspends a business, and its offers keep running. The owner intends a late fee instead. It needs an amount and published terms first, so nothing stores, calculates, shows or charges one. This replaces the suspension in D-059 row 11. An administrator can still suspend a business for other reasons.
- **Decision (schedule):** Day 0 is the 1st of the following month. Due notice on day 0, reminder on day 7, late warning on day 14, final reminder on day 21, officially late from day 30, a notice on day 37 that the late payment notice is coming, and the official late payment notice on day 46. Each is recorded as due. Nothing sends them, and any fee wording is a placeholder.
- **Decision (returns):** When a shelter starts a return, the Guardian agrees first. If the Guardian does not answer, an administrator approves it with a note. The shelter still confirms that it has the pet.
- **Assumed (time to answer):** The Guardian has seven days before an administrator can decide. The administrator can also refuse, with a note.
- **Implemented in:** migrations `20270103200000` and `20270103210000`, and `docs/engineering/INTERFACES.md`.

### D-061 — Hero Pawtner pledge and launch pledge wording

- **Status:** Owner-decided 2026-12-31 in chat; the reading marked _Assumed_ was shown to the owner in the approved draft. Built on `integration`, not released.
- **Decision:** Signing up and making offers is free. Each offer has a donation pledge built into the transaction. A Hero Pawtner pledges $5 or 5% of the sale, whichever is more. This replaces the earlier optional 5% of eligible participating sales.
- **Assumed:** The Hero pledge applies to each redeemed offer and the 5% is of what the Guardian pays.
- **Release condition:** Public wording is written for launch. Do not release it until pledges are on, the offer breakdown shows who receives each amount and how tax is handled, and an attorney has checked "donation".
- **Amended by D-062 (2026-12-31):** the offer form and the database now set and check a Hero pledge, on the typical sale the business enters. Hero recognition is still not awarded automatically.

### D-062 — Pledges are part of the MVP, and every offer needs one

- **Status:** Owner-decided 2026-12-31 in chat; the readings marked _Assumed_ are Claude's and the owner may correct them. Built on `integration`, switched off, not released. This entry approves no legal text, payment, collection, live change or release.
- **Decision:** The shelter pledge is part of the MVP from the start, so no business is told later that it has to give. It builds the pledge and recipient order in [D-059](#d-059--owner-rules-review-of-2026-12-30) (row 6) and replaces the optional pledge in OD-007 and in [D-054](#d-054--every-account-is-free-shelter-pet-benefits-follow-the-pet).
- **Rule:** Once pledges are on, an offer cannot go live, resume or give out codes without a pledge of at least $1 for each use. The database refuses it, not only the form.
- **Hero:** $5 or 5% of the typical sale, whichever is more. Example: a $60 sale pledges $5.00, and a $150 sale pledges $7.50.
- **Who receives it:** the shelter on the pet's ShelterCARD, then the business's chosen shelter, then the shelter the Guardian picks. The Guardian picks once, before getting a code, and can change it.
- **Assumed (percentages):** A percentage is taken of the typical sale the business enters once. The counter does not record what each Guardian paid, so the pledge does not follow each receipt as [D-061](#d-061--hero-pawtner-pledge-and-launch-pledge-wording) assumed.
- **Assumed (existing offers):** An offer already live without a pledge is hidden and gives out no new codes from the moment pledges are switched on, until the business adds one. Codes already given out still work and owe no pledge. Demo offers are exempt.
- **Assumed (ending a pledge):** Ending a pledge hides the offer. Codes given out under it keep it.
- **Implemented in:** migration `20270103700000` and `docs/engineering/INTERFACES.md`.

## Autonomous agent decisions (AD-)

This is the review list for meaningful decisions an agent (originally Codex) made without asking Jim first. It allows each choice to be validated, questioned, changed, or traced later. User-approved requirements remain authoritative in their normal project documents.

### AD-001 — Keep Google sign-in disabled until configured

- **Date:** 2026-09-06
- **Status:** Active
- **Impact:** Medium
- **Decision:** Show Google sign-in as coming soon instead of starting a provider flow that cannot complete.
- **Why:** Provider credentials and approved redirect URLs are not configured.
- **Alternatives:** Hide Google entirely; allow the button to fail.
- **Consequences:** Email authentication remains the working MVP path. Google can be enabled through configuration without redesigning the screens.
- **Implemented in:** Registration and login.

### AD-002 — Treat the active role as interface context

- **Date:** 2026-09-06
- **Status:** Active
- **Impact:** High
- **Decision:** Store the selected participant role as an interface preference while enforcing permissions through database records and row-level security.
- **Why:** One person may participate in multiple roles, but changing a menu selection must never grant access.
- **Alternatives:** Put the active role in the authentication token; require separate accounts.
- **Consequences:** Role switching is simple. Every protected action must still validate identity, membership, guardianship, and permission at the data or server layer.
- **Implemented in:** Participant dashboard and authentication architecture.

### AD-003 — Protect dashboard and onboarding routes

- **Date:** 2026-09-06
- **Status:** Active
- **Impact:** High
- **Decision:** Redirect anonymous visitors from dashboard, pet setup, and organization onboarding to sign-in.
- **Why:** These pages create or expose account-linked information.
- **Alternatives:** Allow anonymous completion and require sign-in only at submission.
- **Consequences:** Private workflows require authentication. Public landing pages and marketplace previews remain accessible.
- **Implemented in:** Frontend routing and session handling.

### AD-004 — Use a private hosted preview before public deployment

- **Date:** 2026-09-06
- **Status:** Active
- **Impact:** Medium
- **Decision:** Publish development milestones privately while leaving `shelterpawtners.com` and DNS unchanged.
- **Why:** This supports realistic review without treating development as production.
- **Alternatives:** Local review only; immediate public replacement.
- **Consequences:** Production infrastructure, public access, and DNS remain separate approval gates.
- **Implemented in:** Hosting and release process.

### AD-005 — Lock the private audit store from browser roles

- **Date:** 2026-09-06
- **Status:** Active (explicitly approved by Jim)
- **Impact:** High
- **Decision:** Enable row-level security on `private.audit_events`, define no browser-facing policies, and revoke DML privileges from `anon` and `authenticated`.
- **Why:** Audit history is security evidence and must not be readable or mutable through the browser-facing Data API. RLS is retained as defense in depth even though the `private` schema is not exposed.
- **Alternatives:** Rely only on the private schema and grants; add a client-readable audit policy.
- **Consequences:** Only trusted backend or database-owner paths can write audit records. Any future audit viewer must use a narrowly scoped server-side endpoint rather than direct client table access.
- **Implemented in:** `shelterpawtners-dev` migration `lock_private_audit_events_rls` and the foundational repository migration. Both existing development profiles were preserved unchanged.

---

## Entry templates

### New OD- entry

```markdown
### OD-XXX — <short title>

Status: PROVISIONAL | BLOCKING | RESOLVED
Category: UX | PRODUCT | SECURITY | PRIVACY | LEGAL | FINANCIAL | PRODUCTION | OTHER
Introduced by: <agent>
Date: YYYY-MM-DD
Review by: <milestone/checkpoint if applicable>

Question:
<What ultimately needs product-owner preference/approval?>

Provisional assumption:
<What the agent used to keep moving, or N/A if BLOCKING?>

Why safe to defer:
<Why this is reversible / isolated, or why it must block?>

Affected areas:
<files/features/tests>

Resolution:
<PENDING or final decision + reference>
```

### New D- entry

```markdown
### D-XXX — Decision title

- **Status:** Active
- **Decision:** What was chosen.
- **Reason:** Evidence and reasoning.
- **Consequence:** Benefits, limitations, cost, risk, and future changes.
```

### New AD- entry

```markdown
### AD-XXX — Decision title

- **Date:** YYYY-MM-DD
- **Status:** Active
- **Impact:** Low, Medium, or High
- **Decision:** What was chosen.
- **Why:** Evidence and reasoning.
- **Alternatives:** Other reasonable choices.
- **Consequences:** Benefits, limitations, cost, risk, and future changes.
- **Implemented in:** Relevant feature, file, migration, or workflow.
```
