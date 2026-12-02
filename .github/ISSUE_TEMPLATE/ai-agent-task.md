---
name: AI Agent Task
description: Record one bounded assignment and its exact owner authorization.
title: "AI TASK: "
labels: []
assignees: []
---

## Assignment

- Repository and exact issue or restricted reference
- Owner approval permalink and expected turn
- Execution ID (`manual` for an owner-started session)
- Business outcome, permitted scope and stopping condition
- Next owner

A routing label signifies whose turn it is. Verify the owner approval before starting.

## Acceptance and boundaries

- [ ] State the focused checks, evidence and exact revision expected.
- [ ] Identify protected systems, restricted evidence and decisions outside the packet.
- [ ] Apply the repository checks and approval gates in [AGENTS.md](../../AGENTS.md).

## Checkpoint

Record actual results, remaining blockers and the next owner in this issue or linked PR. Follow the [Agent Bridge](../../docs/engineering/AGENT-BRIDGE-PROTOCOL.md) and stop at the authorized boundary. When a packet expressly changes release state, update the canonical YAML and regenerate both adapters.
