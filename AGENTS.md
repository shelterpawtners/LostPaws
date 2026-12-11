# LostPaws agent instructions

## Mission and product

ShelterPawtners partners with businesses to reward adoption and help end avoidable shelter euthanasia. The platform is designed to make adopting a shelter pet financially rewarding and lifelong care more affordable. Make each step useful, keep Guardian access to the core platform free, and avoid collecting data or repeating work without a clear purpose.

The Digital Shelter Report Card and the single Digital Pet Passport share one pet identity. ShelterCARD eligibility comes from verified shelter adoption. The Certified Shelter Pet Discounted Marketplace connects qualifying Guardians with adoption-exclusive offers and benefits subject to availability and terms. Keep human identity, guardianship and access separate from pet data. See [product vision](docs/product/PRODUCT-VISION.md) and [requirements](docs/product/PRODUCT-REQUIREMENTS.md).

## Authority and scope

1. Verify the repository, current GitHub `main` SHA and the actual worktree. `main` is the canonical application and Vercel production branch.
2. Read [AI Controller](docs/AI-CONTROLLER.md) for human priorities and blockers, then the exact GitHub Issue and owner authorization for scope, checks and stop condition. Investigate any collision with another assignment before editing. Load the relevant domain document from the [documentation guide](docs/README.md), plus specialized instructions only when needed.
3. Complete the explicitly approved packet or milestone, record evidence and stop. Labels, queues, drafts and memory provide context. Execution requires an exact owner-authorized assignment. The owner may approve in chat, including by one-click choices; record the approval and its scope on the Issue before work starts. Automated agent execution stays off, with one owner-approved exception ([D-046](docs/DECISIONS.md)): Claude, as solution architect, may start one Codex run at a time with the owner's local Codex CLI (`codex exec --approve-for-me`). Each run follows the latest `CLAUDE → CODEX HANDOFF` on Issue #311, works only on `integration` within an approved milestone, and follows the limits in [Agent Operations](docs/engineering/AGENT-OPERATIONS.md#claude-starting-codex). The `codex-autostart-off` label on #311 disables it. Use Copilot for scoped developer assistance.
4. For approved implementation, use one owner and an isolated, short-lived branch with a focused PR. Within an owner-approved milestone, the owning agent merges its own PRs into the `integration` branch once required checks are green; `integration` deploys nowhere. `main` remains production: merge into `main` only with explicit owner approval for that PR or release package, green required checks and resolved reviews. A small fix for a live, high-risk defect may skip the full release package as an autopatch ([D-050](docs/DECISIONS.md)), still with the owner's yes for that one patch and within the limits in [Agent Operations](docs/engineering/AGENT-OPERATIONS.md#autopatch). Seek independent review selectively for consequential auth, security, data or financial work. Treat production writes, deploys, DNS, paid services, destructive operations and material product, legal, security, privacy or financial decisions as separately owner-gated.

Phase 3 requires resolution of [OD-002](docs/DECISIONS.md). Preserve verified-savings, money-movement and other owner gates. Use [Agent Operations](docs/engineering/AGENT-OPERATIONS.md) for detailed engineering and validation rules. Preserve historical evidence and check current authority before resuming an old prompt.

## Engineering and validation

- Act on authorized reversible GREEN work. Document material YELLOW assumptions and complete safe work within the same packet before recording a RED blocker. Never weaken a valid test to make CI green.
- Preserve React, TypeScript, Vite, Tailwind and Supabase. Git migrations are schema authority. Preserve RLS, tenant isolation, provenance, auditability, demo-data isolation, append-oriented economic history and integer minor-unit money. Protect secrets and private data.
- Own canonical identity, adoption verification, eligibility and rewards. Prefer authorized interfaces with existing systems. Retain source IDs, provenance, scoped access and auditable conflict handling. Keep clinical history out of unrestricted marketing.
- Preserve mobile-first, keyboard, accessibility and reduced-motion behavior. Prefer code-first design and existing primitives. Use scoped design skills for meaningful UI changes. Make offer value, eligibility, dates, relevance and evidence clear. Avoid decorative UI that obscures those choices. Publish only supportable partnership, discount, verification, donation, affiliation and outcome claims.
- Use `scripts/classify-change-impact.sh` and existing deterministic checks. Run CI and Database QA for database/RLS changes. Review material UI at phone, tablet and desktop widths with keyboard/accessibility checks, relevant Playwright coverage and visual evidence where practical. Follow applicable Persona QA and Hosted QA gates. Run the broader Issue #5 acceptance regression before domain cutover. Classify conservatively when impact is uncertain.

## Credit efficiency

Credits are limited, so every agent spends them deliberately. GitHub (the packet's Issue or PR, with #311 as the queue index) and repo documents carry state. Read the pointer, not chat history. Give Codex one narrow packet per run: exact Issue, owner approval link, base SHA, allowed paths, acceptance checks and a stop condition. Run Codex at medium or high reasoning effort only, without subagents unless the packet needs them, and run only the checks for what changed. Use one writer per file or screen. Claude takes mechanical work (rebases, real-backend runs, doc edits) before spending Codex credits. Checkpoint on the PR or Issue, then stop.

## Checkpoint and recovery

Use the [Agent Bridge](docs/engineering/AGENT-BRIDGE-PROTOCOL.md) for exact-issue session recovery and evidence. Keep confidential evidence in approved restricted storage. Update release state only when the authorized task requires it. Edit `docs/engineering/state/release-state.yaml`, generate both adapters with `node scripts/release-state.mjs generate` and validate. Preserve `ACCEPTED_CODE_SHA: NONE` until deterministic acceptance and record the exact accepted SHA at `COMPLETE`.
