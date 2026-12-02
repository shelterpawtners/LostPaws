# Agent Bridge Protocol

## Session recovery

Start with the exact repository, Issue and owner approval. Verify remote `main`, current ref/worktree, relevant drafts, Issue state, expected turn if one exists, and any ownership conflict. After more than seven days away, reconcile current refs, open work and reported versus verified launch state before any new execution. Stop at reconciliation unless the owner explicitly authorized the next packet. For a resumed task, recover its latest durable checkpoint and compare its source SHA and scope against current state.

Read [AGENTS.md](../../AGENTS.md), the [AI Controller](../AI-CONTROLLER.md) and the exact Issue/PR. Open a relevant domain document or [decision](../DECISIONS.md) when needed. If the authority or blocker is unclear, record the gap and hold the affected action. Native memory can supply search hints. A discrepancy between tools or stale memory is resolved against the exact source and its current revision. Confirm decisions, release state and authorization in their authoritative records.

Example pointer:

> In `shelterpawtners/LostPaws`, recover Issue #NNN and the owner approval at the supplied permalink. Use the expected turn if specified. Verify source SHA and current blockers. Work only within the approved scope and stop after its defined checkpoint. Return the evidence and next owner to the same Issue or PR.

## Where knowledge lives

- Exact Issue: approval, scope, acceptance and bounded checkpoint. PR: exact diff, review, test and deployment evidence as applicable.
- [AI Controller](../AI-CONTROLLER.md): current human priorities and blockers. [Decisions](../DECISIONS.md): approved decisions and unresolved gates. [Documentation guide](../README.md): domain sources and reusable practices.
- `state/release-state.yaml`: writable machine contract. Generated adapters serve CI and legacy links. Only authorized release work changes the contract.
- Private native memory: local reminders and search pointers. Approved restricted storage: confidential business, IP, security or customer material. Use sanitized references in public records and avoid raw transcripts or automatic memory synchronization into Git.

## Ownership and cost

Use one implementation owner per slice. Claude Code is a default feature implementation option when selected. Codex executes assigned engineering work and provides selective independent assurance. Copilot assists the developer locally. ChatGPT supports founder decisions and strategy, ChatGPT Work handles substantial research and cross-application work, and Cowork supports commercial, creative and operational work. Keep coordination and routine validation deterministic. Avoid duplicate implementation and routine model calls for state routing. The owner selects the tool per assignment. For the proposed notify-only Tier 0, see the [baton brief](briefs/agent-baton-handoff.md). Automated agent execution is disabled.

## Durable checkpoint

Write a brief checkpoint before transfer, compaction, suspension or completion. Include:

- Date, repository, exact Issue/PR or private task ID, expected turn if applicable and owner authorization reference.
- Permitted scope, stopping condition, owner of the next step and execution ID when applicable. Use `manual` for an owner-started baton handoff.
- Status, base/head SHAs, changed paths or approved artifact references, checks run and exact outcomes. Distinguish merged, deployed and accepted.
- Decisions with sources and canonical destinations, remaining blockers, one next bounded action, and sensitivity classification.

For an owner decision, link the exact ask and state the recommended choice, what approval changes, what can continue meanwhile and a reply the owner can use. Where the packet authorizes label changes, route to the owner until the decision is recorded. Keep routine handoffs in GitHub.

Keep creative artifacts and manifests within their authorized workspaces. Preserve the same checkpoint fields across ChatGPT, Claude Code, Codex and Cowork. See [AGENTS.md](../../AGENTS.md) for the packet and merge rules.
