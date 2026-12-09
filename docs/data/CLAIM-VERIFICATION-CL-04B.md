# CL-04B: automatic ownership-claim verification (phone PIN)

**Status: PROPOSED, design only (2026-12-08). Founder yes needed before any implementation or merge.** Extends [CL-04](ORGANIZATION-DIRECTORY-CL-04.md) and the backend in [PR #453](https://github.com/shelterpawtners/LostPaws/pull/453). Authority: founder direction on [#442](https://github.com/shelterpawtners/LostPaws/issues/442) and [#400](https://github.com/shelterpawtners/LostPaws/issues/400) (2026-12-08, revised P-CL04-1). No provider account, paid service, secret or hosted write is part of this packet.

## Founder direction (recorded 2026-12-08)

Verify ownership claims automatically where possible:

1. Logic check: the business name and address the claimant enters match the listing.
2. A PIN goes by SMS or voice call to the listing's **curated public phone**, never to a number the claimant types.
3. Entering the PIN approves the claim. Failures, exhausted retries and special triggers go to manual review through the existing `review_organization_claim`.

**What each step proves.** Name and address are public, so step 1 catches wrong-listing picks and careless scripted claims. It is not proof of authority. Step 2 is the control: it proves that someone at the business phone, at that moment, received the code. It does not prove that this person is the owner. Two existing safeguards limit an employee or receptionist claim: the new organization starts as `draft` (P-CL04-2), so nothing is public until onboarding, and administrators review auto-approvals afterwards (see Audit).

## Flow

```text
Claimant                       App / Edge Function              Database (RPCs)                 Provider
--------                       -------------------              ---------------                 --------
submit_organization_claim ──────────────────────────────────▶ claim pending (unchanged CL-04)
"Verify by phone" (name, address, channel)
                       ──────▶ POST claim-verification/start ─▶ begin_claim_verification
                                                                 · match name + address
                                                                 · manual triggers
                                                                 · rate limits
                                                 ◀── outcome: send | manual_review
                               if send: issue_claim_pin ──────▶ PIN, destination (service role)
                               provider.send(listing phone) ───────────────────────────────────▶ SMS / call
                               record_claim_pin_delivery ─────▶ append send row
Enters PIN ──────────────────▶ POST claim-verification/confirm ▶ confirm_claim_pin
                                                                 · expiry, attempts, lockout
                                                                 · re-check triggers
                                                                 · approve (shared core) or route to manual
```

Manual review stays available at every step. Nothing in this contract removes or weakens the CL-04 administrator path.

## Decision: child table, no new claim statuses (recommended)

| Option                                                                                                                                                                                           | For                                                                                                                                                                                                                                                                     | Against                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. `private.organization_claim_verifications` (one row per verification attempt) plus an append-only `private.organization_claim_pin_sends`. Claim status vocabulary unchanged (recommended)** | `organization_access_requests.status` keeps its meaning (`pending` until decided), so the #453 RPCs, policies, types and CX-08 UI keep working. PIN hashes sit in `private` and cannot be read through PostgREST. Several attempts per claim, each with its own history | Two new private tables; the claimant reads state through an RPC rather than the table                                                                                         |
| B. New claim statuses (`verifying`, `pin_sent`, `manual_review`) on `organization_access_requests`                                                                                               | One table                                                                                                                                                                                                                                                               | Every pending-claim check in #453 (unique index, settle-listing, withdraw, review, supersede) must learn the new statuses; PIN data would sit next to a claimant-readable row |

## Schema delta

**`public.organization_directory_listings`** (changed)

| Column                                                                                      | Notes                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public_phone_e164 text` generated stored, `private.cl04b_normalize_us_phone(public_phone)` | US only: 10 digits, or 11 starting with `1`, giving `+1NXXNXXXXXX`; null when an extension, letters, a non-NANP form or an N11/555-01xx pattern appears. Immutable function |
| `public_phone_changed_at timestamptz`                                                       | Set by a trigger when `public_phone` changes (and on insert). Drives the recent-change trigger                                                                              |

Index on `public_phone_e164` (shared-number check). `upsert_directory_listing` is unchanged; the trigger keeps the change time.

**`private.organization_claim_verifications`** (new)

| Column                                                                                      | Notes                                                                                                          |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `id uuid pk`, `access_request_id` fk, `directory_listing_id` fk, `requester_id` fk profiles | Denormalized for rate-limit queries                                                                            |
| `status text`                                                                               | See state machine                                                                                              |
| `match_result jsonb`                                                                        | Normalized submitted and listing values, field verdicts (`name`, `street`, `postal_code`). Business facts only |
| `manual_reasons text[]`                                                                     | Trigger codes (below); empty unless routed to manual                                                           |
| `channel text`                                                                              | `sms` or `voice`                                                                                               |
| `destination_e164 text`                                                                     | Snapshot of `public_phone_e164` when the PIN was issued                                                        |
| `code_mode text`                                                                            | `local` (database PIN) or `provider` (provider-generated and provider-checked code)                            |
| `pin_hash text`                                                                             | `local` only: `extensions.crypt(pin, gen_salt('bf', 10))`. Never returned by any RPC                           |
| `pin_issued_at`, `pin_expires_at`, `failed_attempts int`, `send_count int`, `last_sent_at`  |                                                                                                                |
| `provider text`, `provider_ref text`                                                        | `fake` in tests and local runs                                                                                 |
| `verified_at`, `closed_at`, `close_reason text`, `is_demo`, `created_at`, `updated_at`      |                                                                                                                |

Partial unique index: at most one open verification (`ready_to_send`, `awaiting_pin`) per access request.

**`private.organization_claim_pin_sends`** (new, append-only): `id`, `verification_id`, `destination_e164`, `channel`, `provider`, `provider_ref`, `outcome` (`accepted`, `failed`, `blocked_budget`), `provider_error_code`, `sent_at`. Rate limits and the cost budget count from this table. No update or delete grants, including to `service_role` through RPCs.

**`organization_access_requests.verification_method`**: add `phone_pin` to the check list. `phone_callback` stays for an administrator who calls the number personally.

## State machine (`organization_claim_verifications.status`)

```text
                       begin_claim_verification
                                │
           ┌────────────────────┼─────────────────────┐
           ▼                    ▼                     ▼
     match_failed        manual_required        ready_to_send
     (terminal)          (terminal)                   │ issue_claim_pin
                                                      ▼
                    ┌──────────────────────────  awaiting_pin ◀──┐ resend (send_count < 3, 60 s gap)
                    │                 │          │      │        │
            delivery fails     5 wrong PINs   expiry   └────────┘
                    ▼                 ▼          ▼
            delivery_failed        locked     expired
                                                      │ correct PIN
                                                      ▼
                                                   verified ── triggers clear ──▶ claim approved (automatic)
                                                      └────── trigger fires ───▶ claim pending, flagged for review
    any open state ──▶ cancelled (claim withdrawn/decided/superseded, listing phone changed, listing suppressed/merged)
```

- Terminal states: `match_failed`, `manual_required`, `delivery_failed`, `locked`, `expired`, `verified`, `cancelled`. The claim itself stays `pending` in every case except automatic approval, so the administrator queue is the fallback for all of them.
- A claimant may start a new verification after `expired` or `delivery_failed` (subject to rate limits). After `locked` or `match_failed`, only an administrator can decide; another start returns the same routed state.
- `cancelled` is set by a trigger when the access request leaves `pending`, the listing's `public_phone` changes, or the listing becomes `suppressed`/`merged`.

## Name and address match (deterministic, no new extension)

Inputs: `p_business_name`, `p_street_address`, `p_postal_code`. Normalization, in SQL and mirrored in a shared TypeScript helper for instant UI feedback (the database result decides):

- Name: lower case; `&` → `and`; strip punctuation; drop a leading `the` and trailing legal suffixes (`inc`, `llc`, `l l c`, `co`, `corp`, `corporation`, `ltd`, `pllc`, `dba`).
- Street: lower case; strip punctuation; USPS abbreviations (`street`→`st`, `avenue`→`ave`, `road`→`rd`, `boulevard`→`blvd`, `drive`→`dr`, `north`→`n`, and so on); drop unit parts (`suite`, `ste`, `unit`, `#…`).
- Postal code: first five digits.

Pass when all hold: postal codes equal; street numbers equal; street names equal after normalization, or one token set contains the other; names equal after normalization, or one contains the other with at least two shared tokens. Otherwise `match_failed` with field verdicts, which the claimant sees ("the address doesn't match this listing"). No fuzzy scoring: a mismatch costs only a manual review, while a lenient match adds no security.

## Manual-review triggers (defaults proposed for the founder)

`begin_claim_verification` routes to `manual_required` (no PIN sent) when any of these hold; `confirm_claim_pin` re-checks the ones marked †, and on a hit records `verified` but leaves the claim pending for an administrator.

| Code                       | Rule                                                                                                    | Abuse it addresses                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `no_usable_phone`          | `public_phone_e164` is null (missing, extension, non-US, invalid)                                       | A PIN cannot reach the business reliably                                    |
| `phone_recently_changed` † | `public_phone_changed_at` within 30 days, or after the PIN was issued                                   | Someone persuades staff to change the listing number, then claims it        |
| `shared_phone`             | Another non-merged, non-suppressed listing or an existing organization has the same `public_phone_e164` | Franchise call centres, shared receptionists, answering services, malls     |
| `contested` †              | Another user has a pending claim on the listing                                                         | Two people racing for one business; also stops one claimant blocking review |
| `organization_type`        | Listing type outside the auto-approve scope (see owner decision 2; default: shelters and rescues)       | Shelter ownership feeds adoption verification and ShelterCARD eligibility   |
| `claimant_velocity`        | Claimant has 2 automatic approvals in 90 days, or a declined claim in 90 days                           | One account collecting many businesses                                      |
| `new_account`              | Claimant's account is less than 24 hours old                                                            | Throwaway accounts                                                          |
| `send_budget_exhausted`    | Daily platform send budget reached                                                                      | Cost runaway and SMS pumping                                                |
| `demo_mismatch`            | Claimant or listing demo flag differs                                                                   | Demo isolation                                                              |
| `possible_duplicate`       | `partner_organization_candidates` finds an existing organization for the listing                        | Approval must link, not duplicate; only an administrator links              |

## PIN, expiry, attempts and rate limits

| Control                | Default                                                                                                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PIN                    | 6 digits from `extensions.gen_random_bytes` with rejection sampling (no modulo bias). `local` mode only                                                                                                                                          |
| Storage                | bcrypt hash (`crypt`, cost 10); plaintext exists only in the `issue_claim_pin` result and the Edge Function's memory, never in logs, audit context or responses to the claimant. A 10-minute lifetime makes offline guessing from a dump useless |
| Expiry                 | 10 minutes from issue; a resend issues a new PIN and invalidates the previous one                                                                                                                                                                |
| Wrong entries          | 5 per claim, counted across all its verifications, then `locked` (manual review)                                                                                                                                                                 |
| Sends per verification | 3 (first plus 2 resends), at least 60 seconds apart; channel may change on resend (SMS → voice for landlines)                                                                                                                                    |
| Per listing phone      | 3 sends per 24 hours and 6 per 30 days, across all claimants                                                                                                                                                                                     |
| Per claimant           | 3 verification starts per 24 hours; 10 failed PIN entries per hour across all their verifications                                                                                                                                                |
| Platform budget        | 50 sends per UTC day (owner-tunable by migration); over budget → `send_budget_exhausted`                                                                                                                                                         |
| Destinations           | `+1` US numbers only; provider geo-permissions set to the US as a second guard                                                                                                                                                                   |
| Comparison             | `crypt(input, pin_hash) = pin_hash` inside the RPC, only while the verification is open and unexpired; responses carry only the state and `attempts_left`                                                                                        |

Limit breaches return `23514` with hint `rate_limited` and `retry_after` seconds; they never reveal whether another person is claiming the listing.

## Interfaces

**Database RPCs** (`security definer`, `search_path = ''`, as in CL-04)

| RPC                                                                                                                                 | Who                                           | Behaviour                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `begin_claim_verification(p_request_id uuid, p_business_name text, p_street_address text, p_postal_code text, p_channel text)`      | the claimant, own pending claim               | Match, triggers, rate limits; creates a verification row. Returns `(verification_id, outcome, reasons, destination_display)`, where outcome is `send`, `manual_review` or `match_failed`, and `destination_display` is the listing's public number (already public). Repeating while one is open returns it, `changed = false` |
| `issue_claim_pin(p_verification_id uuid, p_code_mode text)`                                                                         | `service_role` only                           | Checks budget and send limits, writes the hash (in `local` mode), sets `awaiting_pin`. Returns `(pin, destination_e164, channel, business_name, expires_at)`; `pin` is null in `provider` mode                                                                                                                                 |
| `request_claim_pin_resend(p_verification_id uuid, p_channel text)`                                                                  | the claimant, own `awaiting_pin` verification | Checks the 60-second gap and send cap, may switch channel; the Edge Function then calls `issue_claim_pin`, which issues a new PIN and invalidates the old one                                                                                                                                                                  |
| `record_claim_pin_delivery(p_verification_id uuid, p_provider text, p_provider_ref text, p_outcome text, p_error_code text = null)` | `service_role` only                           | Appends to `organization_claim_pin_sends`; `failed` sets `delivery_failed` when no resend remains                                                                                                                                                                                                                              |
| `confirm_claim_pin(p_verification_id uuid, p_pin text)`                                                                             | the claimant (`local` mode)                   | Expiry, attempts, lockout, then the † triggers. Clear → approves through the shared core; trigger → `verified`, claim stays pending. Returns `(state, attempts_left, request_status, organization_id)`                                                                                                                         |
| `record_provider_check(p_verification_id uuid, p_requester_id uuid, p_passed boolean)`                                              | `service_role` only (`provider` mode)         | Same attempt counting and approval as `confirm_claim_pin`, after the Edge Function asks the provider to check the code                                                                                                                                                                                                         |
| `claim_verification_status(p_request_id uuid)`                                                                                      | the claimant                                  | Latest verification: state, channel, `expires_at`, `attempts_left`, `sends_left`, `resend_after`, and the reason codes shown in plain language. Never the hash, provider reference or other claimants                                                                                                                          |
| `claim_verifications_for_review(p_request_id uuid)`, `claim_review_queue()`                                                         | platform administrators                       | Full verification and send history (no hash); queue of pending claims with their routing reasons, plus automatic approvals in the last 30 days for after-the-fact review                                                                                                                                                       |

**Shared approval core.** #453's `review_organization_claim` approve branch moves into `private.cl04_approve_claim(p_request_id, p_actor uuid, p_verification_method, p_note, p_existing_organization_id)`. The administrator RPC keeps its signature and checks, then calls it. Automatic approval calls it with `p_actor = null`, `verification_method = 'phone_pin'`, and never links an existing organization (any duplicate candidate from `partner_organization_candidates` is a manual trigger, `possible_duplicate`). `reviewed_by` stays null for automatic approvals; the existing reviewer check already allows that for decided rows.

**Edge Function `claim-verification`** (`verify_jwt = true`)

| Route           | Steps                                                                                                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /start`   | Calls `begin_claim_verification` with the caller's JWT; when the outcome is `send`, calls `issue_claim_pin` with the service role, sends, then `record_claim_pin_delivery` |
| `POST /resend`  | Calls `request_claim_pin_resend` with the caller's JWT, then the same send path                                                                                            |
| `POST /confirm` | `local`: forwards to `confirm_claim_pin` with the caller's JWT. `provider`: asks the provider, then `record_provider_check`. The client uses this route in both modes      |

Provider boundary, in `supabase/functions/_shared/claim-pin-provider.ts`:

```ts
type Channel = "sms" | "voice";
interface ClaimPinProvider {
  readonly name: string; // "fake", or the approved provider
  readonly codeMode: "local" | "provider";
  send(input: {
    destinationE164: string;
    channel: Channel;
    pin: string | null;
    businessName: string;
    verificationId: string;
  }): Promise<{
    accepted: boolean;
    providerRef: string | null;
    errorCode?: string;
  }>;
  check?(input: {
    providerRef: string;
    destinationE164: string;
    code: string;
  }): Promise<"approved" | "rejected" | "expired">;
}
```

- Secrets (Supabase function secrets, never in the repository or the database): `CLAIM_PIN_PROVIDER` (`fake` or the provider name), the provider credentials, and the provider service or sender identifier. Absent configuration means the function answers `manual_review` and sends nothing.
- **Local fake:** `codeMode = "local"`; records the message in memory and in an `X-Fake-Pin` response header for tests. It refuses to start unless `SUPABASE_URL` is a loopback or `kong` host. Playwright and the real-backend runs use it; pgTAP reads the PIN from `issue_claim_pin` directly.
- Message text (SMS and voice): "Someone is claiming {business name} on ShelterPawtners. If you asked for this, the code is {PIN}. It expires in 10 minutes. ShelterPawtners will never call to ask for this code." No claimant name or contact details reach the business. Voice reads the code twice.

## Abuse cases

| Case                                                 | Mitigation                                                                                                                                               | Residual risk                                                                                          |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Claimant types their own number                      | Not possible: the destination is always the listing's curated `public_phone_e164`                                                                        | None                                                                                                   |
| Listing number changed to an attacker's number       | Only administrators curate listings; `phone_recently_changed` (30 days, and after issue); open verifications cancelled on change                         | Insider error at curation; covered by audit of listing edits                                           |
| Call forwarding or answering service at the business | Forwarding requires control of the business line; `shared_phone` catches shared answering numbers we know about; message warns against relaying the code | A receptionist or service relays the code: limited by `draft` start and admin review of auto-approvals |
| Social engineering ("read me the code you just got") | Message names the purpose and says we never ask for the code; no claimant name to lend credibility                                                       | A determined vishing call; same limits as above                                                        |
| Employee (not owner) claims                          | Role title recorded; `draft` organization; owner can contest; admin can revoke through existing membership management                                    | Accepted for the pilot; reconsider before shelters enter scope                                         |
| Harassing a business with calls or texts             | Per-phone 3/day and 6/month caps across all claimants; per-claimant caps                                                                                 | Up to 3 messages per day per business                                                                  |
| SMS pumping and toll fraud                           | Curated destinations only, US `+1` only, provider geo-permissions, daily budget                                                                          | Bounded by the budget                                                                                  |
| PIN guessing                                         | 6 digits and 5 wrong entries per claim before lockout: at most a 1 in 200,000 chance per claim, and only after a correct name and address                | Spread across many accounts: `new_account` and per-phone caps limit it                                 |
| Competing claimant blocks automatic approval         | `contested` routes both to an administrator; no wrong approval results                                                                                   | Slower approval for the legitimate owner                                                               |
| SIM swap or number port-out of the business line     | Out of scope for a low-value target; `draft` start and after-the-fact review                                                                             | Accepted                                                                                               |
| Enumeration of who is claiming a listing             | Rate-limit and trigger messages never mention other claimants; `contested` is shown to the claimant as "needs a quick manual check"                      | None material                                                                                          |

## Audit

`private.audit_events`, append-only, never containing a PIN or hash:

- `organization_claim_verification.begin` (outcome `send`, `manual_review` or `match_failed`, reasons, match verdicts)
- `organization_claim_verification.send` (channel, provider, outcome, provider error code; destination as last four digits)
- `organization_claim_verification.confirm` (outcome `wrong`, `expired`, `locked`, `verified`, attempts used)
- `organization_claim_verification.cancel` (reason)
- `organization_claim.approve` with `decided_by: 'automatic'`, `verification_id` and `verification_method: 'phone_pin'` (from the shared core; `actor_id` is the claimant who entered the PIN)

## Access matrix changes (adds to CL-04)

| Actor                                                     | Verifications                                                                                         | PIN sends               |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------- |
| Anonymous                                                 | None                                                                                                  | None                    |
| Signed-in claimant                                        | Begin, confirm and read status for their own pending claim only; never the hash or provider reference | None                    |
| Other users, including the claimed organization's members | None                                                                                                  | None                    |
| `service_role` (Edge Function)                            | Issue PIN, record delivery, record provider check; no direct table grants                             | Append through RPC only |
| Platform administrator                                    | Read all (no hash), see the queue, cancel; decide through `review_organization_claim`                 | Read                    |

Both new tables live in `private` with all privileges revoked from `public`, `anon` and `authenticated`. Automatic approval grants membership only in the claimed listing's new organization, exactly as manual approval does.

## pgTAP plan (`supabase/tests/cl04b_claim_verification.sql`)

1. Schema: tables in `private`, no grants to `anon`/`authenticated`; `phone_pin` accepted; `public_phone_e164` normalization table (10/11 digits, formatting, extension, letters, non-US, 555-01xx → null); `public_phone_changed_at` trigger.
2. Match: pass cases (suffixes, `&`, abbreviations, suite) and each field's failure.
3. Each manual trigger routes to `manual_required` with its code and sends nothing.
4. Happy path: begin → issue (service role) → confirm with the returned PIN → claim `approved`, `reviewed_by` null, `verification_method = 'phone_pin'`, `draft` organization, owner membership, listing `claimed`, other pending claims `superseded`, audit rows.
5. Wrong PIN × 5 (across resends and restarts) → `locked`; correct PIN after lock rejected; expiry (clock moved by updating `pin_expires_at`) → `expired`; resend invalidates the earlier PIN; 60-second gap and 3-send cap.
6. Rate limits: per-phone daily and monthly, per-claimant starts and failed entries, daily budget → `send_budget_exhausted`.
7. † triggers at confirm: competing claim filed after issue, and listing phone changed after issue (open verification cancelled).
8. Cancellation on withdraw, administrator decision, supersede, suppress and merge.
9. Access: claimant cannot read or confirm another user's verification; `authenticated` cannot call `issue_claim_pin`, `record_claim_pin_delivery` or `record_provider_check`; no RPC returns `pin_hash`; non-admins cannot call review RPCs.
10. Regression: the #453 suite still passes after the approval core moves into `private.cl04_approve_claim`.

Plus: Deno unit tests for the Edge Function against the fake (start, resend, confirm, missing configuration → `manual_review`, loopback guard), and one intercepted Playwright path for CX-08 (claim → verify by phone → approved; and → manual review).

## Acceptance criteria for the implementation packet

1. Migration-only database change with clean replay; full pgTAP suite passes; `INTERFACES.md` and regenerated types in the same PR.
2. Every row of the abuse table that names a control has a test.
3. Edge Function ships with the fake only; no provider credentials, account or hosted deploy until owner decision 1 is approved.
4. Automatic approval can be switched off without a deploy: when `CLAIM_PIN_PROVIDER` is unset, every claim follows today's manual path.

## Owner decisions needed

1. **Provider and cost.** Recommended: a managed verification API (for example Twilio Verify) in `provider` mode. It needs no US A2P 10DLC brand and campaign registration, includes SMS and voice, and has its own fraud guard. Twilio's US page lists about $0.05 per successful verification plus about $0.0083 per SMS; failed attempts still pay the channel fee. Example: 40 claims a month, each needing about 1.5 texts, costs about 40 × $0.05 + 60 × $0.0083 ≈ **$2.50 a month**. Alternatives: raw SMS and voice from a messaging provider in `local` mode (cheaper per message, but needs 10DLC or toll-free verification, with weeks of lead time and monthly fees); or no provider yet (staff phone callback, recorded as `phone_callback`, free but staff time). Prices must be confirmed on the provider's page at approval.
2. **Auto-approve scope.** Recommended: local businesses only; shelters and rescues always go to an administrator, with the PIN result attached as evidence, because shelter ownership feeds adoption verification and ShelterCARD eligibility. Alternatives: all organization types; or PIN as evidence only, with no automatic approval during the pilot.
3. **Trigger defaults.** Approve the trigger table and limits above as the initial "special triggers", tunable later by migration.
