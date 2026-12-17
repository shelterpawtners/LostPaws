---
name: wave-packet
description: Plan, brief, run and merge parallel LostPaws work packets (design waves, sweeps, migrations) across Claude sessions, subagents and Codex without conflicts, stale premises or wasted credits. Use when splitting a milestone into packets, writing a packet brief, starting or checking packet sessions, or running one packet.
---

# Wave packets

Rules learned from Wave 2 of #699 (2026-12-17). Each rule names the mistake it prevents. Add a rule here when a new mistake costs a rerun.

## Orchestrator: before starting packets

1. **Check credits first.** Call `get_usage`. If the 5-hour window is over 50% used, start at most 3 sessions at once. Child sessions can't run at a higher effort than the parent session. _(Prevents: the 12-15 run that stopped at the 5-hour limit mid-packet.)_
2. **Check Codex before you queue it.** Read the latest run summary on #311. If weekly usage is under 25%, Claude takes the mechanical packets right away. `run-queue.sh` stops on a low-usage report. _(Prevents: runs 97–103, which relaunched seven times and did nothing.)_
3. **Re-verify the audit's numbers on today's base.** Recount on the current `origin/integration` with a quick grep, because audit counts go stale within hours. Drop or merge packets whose premise no longer holds. _(Prevents: W2-11 and W2-13 were briefed to fix 23 and 22 raw controls that were already fixed.)_
4. **Bundle small packets.** A session costs a lot just to start, so bundle packets under ~3 files that have the same kind of change into one session, with one commit per packet.
5. **Name the merge order** when two packets touch neighbouring shared files, and say it in both briefs.

## Shared files have one writer

Never edit these in a parallel packet. The orchestrator updates them in a single lock-in commit after the wave merges:

- `scripts/design-ratchet-baseline.json`, `scripts/design-token-baseline.json`. The ratchet passes when counts go down, so packets don't need to lower the baseline. _(Prevents: #706 had to be redone as #708, and #707 sat CONFLICTING with no CI.)_
- `src/design/tokens.css`, `src/design/contrast-pairs.json`, `package.json`, `src/main.tsx` (owned by one named packet only).

If `npm run check` really needs one of these to change, stop and post on the milestone issue instead of editing it.

## Packet brief template

Each brief contains: the issue and the approval comment link; the base SHA; **owned files**; the files the packet must not touch; the premise with today's count; the impeccable command; done-when checks; the evidence folder; the merge order; and "stop after the checkpoint".

## Running a packet

1. **Step 0: check the premise.** Recount the brief's numbers on your base. If more than half are stale, post "premise stale: <counts>" on the milestone issue, do only the real part, and say so. Don't invent work to fill the packet.
2. Use the `/impeccable` command named in the brief. Run its launcher with `sh`, not `node`. Read `reference/craft-floor.md` before UI edits.
3. **Evidence:** take screenshots at 390, 768 and 1280 px and save them in `C:\Users\jimwa\LostPaws-Support\<packet>\` (never commit them). If a page redirects because it needs sign-in, say so and use e2e assertions instead. Never leave screenshots out without saying so.
4. **One subagent review per packet** (behaviour parity or a screenshot comparison), not one per finding. Skip it for diffs under ~50 lines and say so.
5. **Merging with integration:** merge `origin/integration` into the branch. Don't rebase and force-push a branch that already has a PR.
6. Merge into `integration` when required checks are green. Post the checkpoint on the milestone issue with count deltas, visible changes and anything not run. Then stop.

## Known traps (not caused by your packet)

- `e2e/store.spec.ts`: 3 failures that also fail on the base. Prove this with a base run and list them as pre-existing.
- `.btn.google` contrast (3.56:1) on register and login: pre-existing.
- Axe runs at 390 px that time out with "h1 not visible" are cold-start timeouts. Rerun them on their own before calling them defects.
- The axe and overflow specs are skipped by the default config. Run them with `-c e2e/intercepted.config.ts`.
- The impeccable detector isn't in CI (its launcher isn't tracked). CI counts literals only.
- The detector reports `src/design/ui/primitives.css` going 0→1 on a clean base, so `--update` refuses to write. Don't force it from a packet; the orchestrator's lock-in commit handles it.
- `/dashboard` redirects when signed out against the mocked backend.

## Messages to other sessions

Ask for a merge, never a force-push. Put the one action in the first line. Expect no reply, and check with `list_events` if it matters.
