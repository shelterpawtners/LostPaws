# ShelterPawtners fresh-session prompt

Use this prompt with the same issue or private task reference across ChatGPT, Work, Codex, Claude Code and Cowork. Choose the correct workspace and replace the placeholders before use.

```text
Repository: shelterpawtners/LostPaws
Issue or restricted task reference: <exact link or ID>
Owner authorization: <exact approval permalink or owner message>
Expected turn and role, when applicable: <turn and role>
Allowed scope and stop: <bounded assignment and acceptance condition>
Execution ID: <manual or approved execution ID>
Next owner: <role or person named in the assignment>

Verify GitHub main and the relevant head/worktree. Read AGENTS.md and
docs/AI-CONTROLLER.md, then this exact assignment and its latest checkpoint.
Use docs/engineering/AGENT-BRIDGE-PROTOCOL.md for recovery. Open more domain
context only as needed. Recover the source SHA, current status, blockers,
authorized action and next owner. Resolve scope conflicts before acting.
Complete this packet, record evidence in the appropriate location and stop.
```

For a resumed packet, prefer the [existing session and handoff guidance](../engineering/AGENT-BRIDGE-PROTOCOL.md#session-recovery). Use this fresh-session prompt for a new workstream, when the prior context is exhausted or when independent review is required.

For strategic work, use an exact management request and workstream reference. Supporting files and chat memory can provide context. A separate owner approval is required for engineering or release actions outside the current assignment.

Use the [baton brief](../engineering/briefs/agent-baton-handoff.md) for assignments that explicitly include a baton. Preserve the existing routing state unless the approved assignment includes a label change.
