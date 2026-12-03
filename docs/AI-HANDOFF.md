# AI Handoff — legacy compatibility adapter

> Canonical machine-readable release state is now
> [`docs/engineering/AI-RELEASE-STATE.md`](engineering/AI-RELEASE-STATE.md).
> This retained path preserves the same required fields for inbound compatibility;
> it is not the human live-status authority.

STATUS: BLOCKED
CURRENT_PHASE: Post-restart reconciliation (Issue #325); launch stabilization acceptance (#273/#283/#310) pending
CURRENT_CHECKPOINT: Status reconciled 2026-12-02 against main 1354f785e1f76b18f58e356221d478155d0608e4; release acceptance is blocked. Owner-authorized packets are tracked in Issues and do not open the release gate. COMPLETED (merge or local evidence, not release acceptance): security fix #331 with advisory published (#325); AI governance #324 (#326); product regression fixes #335 (#327); project skills #337 and primary checkout sync (#336); owner-accepted local synthetic QA baseline (#330, local only). ACCEPTED: none for release -- #273 hosted chain, #283 hosted acceptance and owner phone review of #310 remain open. REVIEWED: Codex read-only #318 compatibility review complete under #316; #318 is open, unmerged and conflicting. HOSTED MIGRATION HISTORY: #318 records the persistence-recovery version in hosted history as 20260916091931 (repo file 20260916090000); 20260916135500 (#300) is reported applied by name with no hosted version recorded; reconcile privately before any apply and never replay historical migrations. HISTORICAL: the 2026-11-26 read-only checkpoint on #326 verified production at 126d05278eecc2329952871152b6c8b0fba7fa6c; it is not current deployment evidence.
NEXT_CHECKPOINT: Owner decided 2026-12-02 to rerun the #283 offer path on current main as part of hosted acceptance. Owner approvals needed: one read-only hosted metadata pass for #316 before any #318 integration or hosted apply; a real authorized vendor account for the #283 rerun; and an isolated QA target for authenticated #273/#283 and the #310 phone check (synthetic records only in isolated QA). Establish hosted backup and restore before real customer data grows and finish the safety prerequisites tracked on #336. Production verification, hosted application and release approvals remain separate. Set no acceptance SHA from public smoke, local QA or documentation evidence. Set STATUS=READY_FOR_ACCEPTANCE, OWNER_DECISION_REQUIRED=NO, SAFE_TO_CONTINUE=YES only when the owner authorizes resumption on a GitHub Issue. The .github/agent-ops UAT queue is historical. Recover authorized work from the exact Issue and approval.
OWNER_DECISION_REQUIRED: YES
SAFE_TO_CONTINUE: NO
ACCEPTED_CODE_SHA: NONE
ACCEPTANCE_RUNTIME: OWNER_UAT_2026_09_15
ACCEPTANCE_DEPLOYED_SHA: NONE

## Retained historical record

The dated detail below is historical evidence only. It is not a current
instruction, release state, or live-status authority.

Owner has also authorized Claude Code to merge PRs going forward without asking each time (2026-09-12), superseding the earlier merge-approval-per-PR default for this agent.

## Track 1 status — 2026-09-12

Branch: `feature/mobile-rave-lostpaws-claude`. Agent: Claude Code (sole active coding agent this sprint).

Implemented:

- RAVE Shelter renamed from "Rescue and Adoption Vendor Ecosystem" to **Rewarding Adoption with Vendor Exclusives**, with the tagline **"Rave with purpose. Shop with impact."** made prominent on `/rave`, `/lostpaws`, `/rave-vendors`, and home.
- LostPaws corrected from a generic, reusable "music-community activation" (Issue #100/#125 framing, still present in the shipped copy despite being marked accepted) to a RAVE Shelter initiative reserved specifically for the Lost Lands / Excision festival family, in `RaveShelterMission.tsx`, `LostPawsActivation.tsx`, and home.
- Soft-launch demand messaging ("right now, we need you to sign up and show demand...") added to the `/rave`, `/lostpaws`, and `/rave-vendors` heroes.
- Updated the authoritative brand/content docs that still stated the old acronym/hierarchy (`BRAND-DESIGN-SYSTEM.md`, `CONTENT-STANDARDS.md`, `FESTIVAL-MVP-AND-VERIFICATION.md`, `PRODUCT-VISION.md`, `LOSTPAWS-RAVE-LANDING-DIRECTION.md`) so a future agent reading them won't reintroduce the superseded framing; marked `RAVE-SHELTER-LOSTPAWS-MISSION.md` superseded.
- Non-affiliation language preserved verbatim; no schema/migration changes; no founding-business-promise wording added (owner has not finalized that commercial language yet, per `docs/product/OWNER-DECISIONS-NEXT-SPRINT.md`).

Not done / explicitly deferred:

- Founding-business free-account-before-2027 message — waiting on final commercial wording confirmation.
- Track 3 (Hero Vendor, Learn/FAQ, savings calculator) — not started, by design.

Tests run: `npm run typecheck`, `npm run build`, `npm test` (23 passed), `npx playwright test e2e/issue-125-rave-lostpaws-mobile.spec.ts` (9 passed, including mobile overflow at 320–768px on `/`, `/rave`, `/lostpaws`, and ≥44px touch targets) — all green.

Also fixed `.github/workflows/github-pages-mvp-acceptance.yml`'s `public-release-matrix` job, which asserted the old "A RAVE Shelter activation" / "Bring the mission into the music community." / "Explore the LostPaws activation" copy this PR replaced; updated its assertions to match and confirmed the full PR #130 check suite is green (Persona QA Gate, Hosted QA Gate, Database QA Gate, CodeQL, public-release-matrix, etc.).

Ran a live visual pass: built `dist/`, served it with `vite preview`, and screenshotted `/`, `/rave`, `/lostpaws`, and `/rave-vendors` at 390px width with Playwright. Copy, layout, and CTAs render correctly with no overflow. One finding, not fixed (approved brand asset, out of scope per the execution plan's "do not redraw logos" rule): `public/brand/rave-shelter-logo-static-v2.png` (used on `/rave`, `/lostpaws`, and reused as `rave-shelter-logo-animated-v2.gif` on `/rave-vendors`) has the superseded tagline **"Deals for ravers. Support for shelter pets."** baked into the image pixels, next to text that now correctly says "Rave with purpose. Shop with impact." Whoever owns brand assets should regenerate this logo lockup with the new tagline; recorded here rather than worked around.

## Owner resume — 2026-09-12

The owner reviewed the plan under `docs/product/` and lifted the pause below. Current operating rules for this sprint:

- **Claude Code is the only active coding agent.** Codex is paused/out of scope for now; do not create or delegate Codex sessions until the owner explicitly re-authorizes Codex.
- Work **Track 1 first, then Track 2**, sequentially, not in parallel — Track 1 must merge and be verified live before Track 2 starts, since both tracks touch the same RAVE/LostPaws presentation components.
- **Doc creation is capped.** Update `docs/AI-HANDOFF.md`, `docs/CURRENT-WORK.md`, and the existing `docs/product/` files rather than creating new planning documents. Do not add another `docs/product/*.md` file without an explicit owner request.
- **Branch policy: fewer, longer-lived branches.** Reuse `feature/mobile-rave-lostpaws-claude` for the full Track 1 scope rather than opening a new branch per sub-task. Do not create a new branch for Track 2 until Track 1 has merged; when Track 2 starts, prefer continuing on one Track 2 branch rather than spawning several.
- Reduce duplicated/redundant QA: do not add new parallel QA workflows or test suites that overlap existing Persona QA / Hosted QA / CI coverage; extend existing suites instead.
- Automate routine execution; work around non-blocking obstacles and keep making progress on other in-scope Track 1 items rather than stopping to ask, but still respect the guardrails below (financial/legal claims, production config, secrets).

## Track 3 and site/design work — 2026-09-12

Same branch and PR as Track 2 (`feature/dual-marketplace-events`, PR #131), continued after the owner authorized working through blockers autonomously.

Track 3 delivered:

- One data-driven Learn/Help system (`src/lib/learn-content.ts` rendered through `LearnHub`, `LearnArticlePage`, `FaqPage`) covering the Passport, both marketplaces, vendors, shelters, events, savings, and where support goes — rather than seven separate page architectures.
- `/hero-vendor`: the Hero Vendor program with the 5%+ commitment, standard-vs-Hero benefits, and an explicit "what is not settled yet" section naming the eligible-sales basis, recipient eligibility, money movement, and reporting as undefined.
- `/learn/savings-explorer`: month, year, and multi-year projections computed **only** from figures the visitor enters, with a low/base/high band. It starts empty by design, because publishing an unresearched average would be inventing a statistic, and an e2e test guards that nothing appears before input.
- Explainer tiles use the existing lucide line icons; no emoji pseudo-icons existed to remove.

Site review (`docs/SITE-REVIEW-2026-09-12.md`) audited 25 public routes at two viewports and fixed four defects: `/directory` overflowed mobile at 938px in a 390px window, every route shared one document title, touch targets ran 17–42px in several places, and `/register` skipped from `h1` to `h3`. `e2e/site-hygiene.spec.ts` now guards all of it.

Design pass, taken after tagging `restore-point-2026-09-12-pre-design`: the RAVE Shelter logo's superseded tagline is corrected in the SVG and the static PNG re-rendered from it; the 1.5 MB animated GIF is replaced by CSS animation inside the SVG that honours `prefers-reduced-motion`; `LostPaws Logo.png` (2.6 MB) and the hero (2.1 MB) are re-encoded to WebP at 209 KB and 164 KB behind `<picture>`, cutting `/lostpaws` from roughly 4.8 MB of artwork to about 370 KB; explainer tiles move to a 3-then-2 grid; and the Learn and Hero Vendor heroes become two-column. `index.html` had no icons or sharing metadata at all, so it gained an SVG favicon with raster fallbacks, a 1200x630 social card, and Open Graph/Twitter tags.

Open items are consolidated in `docs/OPEN-ITEMS-2026-09-12.md`.

## Track 2 status — 2026-09-12

Branch: `feature/dual-marketplace-events` (PR #131). Owner-confirmed design decisions: nullable `events.organization_id`, four participation roles (`attending`/`vending`/`hosting`/`for_hire`), `pet`/`human`/`both` audience values, selector modal built now.

Implemented:

- `public.events` + `public.event_participants` (additive only; no existing table altered), modeled on the existing `offers`/`organization_connections` shapes. RLS mirrors the `offer_read` public-vs-manager boundary, with insert and update as **separate** policies following `organizations.org_edit` — copying `offer_versions_manage`'s `created_by = auth.uid()` with-check would have prevented a co-manager who is not the original creator from editing an event, which is correct for immutable version rows but wrong for a mutable record.
- Participation rows can only be inserted by the _participating_ organization's managers, so an event host cannot list another business as vending without that business acting.
- `supabase/tests/track2_events_foundation.sql`: 16 pgTAP assertions covering the golden path, cross-org write denial, participant impersonation denial, unique/check constraints, and anon visibility gated on publish status.
- **Real audience filtering.** `public_active_offers` never returned or filtered `offers.channel`, so `/marketplace?channel=rave` only re-themed the page and served an identical offer list — the dual marketplace was cosmetic. The RPC now exposes `channel` and accepts an optional `p_channel` filter (`shared` always included), `src/lib/marketplace-audience.ts` maps the URL param to that filter, and `OfferMarketplace` refetches per audience.
- `MarketplaceAudienceModal` (plan section 6) plus a persistent in-page Audience filter row. The older static `.filters` buttons in `main.tsx` remain `display:none` by existing design (OfferMarketplace owns filtering), so nothing was duplicated into a hidden control.
- Rescued `e2e/rave-shelter-mission.spec.ts`, which **no CI workflow ran** (every Playwright call in `.github/workflows` is an explicit allow-list) and had gone stale before this branch. Fixed its assertions, removed a check duplicating `issue-125-rave-lostpaws-mobile.spec.ts`, fixed a pre-existing strict-mode locator ambiguity, and added it to `npm run test:e2e:hosted`.

Deferred, by design:

- Onboarding changes to hide RAVE content from existing pet businesses unless opted in.
- A dedicated `/events` browsing page — schema is ready; presentation is follow-up work.

Tests run: `typecheck`, `build`, `lint`, `npm test` (39 passed), and the credential-free browser suite (46 passed).

**The migrations are verified.** Docker Desktop was installed but not running on this workstation; starting it enabled a real `supabase db reset` plus `supabase test db`, and all 26 pgTAP files and 308 assertions pass against a database built from every migration. Audience filtering was then confirmed end to end — SQL, the anon REST endpoint, and the rendered marketplace all return pet+shared for the Pet view, rave+shared for the RAVE view, and everything unfiltered.

That local run caught two defects CI had also flagged but that reasoning alone had missed: an anon read could reach a `private.can_manage_org` call it cannot execute (fixed by splitting the read policies per role), and two assertions expected an error where row level security silently filters the row (fixed to assert the row is unchanged). **Applying the migrations to any hosted environment is still outstanding and needs the owner.**

## Prior owner pause — 2026-09-12 (superseded)

The owner previously paused autonomous work after Issue #125 / PR #126 acceptance while the `docs/product/` plan was reviewed. That pause is now lifted by the resume above; this section is kept for history only.

At the time of the original pause there were no open pull requests and no queued or in-progress GitHub Actions runs.

## Stable product / hosting state at pause

GitHub `main` is the only release-candidate source of truth.

Accepted product SHA: `bc14a3f6b839f4421781903c41d3c867f4bba848`.

Current production/domain state had already been owner-authorized and completed before this pause:

- `shelterpawtners.com` and `www.shelterpawtners.com` validate on Vercel; apex is canonical;
- Supabase Auth Site URL points to the apex;
- Google OAuth production origin/callback configuration is in place;
- Resend/custom SMTP and `auth.shelterpawtners.com` transactional-email DNS are configured;
- Microsoft 365 human-mail DNS remains intentionally unchanged;
- no additional DNS/custom-domain work is authorized during the pause.

Issue #125 / PR #126 established the current public product direction:

- `/rave` is the evergreen RAVE Shelter / Rescue and Adoption Vendor Ecosystem mission experience;
- `/lostpaws` is the distinct LostPaws music/festival-community activation;
- `/rave-shelter` canonicalizes to `/rave`;
- LostPaws must remain clearly independent from Lost Lands, Excision, and their affiliates;
- approved LostPaws and RAVE Shelter artwork remains locked.

## Remaining launch gates when work resumes

1. Complete one real password-recovery lifecycle with a safe inbox/account.
2. Confirm Google ordinary-browser return to the apex, logout, and re-login continuity.
3. Complete Facebook/Meta Supabase callback + post-callback persona/duplicate-account continuity; keep Facebook publicly disabled until accepted.
4. Verify Microsoft 365 human mailbox send/receive if still outstanding.
5. Decide Support OS runtime path: approved alert destination + managed secrets + reviewed Edge Function/runtime deployment, or explicitly defer runtime.
6. Owner/legal review of draft Privacy, Terms, and Data Deletion language before publication.
7. Final ordinary-browser production smoke on the apex: mobile/direct routes, Guardian dashboard/passport, marketplace, auth/logout, `/rave`, and `/lostpaws`.

## Resume procedure

On explicit owner instruction to resume:

1. read `docs/AI-CONTROLLER.md`, `docs/engineering/AGENT-OPERATIONS.md`, this file, and current GitHub issues;
2. inspect `main`, current deployment/runtime state, and latest CI evidence;
3. do not resurrect historical branches or accepted slices without regression evidence;
4. restart only the smallest required controller/automation, rather than re-enabling every previous automation by default;
5. continue from the remaining launch gates above.

## Guardrails retained during and after pause

Never:

- purchase/upgrade paid services without owner approval;
- make destructive production-data changes;
- alter Microsoft 365 mail DNS;
- decide OD-003 or OD-004;
- weaken tests or RLS;
- expose secrets;
- publish final Terms/Privacy without owner review;
- make additional production web-domain DNS/custom-domain changes without separate owner authorization;
- auto-close/fix support cases solely from AI suggestions;
- bypass privacy/P0/P1 human escalation;
- wholesale-merge historical branches or create another long-lived release/integration branch.

## UAT overnight sprint kickoff — 2026-09-15

Owner directed a move from chat-driven UAT triage to autonomous
Claude + Codex execution against `docs/operations/UAT-OVERNIGHT-OPERATIONS.md`
and `.github/agent-ops/uat-queue.yaml`, converting the 45 items already
collected in Issue #183 into 17 traceable GitHub work-packet issues
(#186-#202). **This explicitly supersedes the 2026-09-12 "Codex is
paused/out of scope" line above** — Codex is re-authorized for this sprint,
working the `owner: codex` items in `uat-queue.yaml` independently, per the
division of responsibility documented in
`docs/operations/UAT-OVERNIGHT-OPERATIONS.md`. Verified before setup: no
GitHub App installation, no repository webhooks, and no Codex-aware GitHub
Actions workflow exist in this repo, so there is no native cross-agent
trigger — GitHub Issues/branches/PRs and the queue YAML are the
coordination bus, polled independently by each agent.

`uat/post-mvp` is retired as an implementation branch (its one pending
commit merged to `main` via PR #185); new UAT-sprint work branches from
`main` per one-short-lived-branch-per-issue policy.
