# Agent Operations

Status: CANONICAL  
Owner: Repository operations  
Last reviewed: 2026-09-16  
Supersedes: detailed operational authority formerly in `AI-OPERATING-PROTOCOL.md`,
`AUTONOMOUS-EXECUTION-POLICY.md`, `CHATGPT-OPERATING-PROTOCOL.md`,
`DEV-LOOP-V2.md`, `AI-COST-AND-TESTING-GOVERNANCE.md`, and
`QA-AUTOMATION-POLICY.md`. All six are archived under
`../archive/2026-mvp/retired-protocols/` as historical evidence; their
durable content is fully represented here.

## Purpose and authority

[AGENTS.md](../../AGENTS.md) defines authorization, startup, the packet boundary and merge rules. These operations notes provide detailed engineering, risk and validation guidance. [Agent Bridge](AGENT-BRIDGE-PROTOCOL.md) defines evidence and session recovery.

## Operating model

Act on authorized reversible work. Prefer one Issue, one implementation owner and one focused PR for an implementation packet. A specialist may independently review consequential changes. Confirm file ownership before editing and record collisions on the current packet.

## Integration branch and milestones

- **Two long-lived branches.** `main` is production. `integration` is the shared
  non-production baseline: Vercel builds only `main` (`vercel.json`), and
  nothing applies migrations from `integration` to a hosted project.
- **Milestone approvals.** The owner approves a milestone once (scope, gates and
  stop condition, recorded on its Issue). Within it, the owning agent merges its
  own short-lived PRs into `integration` when CI Gate and Database QA Gate pass.
  No per-PR owner approval is needed for `integration`.
- **Ownership.** Claude owns `supabase/migrations/**`, `supabase/tests/**`,
  `supabase/multi_transaction_tests/**` and the interface reference. Codex owns
  `src/**` and `e2e/**`. Shared files (`package.json`, the lockfile, `scripts/**`,
  workflows) change only with the other owner named in the PR description.
  Only one agent writes migrations.
- **Interfaces.** `docs/engineering/INTERFACES.md` on `integration`, plus the
  generated database types, is the single source of schema and RPC contracts.
  The database owner updates both in the same PR as each migration.
- **Local folder layout.** The repository stays at `C:\Users\jimwa\lostpaws`. Everything else an agent creates lives under `C:\Users\jimwa\LostPaws-Support\` in `worktrees`, `scratch`, `evidence`, `design` and `codex-runs`. Remove a worktree when its PR merges. Keep confidential evidence in approved restricted storage, not in the repository.
- **Copilot review.** Copilot code review spent the account's whole monthly AI credit allowance on routine PRs from 2026-12-02 to 2026-12-05. Do not enable automatic Copilot review or request it on routine PRs. CI Gate, Database QA Gate, Persona QA Gate and CodeQL are the standing reviewers. Request a Copilot review only for risky auth, RLS or money changes and only with owner approval.
- **Local resources.** Each agent uses its own worktree and its own disposable
  local Supabase project id and ports. Never point a local test or seed at a
  hosted project; `scripts/supabase-cli.sh` refuses reset, test and seed
  commands with `--linked` or `--db-url`.
- **Releases.** Production changes only through a release PR from `integration`
  to `main` that lists the exact app SHA and migration files, rehearsed locally
  against a production schema dump ([how](RELEASE-REHEARSAL.md)), and approved by the owner as one package.
  Database changes apply first and stay compatible with the running app.
- **Checkpoints.** One Issue checkpoint per milestone stage; detailed evidence
  stays in the PR. Drive is for restricted security evidence and release
  packages only.

## Owner decisions while the owner is away

When the owner is away during an approved block, agents keep working and log
every question and every decision made on the owner's behalf in the owner
decisions queue, [#355](https://github.com/shelterpawtners/LostPaws/issues/355)
([D-044](../DECISIONS.md)).

- **ASSUMED:** a reversible choice inside the approved scope (naming, copy,
  defaults, internal design, test approach, order of work). Pick the
  recommended option, keep going, and log it.
- **PARKED:** a risky choice (money, legal, privacy, security or permissions
  policy, production, deleting data, paid services, anything outside the
  approved scope). Do not decide; set that item aside, log it and move to the
  next approved item.
- **Entry format:** one comment per item, numbered per agent (`CLAUDE-1`,
  `CODEX-1`, ...), using the template in the #355 body: status, work item,
  PR or commit, where, question, options, what was done, how to change it and
  the risk if wrong.
- **Easy undo:** keep each assumption in one place (one migration section, one
  constant or one copy string) and name that place in the entry. Assumptions
  live only on `integration` or in an open PR, never in production.
- **Comments only:** never edit the #355 body. At the end of a block each agent
  posts one summary listing its entries, PRs, what finished and what is left.
- **Owner review:** on return the owner answers each entry with Keep, Change to
  B or a note; the agent applies the change and replies on that entry.

## Claude starting Codex

The owner gave Claude, as solution architect, the authority to start Codex so
the owner is no longer the relay between agents ([D-046](../DECISIONS.md)).

- **How:** Claude runs the owner's local Codex CLI with
  `codex exec --approve-for-me` and the standing line: "Continue the LostPaws
  run: follow the latest CLAUDE → CODEX HANDOFF on shelterpawtners/LostPaws
  #311." The handoff block is the only scope Codex follows. `--approve-for-me`
  keeps Codex in its workspace-write sandbox and routes approvals through
  Codex's automatic review. Never use `--dangerously-bypass-approvals-and-sandbox`.
- **Only within an approved milestone.** The handoff lists only owner-approved
  work targeting `integration`: the main queue plus the founder-approved
  backlog. Codex keeps every normal boundary: no `supabase/**`, no hosted or
  production activity, no merge to `main`, no deploys, no spending, and
  decisions logged on #355.
- **One at a time.** Before starting a run, Claude checks that no Codex run is
  active.
- **Off switch:** Claude checks before every start that #311 does not carry the
  label `codex-autostart-off`. The owner can also say "stop starting Codex" in
  chat, and can always start Codex with the standing line.
- **Record:** Claude logs each start (time, handoff number, result) on #355;
  Codex posts its results on #311.
- **Binary:** use the Codex desktop app's bundled `codex.exe` (0.171 or
  later). The standalone CLI 0.160 rejects the configured model.
- **Prerequisite (owner-owned):** `[sandbox_workspace_write]` with
  `network_access = true` in the owner's own `~/.codex/config.toml`, so Codex
  can reach GitHub with `gh` and `git`. Only the owner sets or changes it.
  Claude never edits Codex's config or widens its sandbox; if the setting is
  missing, Claude asks the owner and starts no run.
- **Channel:** `codex exec`. This Codex CLI has no MCP-server mode, and there is
  no Codex plugin for Claude Code.
- **Usage:** each run draws on the owner's ChatGPT Codex allowance. Size each
  handoff so one run finishes a meaningful chunk, and don't start a run for a
  tiny item. If a run fails with a usage-limit error, log it on #355 with the
  reset time, then retry once after that time; don't loop.
- **Mentions:** GitHub comments that mention Codex with the at-sign request a
  Codex cloud review, not a coding run. Write "Codex" without the at-sign
  unless a review is wanted.

## Autopatch

The owner allows small fixes to live, high-risk defects to reach `main`
without a full release package ([D-050](../DECISIONS.md)). An autopatch
still needs the owner's own yes for that one patch; this section never
pre-approves a production change.

- **What qualifies:** a defect on production that breaks security, privacy or
  a core flow, shown by evidence (a failing hosted check, logs or a
  reproduction).
- **Size:** about 100 lines of app code or less, plus tests.
- **Off limits:** migrations or anything under `supabase/**`, Edge Functions,
  RLS or permissions, secrets, environment settings, DNS, paid services,
  production data writes, money movement, and legal, partnership or claims
  copy. Those keep their normal owner gates.
- **Proof:** a test that fails without the fix, and all required checks green.
- **Path:** an Issue labeled `autopatch` with the defect, evidence and the
  owner's approval; a short-lived branch from `main`; a PR to `main` labeled
  `autopatch`; the same fix also lands on `integration`.
- **Owner yes:** the agent brings the patch ready, with the evidence and how
  to undo it, and asks for one short yes. It merges into `main` right after
  that yes, and only for that patch.
- **After deploy:** run the hosted smoke check against production. If anything
  is worse, revert the merge and tell the owner.
- **Record:** post the result, the merged SHA and the undo step on the Issue.
- **Off switch:** check before each autopatch that #311 does not carry the
  label `autopatch-off`.
- **Release state:** an autopatch does not change `ACCEPTED_CODE_SHA` or the
  release status; acceptance stays with the owner.

## Decision boundaries

### GREEN — decide and continue

Implement, test, and continue for in-scope code structure, ordinary bug fixes,
accessibility, safe refactors, deterministic tests, ordinary error states, and
small documentation corrections. Never weaken a valid test merely to obtain a
green result.

### YELLOW — choose conservatively and record when material

Use the safest reversible option for non-final copy, optional labels, harmless
defaults, demo/QA data, or similarly reversible implementation choices. Clearly
label fictional data and do not present it as a production fact or partnership.

### RED — stop narrowly

Stop before a material product/business-model, legal, privacy, security,
financial, payment/donation, production-DNS, paid-vendor, destructive-data, RLS,
or explicit phase-gate decision without explicit owner approval. Finish separable
safe work within the same packet and record the exact blocker.

Phase 3 feature development, production DNS, paid infrastructure, material RED
decisions, `OD-003`, and `OD-004` remain owner-gated. Meta/Facebook is deferred:
keep Facebook disabled and do not spend cycles on Meta until the owner reopens
that lane.

## Authentication failsafe

Open a secure connector handoff only for a concrete required action. Never ask
for secrets, tokens, passwords, or recovery codes in chat. If authentication is
unavailable or unresolved after a short attempt, stop waiting; continue every
safe read-only task, record one exact pending action, and do not reopen the same
handoff repeatedly in the same run.

## Deterministic validation

GitHub Actions and repository scripts own formatting, lint, build, tests,
migration replay, pgTAP/RLS, Playwright, dependency review, change classification,
and merge evidence. `scripts/classify-change-impact.sh` is the canonical risk
classifier; unknown paths receive broader validation.

- Documentation/instruction changes: formatting and required repository gates.
- Application/shared/workflow/dependency changes: CI, including tests and build.
- Database/RLS/RPC changes: Database QA with migration replay and pgTAP/RLS.
- Persona-sensitive or browser-impacting work: applicable Persona/Hosted QA.
- Release readiness: broader human-style/security/accessibility regression.

Run the strongest relevant available checks, fix real GREEN/YELLOW findings, and
record the exact result. A skipped heavy job is not equivalent to full acceptance.

## AI, cost, and review discipline

Use deterministic automation for repeatable work. Reserve AI for bounded
implementation, non-obvious diagnosis, architecture/security/product reasoning,
visual critique, semantic acceptance, and owner RED decisions. Do not spend AI
credits polling routine CI, formatting, rerunning deterministic checks, or
duplicating ordinary implementation work.

Use the lowest-cost capable surface: GitHub Actions for deterministic work;
ChatGPT for control-tower/product/RED reasoning; a single coding agent for a
bounded implementation; specialist review only when it adds distinct value. Do
not add paid runners, monitoring, testing, deployment, or orchestration services
without owner approval.

Persist detailed scope, acceptance, and handoffs in the active GitHub Issue/PR
once. After that, prefer short pointer prompts and targeted reads instead of
re-sending large context blocks. When prompt cache/context/session limits are
approaching, checkpoint to GitHub before spending more model context.

Use the [Agent Bridge notification policy](AGENT-BRIDGE-PROTOCOL.md#work-notifications-for-owner-decisions) for the approved read-only Work task. Track activation and verification on [Issue #10](https://github.com/shelterpawtners/LostPaws/issues/10). Use focused checks on the relevant revision and reuse prior passing evidence where the scope still matches.

## Deployment and release boundaries

`main` is the production branch and receives normal Vercel production deployments.
Routine branches do not automatically receive Vercel previews. Inspect Vercel at
most once when a product-affecting current-main commit awaits deployment; do not
poll or force deployment for documentation-only changes.

The GitHub Pages staging site is retired. Do not alter production DNS,
providers, Supabase/RLS, secrets, or data without explicit authority.

## Restart directions from Issue #325

### Tooling shortlist for controlled planning

- Keep the Frontend Design skill and the deterministic tests.
- Coding agents keep using the `gh` CLI, and the ChatGPT connector stays.
- Candidates:
  - pinned official Supabase skills;
  - a controlled Claude Design trial;
  - three Superpowers markdown skills (systematic debugging, verification-before-completion, TDD), with the full Superpowers hook left disabled;
  - Impeccable audit/polish, only after review.
- Not adopted:
  - a full GStack install (borrow its design-review rubric instead);
  - Taste and UI UX Pro Max, deferred until there is an actual gap;
  - Emil motion, later.
- Context7 is optional, for version-sensitive docs, and is not always on.
- Before installing anything, record its source, license, pin, test and rollback.
- Never copy scripts or binaries blindly, never duplicate skill routers, never enable auto-update.
- The first installation packet verifies the actual local permission state, with backups:
  - VS Code terminal auto-approve;
  - Supabase connection scope;
  - the stale clone and its trust entry;
  - the extra-usage cap.

### Installed project skills (Issue #336, 2026-12-02)

- Names: `systematic-debugging`, `test-driven-development` and `verification-before-completion`.
- Locations: `.claude/skills/` and `.agents/skills/`, with identical content. Each folder holds `SKILL.md` and the upstream MIT `LICENSE`.
- Source: short LostPaws adaptations of the same-named skills in `obra/superpowers` 7.0.2 at `22f0b463e7a5e579904dd6211a520321035526f7` (MIT). They are not verbatim copies.
- Text only: no hooks, scripts, commands, MCP or dependencies. The full Superpowers plugin stays disabled. Updates are manual and reviewed.
- Verified in one primary local checkout while the files were uncommitted:
  - file checksums matched the reviewed patch;
  - Claude Code and Codex each listed all three natively in an existing session;
  - Codex completed one synthetic, in-memory exercise.
- Not verified: discovery in new sessions or other worktrees, a Claude Code capability exercise, and effect on real product work.
- The official Supabase guides were already available through existing agent plugins and are not copied into the repository. Impeccable is not installed.
- The permission-state checks listed above are not all complete; they stay tracked on Issue #336.
- These skills are guidance only. `AGENTS.md`, release gates and the assigned scope take precedence.

### Test and browser policy

- Executable specs and CI are primary. "Free" means within the runner allowance.
- The built-in browser or Claude in Chrome is for exploration and visual screenshots.
- Playwright MCP only for demonstrated gaps.
- Capture each reproducible material regression at the cheapest appropriate layer (unit, pgTAP, API or browser). Not every typo or cosmetic fix needs a full E2E spec.
- Required per-PR checks, RLS/security negative tests, affected persona and hosted gates, and broad release acceptance stay mandatory under `AGENTS.md`.
- The intercepted-backend suite (`npx playwright test -c e2e/intercepted.config.ts`) serves the app on `127.0.0.1:5327`. When another run is using that port, set `PLAYWRIGHT_PORT` (1024 to 65535) instead of editing `APP_ORIGIN`, for example `PLAYWRIGHT_PORT=5401`. Use one run per worktree: Vite takes a per-worktree lock.
- No scheduled nightly job without owner authorization. No AI review of every test result; deterministic evidence comes first.

## Completion

Finish the explicitly approved packet under [AGENTS.md](../../AGENTS.md) and record the [durable checkpoint](AGENT-BRIDGE-PROTOCOL.md#durable-checkpoint). Release-state edits start with `state/release-state.yaml` and follow its generator and CI checks. The current packet ends at its agreed checkpoint.
