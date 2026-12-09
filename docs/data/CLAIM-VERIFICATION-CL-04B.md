# CL-04B: ownership-claim verification by PIN (free v1)

**Status: PROPOSED, design only. Revised 2026-12-08 to the founder's free v1 (CB14 on [#442](https://github.com/shelterpawtners/LostPaws/issues/442)). Founder yes needed before any implementation or merge.** Extends [CL-04](ORGANIZATION-DIRECTORY-CL-04.md) and the backend merged in [PR #453](https://github.com/shelterpawtners/LostPaws/pull/453). Authority: founder decisions on [#400](https://github.com/shelterpawtners/LostPaws/issues/400) (2026-12-08: revised P-CL04-1, then "no paid SMS provider for now"). No provider account, paid service, secret or hosted write is part of this packet.

## Founder direction (recorded 2026-12-08)

1. Logic check: the business name and address the claimant enters match the listing.
2. A PIN reaches the business through a **curated** contact the claimant does not choose, and the claimant enters it to prove control. Failures and special triggers go to manual review through the existing `review_organization_claim`.
3. **No paid SMS or voice provider for now.** Google Voice has no API and its terms forbid automated messaging, so the app cannot send PINs through it; a person can use it to call. Version 1 uses two free channels:
   - **Email PIN** to the listing's curated public email, or to an address on the listing's own website domain, sent through the email account the app already uses.
   - **Staff call:** the claim lands in the administrator queue; a staff member calls the listing's curated public phone from Google Voice and reads the PIN. Only platform administrators see the PIN, and the call is logged with `provider = staff_call`.
4. Keep a provider interface so a paid SMS provider (for example Twilio) can drop in later without a schema change. Revisit at about 20 claims a month; re-check cost and US carrier registration then (assumption, not verified today).

**What each step proves.** Name and address are public, so step 1 only catches wrong-listing picks and careless scripted claims. The PIN is the control: it proves that someone with access to the business's published mailbox, its website's mail domain, or its published phone received the code. It does not prove that this person is the owner. Two existing safeguards limit an employee or receptionist claim: the new organization starts as `draft` (P-CL04-2), so nothing is public until onboarding, and administrators review PIN approvals afterwards (see Audit).

## Channels

| Channel       | v1                                     | Destination                                                                                                                                       | Who sends                                   | Verification method on approval |
| ------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------- |
| `email`       | Yes, automatic                         | The listing's curated `public_email`, or an address the claimant types **on the listing's website domain** (`owner@fernsgrooming.com`), see below | Edge Function through the email provider    | `email_pin` (new)               |
| `staff_call`  | Yes, staff-assisted                    | The listing's curated `public_phone` only, dialled by a staff member from Google Voice                                                            | A platform administrator, by hand           | `phone_callback` (exists)       |
| `sms`/`voice` | No; reserved for a later paid provider | The listing's curated `public_phone` only                                                                                                         | Edge Function through a paid provider later | `phone_pin` (later)             |

**Website-domain addresses.** Allowed only when the listing's `website_url` host (without `www.`) is the business's own domain: not on the shared-host and free-mail list (`private.claim_shared_email_domains`, seeded with hosts such as `facebook.com`, `instagram.com`, `linktr.ee`, `yelp.com`, `google.com`, `business.site`, `square.site`, `wixsite.com`, `squarespace.com`, `godaddysites.com`, `weebly.com`, `wordpress.com`, `blogspot.com`, `gmail.com`, `yahoo.com`, `outlook.com`, `hotmail.com`, `icloud.com`, `aol.com`; tunable by migration). The address must end in `@` plus exactly that domain. The claimant chooses the mailbox, never the domain. A curated `public_email` may itself be a free-mail address: it is what the business publishes, and staff curated it.

## Flow

```text
Claimant                         App / Edge Function                Database (RPCs)                   Out of band
--------                         -------------------                ---------------                   -----------
submit_organization_claim ─────────────────────────────────────▶  claim pending (unchanged CL-04)
"Verify" (name, address, channel[, domain mailbox])
   email ──────────────────────▶ POST claim-verification/start ──▶ begin_claim_verification
                                                                    · match, triggers, limits
                                                   ◀── send | manual_review | match_failed
                                 if send: issue_claim_pin ───────▶ PIN, destination (service role)
                                 provider.send(email) ─────────────────────────────────────────────▶ inbox
                                 record_claim_pin_delivery ──────▶ append send row
   staff_call ─────────────────────────────────────────────────▶  begin_claim_verification → awaiting_staff_call
                                                                    (claim shows in the admin queue)
Administrator: "Start call" ───────────────────────────────────▶  start_staff_call → PIN shown once, hash stored
   dials the listing's public phone from Google Voice, reads the PIN ─────────────────────────────▶ business phone
   log_staff_call(outcome) ────────────────────────────────────▶  append send row, provider = staff_call
Enters PIN ────────────────────▶ POST claim-verification/confirm ▶ confirm_claim_pin
                                                                    · expiry, attempts, lockout, † triggers
                                                                    · approve (shared core) or route to manual
```

Manual review stays available at every step. Nothing here removes or weakens the CL-04 administrator path.

## Decision: child table, no new claim statuses (unchanged)

| Option                                                                                                                                                                                           | For                                                                                                                                                                                                                                                                     | Against                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. `private.organization_claim_verifications` (one row per verification attempt) plus an append-only `private.organization_claim_pin_sends`. Claim status vocabulary unchanged (recommended)** | `organization_access_requests.status` keeps its meaning (`pending` until decided), so the #453 RPCs, policies, types and CX-08 UI keep working. PIN hashes sit in `private` and cannot be read through PostgREST. Several attempts per claim, each with its own history | Two new private tables; the claimant reads state through an RPC rather than the table                                                                                         |
| B. New claim statuses (`verifying`, `pin_sent`, `manual_review`) on `organization_access_requests`                                                                                               | One table                                                                                                                                                                                                                                                               | Every pending-claim check in #453 (unique index, settle-listing, withdraw, review, supersede) must learn the new statuses; PIN data would sit next to a claimant-readable row |

## Schema delta

**`public.organization_directory_listings`** (changed)

| Column                                                                                      | Notes                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public_email text`                                                                         | New, curated by administrators through `upsert_directory_listing` (new key `public_email`). Lower-cased, one address, basic format check                                    |
| `website_domain text` generated stored, `private.cl04b_website_domain(website_url)`         | Host of `website_url` without `www.`, lower case; null when absent. Immutable function                                                                                      |
| `public_phone_e164 text` generated stored, `private.cl04b_normalize_us_phone(public_phone)` | US only: 10 digits, or 11 starting with `1`, giving `+1NXXNXXXXXX`; null when an extension, letters, a non-NANP form or an N11/555-01xx pattern appears. Immutable function |
| `contact_changed_at timestamptz`                                                            | Set by a trigger on insert and whenever `public_email`, `website_url` or `public_phone` changes. Drives the recent-change trigger                                           |

Indexes on `public_email`, `website_domain` and `public_phone_e164` (shared-destination checks).

**`private.claim_shared_email_domains`** (new reference table): `domain text pk`, `reason text` (`social`, `site_builder`, `directory`, `free_mail`). Seeded by the migration.

**`private.organization_claim_verifications`** (new)

| Column                                                                                      | Notes                                                                                                                             |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `id uuid pk`, `access_request_id` fk, `directory_listing_id` fk, `requester_id` fk profiles | Denormalized for rate-limit queries                                                                                               |
| `status text`                                                                               | See state machine                                                                                                                 |
| `match_result jsonb`                                                                        | Normalized submitted and listing values, field verdicts (`name`, `street`, `postal_code`). Business facts only                    |
| `manual_reasons text[]`                                                                     | Trigger codes (below); empty unless routed to manual                                                                              |
| `channel text`                                                                              | `email` or `staff_call` in v1; `sms`, `voice` accepted by the check for the later provider                                        |
| `destination text`, `destination_kind text`                                                 | Snapshot when the PIN is issued: the email address (`listing_email` or `domain_email`) or the E.164 phone (`listing_phone`)       |
| `code_mode text`                                                                            | `local` (database PIN, all v1 channels) or `provider` (later: provider-generated and provider-checked code)                       |
| `pin_hash text`                                                                             | `local` only: `extensions.crypt(pin, gen_salt('bf', 10))`. Never returned by any RPC. No plaintext PIN is stored, for any channel |
| `pin_issued_at`, `pin_expires_at`, `failed_attempts int`, `send_count int`, `last_sent_at`  |                                                                                                                                   |
| `provider text`, `provider_ref text`                                                        | `resend` (email), `staff_call`, later the SMS provider; `fake` in tests and local runs                                            |
| `verified_at`, `closed_at`, `close_reason text`, `is_demo`, `created_at`, `updated_at`      |                                                                                                                                   |

Partial unique index: at most one open verification (`ready_to_send`, `awaiting_staff_call`, `awaiting_pin`) per access request.

**`private.organization_claim_pin_sends`** (new, append-only): `id`, `verification_id`, `destination`, `channel`, `provider`, `provider_ref`, `sent_by uuid` (the administrator for `staff_call`, null for automatic sends), `outcome` (`accepted`, `failed`, `blocked_budget`; for `staff_call`: `pin_read`, `no_answer`, `voicemail_no_code`, `wrong_number`, `refused`), `provider_error_code`, `note` (staff call only, at most 500 characters, no PIN), `sent_at`. Rate limits and budgets count from this table. No update or delete grants, including to `service_role` through RPCs.

**`organization_access_requests.verification_method`**: add `email_pin` (and `phone_pin` for the later provider) to the check list. `phone_callback` keeps its meaning and now also records approvals through a logged staff call.

## State machine (`organization_claim_verifications.status`)

```text
                             begin_claim_verification
                                       │
         ┌──────────────────┬──────────┴───────────┬───────────────────────────┐
         ▼                  ▼                      ▼                           ▼
   match_failed      manual_required        ready_to_send (email)     awaiting_staff_call (staff_call)
   (terminal)        (terminal)                    │ issue_claim_pin            │ start_staff_call (administrator)
                                                   ▼                            ▼
                         ┌──────────────────  awaiting_pin ◀──── resend / new call (caps below)
                         │             │         │
                 delivery fails   5 wrong PINs  expiry
                 or wrong_number       ▼         ▼
                         ▼          locked    expired
                  delivery_failed                     correct PIN
                                                         ▼
                                                     verified ── triggers clear ──▶ claim approved
                                                         └────── trigger fires ───▶ claim pending, flagged for review
    any open state ──▶ cancelled (claim withdrawn/decided/superseded, listing contact changed, listing suppressed/merged)
```

- Terminal states: `match_failed`, `manual_required`, `delivery_failed`, `locked`, `expired`, `verified`, `cancelled`. The claim itself stays `pending` in every case except PIN approval, so the administrator queue is the fallback for all of them.
- A claimant may start a new verification after `expired` or `delivery_failed` (subject to rate limits), and may switch channel. After `locked` or `match_failed`, only an administrator can decide; another start returns the same routed state.
- `staff_call`: `no_answer` and `voicemail_no_code` keep the verification `awaiting_pin` (the administrator may call again, within the caps); `wrong_number` or `refused` close it as `delivery_failed` and add the reason for the reviewer.
- `cancelled` is set by a trigger when the access request leaves `pending`, the listing's `public_email`, `website_url` or `public_phone` changes, or the listing becomes `suppressed`/`merged`.

## Name and address match (deterministic, no new extension; unchanged)

Inputs: `p_business_name`, `p_street_address`, `p_postal_code`. Normalization, in SQL and mirrored in a shared TypeScript helper for instant UI feedback (the database result decides):

- Name: lower case; `&` → `and`; strip punctuation; drop a leading `the` and trailing legal suffixes (`inc`, `llc`, `l l c`, `co`, `corp`, `corporation`, `ltd`, `pllc`, `dba`).
- Street: lower case; strip punctuation; USPS abbreviations (`street`→`st`, `avenue`→`ave`, `road`→`rd`, `boulevard`→`blvd`, `drive`→`dr`, `north`→`n`, and so on); drop unit parts (`suite`, `ste`, `unit`, `#…`).
- Postal code: first five digits.

Pass when all hold: postal codes equal; street numbers equal; street names equal after normalization, or one token set contains the other; names equal after normalization, or one contains the other with at least two shared tokens. Otherwise `match_failed` with field verdicts, which the claimant sees ("the address doesn't match this listing"). No fuzzy scoring: a mismatch costs only a manual review, while a lenient match adds no security.

## Manual-review triggers (defaults proposed for the founder)

`begin_claim_verification` routes to `manual_required` (no PIN issued) when any of these hold; `confirm_claim_pin` re-checks the ones marked †, and on a hit records `verified` but leaves the claim pending for an administrator.

| Code                         | Rule                                                                                                                                        | Abuse it addresses                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `no_usable_destination`      | Chosen channel has no usable destination: no `public_email` and no eligible `website_domain` (email); `public_phone_e164` null (staff call) | A PIN cannot reach the business reliably                                    |
| `contact_recently_changed` † | `contact_changed_at` within 30 days, or after the PIN was issued                                                                            | Someone persuades staff to change the listing's email, website or number    |
| `shared_destination`         | Another non-merged, non-suppressed listing or an existing organization has the same `public_email`, `website_domain` or `public_phone_e164` | Franchise call centres, shared receptionists, agencies, malls, site hosts   |
| `contested` †                | Another user has a pending claim on the listing                                                                                             | Two people racing for one business; also stops one claimant blocking review |
| `organization_type`          | Listing type outside the PIN-approval scope (see owner decision 2; default: shelters and rescues always manual)                             | Shelter ownership feeds adoption verification and ShelterCARD eligibility   |
| `claimant_velocity`          | Claimant has 2 PIN approvals in 90 days, or a declined claim in 90 days                                                                     | One account collecting many businesses                                      |
| `new_account`                | Claimant's account is less than 24 hours old                                                                                                | Throwaway accounts                                                          |
| `send_budget_exhausted`      | Daily platform email budget reached (email only)                                                                                            | Cost runaway and starving sign-up email                                     |
| `demo_mismatch`              | Claimant or listing demo flag differs                                                                                                       | Demo isolation                                                              |
| `possible_duplicate`         | `partner_organization_candidates` finds an existing organization for the listing                                                            | Approval must link, not duplicate; only an administrator links              |

## PIN, expiry, attempts and rate limits

| Control                | Default                                                                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PIN                    | 6 digits from `extensions.gen_random_bytes` with rejection sampling (no modulo bias). `local` mode, every v1 channel                                                                                                                  |
| Storage                | bcrypt hash (`crypt`, cost 10). Plaintext exists only in the `issue_claim_pin` result (Edge Function memory) or the `start_staff_call` result (the administrator's screen), never in a table, log, audit context or claimant response |
| Expiry                 | Email: 30 minutes. Staff call: 24 hours from `start_staff_call` (the person who answers may need to reach the owner). A resend or new call issues a new PIN and invalidates the previous one                                          |
| Wrong entries          | 5 per claim, counted across all its verifications, then `locked` (manual review)                                                                                                                                                      |
| Sends per verification | Email: 3 (first plus 2 resends), at least 60 seconds apart. Staff call: 3 call attempts                                                                                                                                               |
| Per destination        | 3 sends or calls per 24 hours and 6 per 30 days for each email address, domain and phone, across all claimants                                                                                                                        |
| Per claimant           | 3 verification starts per 24 hours; 10 failed PIN entries per hour across all their verifications                                                                                                                                     |
| Platform email budget  | 40 PIN emails per UTC day (owner-tunable by migration), leaving headroom for sign-up and password email on the same account; over budget → `send_budget_exhausted`                                                                    |
| Comparison             | `crypt(input, pin_hash) = pin_hash` inside the RPC, only while the verification is open and unexpired; responses carry only the state and `attempts_left`                                                                             |

Limit breaches return `23514` with hint `rate_limited` and `retry_after` seconds; they never reveal whether another person is claiming the listing.

## Interfaces

**Database RPCs** (`security definer`, `search_path = ''`, as in CL-04)

| RPC                                                                                                                                                          | Who                                                 | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `begin_claim_verification(p_request_id uuid, p_business_name text, p_street_address text, p_postal_code text, p_channel text, p_domain_mailbox text = null)` | the claimant, own pending claim                     | Match, triggers, rate limits; creates a verification row. `p_domain_mailbox` (email only) is the part before `@`; the domain always comes from the listing. Returns `(verification_id, outcome, reasons, destination_display, changed)`: outcome `send`, `staff_call_queued`, `manual_review` or `match_failed`; `destination_display` is masked (`o***@fernsgrooming.com`, `(248) ***-**67`). Repeating while one is open returns it, `changed = false` |
| `issue_claim_pin(p_verification_id uuid, p_code_mode text)`                                                                                                  | `service_role` only                                 | Email (and later SMS/voice). Checks budget and send limits, writes the hash, sets `awaiting_pin`. Returns `(pin, destination, channel, business_name, expires_at)`; `pin` is null in `provider` mode                                                                                                                                                                                                                                                     |
| `request_claim_pin_resend(p_verification_id uuid)`                                                                                                           | the claimant, own `awaiting_pin` email verification | Checks the 60-second gap and send cap; the Edge Function then calls `issue_claim_pin`, which issues a new PIN and invalidates the old one                                                                                                                                                                                                                                                                                                                |
| `record_claim_pin_delivery(p_verification_id uuid, p_provider text, p_provider_ref text, p_outcome text, p_error_code text = null)`                          | `service_role` only                                 | Appends to `organization_claim_pin_sends`; `failed` sets `delivery_failed` when no resend remains                                                                                                                                                                                                                                                                                                                                                        |
| `start_staff_call(p_verification_id uuid)`                                                                                                                   | platform administrators                             | For `awaiting_staff_call` or `awaiting_pin` staff-call verifications within the call cap. Issues a new PIN (hash stored, old PIN invalid) and returns `(pin, phone_e164, phone_display, business_name, expires_at, script)` once. Audited as a PIN reveal (no PIN in the audit row)                                                                                                                                                                      |
| `log_staff_call(p_verification_id uuid, p_outcome text, p_note text = null)`                                                                                 | platform administrators                             | Appends a `staff_call` send row with `sent_by` and the outcome; `wrong_number`/`refused` close the verification as `delivery_failed`. The note must not contain the PIN (rejected if it does)                                                                                                                                                                                                                                                            |
| `confirm_claim_pin(p_verification_id uuid, p_pin text)`                                                                                                      | the claimant (`local` mode)                         | Expiry, attempts, lockout, then the † triggers. Clear → approves through the shared core; trigger → `verified`, claim stays pending. Returns `(state, attempts_left, request_status, organization_id)`                                                                                                                                                                                                                                                   |
| `record_provider_check(p_verification_id uuid, p_requester_id uuid, p_passed boolean)`                                                                       | `service_role` only (later, `provider` mode)        | Same attempt counting and approval as `confirm_claim_pin`, after the Edge Function asks the provider to check the code. Not called in v1                                                                                                                                                                                                                                                                                                                 |
| `claim_verification_status(p_request_id uuid)`                                                                                                               | the claimant                                        | Latest verification: state, channel, masked destination, `expires_at`, `attempts_left`, `sends_left`, `resend_after`, and reason codes in plain language ("We'll call the business's listed number during business hours"). Never the hash, provider reference, call notes or other claimants                                                                                                                                                            |
| `claim_verifications_for_review(p_request_id uuid)`, `claim_review_queue()`                                                                                  | platform administrators                             | Full verification, send and call history (no hash, no PIN); queue of pending claims with routing reasons, **staff calls waiting** (listing name, public phone, business hours when known, waiting time), and PIN approvals in the last 30 days for after-the-fact review                                                                                                                                                                                 |

**Shared approval core.** #453's `review_organization_claim` approve branch moves into `private.cl04_approve_claim(p_request_id, p_actor uuid, p_verification_method, p_note, p_existing_organization_id)`. The administrator RPC keeps its signature and checks, then calls it. PIN approval calls it with `p_actor = null`, `verification_method` `email_pin` or `phone_callback` (staff call), and never links an existing organization (a duplicate candidate is the `possible_duplicate` trigger). `reviewed_by` stays null for PIN approvals; the existing reviewer check already allows that for decided rows.

**Staff call script** (returned by `start_staff_call`, shown next to the PIN): "Hello, this is {staff first name} from ShelterPawtners. Someone has asked to manage {business name}'s free listing on ShelterPawtners. If that was you or your team, the code is {PIN}, I'll repeat it: {PIN}. It works for 24 hours. We will never ask you to read a code back to us." Rules: dial only the number shown (the listing's curated public phone); read the code only to a person, never to voicemail (`voicemail_no_code`); never ask for or accept a code; log every attempt with `log_staff_call`. Google Voice is the dialler today; any phone works, because the database never depends on it.

**Edge Function `claim-verification`** (`verify_jwt = true`)

| Route           | Steps                                                                                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /start`   | Calls `begin_claim_verification` with the caller's JWT. Outcome `send` (email): calls `issue_claim_pin` with the service role, sends, then `record_claim_pin_delivery`. `staff_call_queued`: returns at once |
| `POST /resend`  | Email only: `request_claim_pin_resend` with the caller's JWT, then the same send path                                                                                                                        |
| `POST /confirm` | `local`: forwards to `confirm_claim_pin` with the caller's JWT. `provider` (later): asks the provider, then `record_provider_check`. The client uses this route in both modes                                |

Staff calls never touch the Edge Function: the administrator screen calls `start_staff_call` and `log_staff_call` directly.

**Provider boundary**, in `supabase/functions/_shared/claim-pin-provider.ts`. v1 ships `resend` (email) and `fake`; a paid SMS/voice provider later adds one implementation and its secrets, with no schema change.

```ts
type Channel = "email" | "sms" | "voice";
interface ClaimPinProvider {
  readonly name: string; // "fake", "resend", later the SMS provider
  readonly channels: readonly Channel[];
  readonly codeMode: "local" | "provider";
  send(input: {
    destination: string; // email address or E.164 phone, always from the listing
    channel: Channel;
    pin: string | null;
    businessName: string;
    verificationId: string;
    expiresAt: string;
  }): Promise<{
    accepted: boolean;
    providerRef: string | null;
    errorCode?: string;
  }>;
  check?(input: {
    providerRef: string;
    destination: string;
    code: string;
  }): Promise<"approved" | "rejected" | "expired">;
}
```

- **Email through the existing account.** The app already sends sign-up and password email through Resend on the verified `auth.shelterpawtners.com` domain (custom SMTP for Supabase Auth). The `resend` implementation posts to Resend's email API with a function secret, from `verify@auth.shelterpawtners.com` (name "ShelterPawtners"). No new vendor, domain or DNS change. Assumption, not verified today: Resend's free tier (about 100 emails a day, 3,000 a month) covers sign-up email plus 40 PIN emails a day; check the account's plan and usage before enabling.
- Secrets (Supabase function secrets, never in the repository or the database): `CLAIM_PIN_EMAIL_PROVIDER` (`fake` or `resend`), `RESEND_API_KEY`, `CLAIM_PIN_EMAIL_FROM`; later `CLAIM_PIN_SMS_PROVIDER` and its credentials. Absent configuration means the email channel answers `manual_review` and sends nothing; the staff call channel still works.
- **Local fake:** records the message in memory and in an `X-Fake-Pin` response header for tests. It refuses to start unless `SUPABASE_URL` is a loopback or `kong` host. Playwright and the real-backend runs use it; pgTAP reads the PIN from `issue_claim_pin` and `start_staff_call` directly.
- Email text, plain text only and no links (so it cannot be mistaken for, or copied into, a phishing template): subject "Your ShelterPawtners listing code"; body "Someone asked to manage {business name}'s free listing on ShelterPawtners. If that was you or your team, the code is {PIN}. It expires in 30 minutes. If you did not ask, ignore this email; nothing changes. ShelterPawtners will never ask you to send this code back." No claimant name or contact details reach the business.

## Abuse cases

| Case                                                            | Mitigation                                                                                                                                                       | Residual risk                                                                              |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Claimant supplies their own email or phone                      | Not possible: listing email and phone are curated; a typed mailbox is accepted only on the listing's own website domain, never a shared host or free-mail domain | None                                                                                       |
| Listing email, website or number changed to an attacker's       | Only administrators curate listings; `contact_recently_changed` (30 days, and after issue); open verifications cancelled on change                               | Insider error at curation; covered by audit of listing edits                               |
| Website domain the claimant controls but the business does not  | Domain comes from the curated `website_url`; shared hosts and site builders listed; `shared_destination` catches agency-hosted duplicates we know about          | A mis-curated website URL; same audit and after-the-fact review                            |
| Email forwarding or a shared inbox at the business              | Forwarding requires control of the business mailbox; email warns against relaying the code                                                                       | A staff member relays the code: limited by `draft` start and admin review of PIN approvals |
| Staff call answered by someone who relays the code              | Code read only to a person who confirms the business name; script says what the code is for; never left on voicemail                                             | Same as forwarding; accepted for the pilot                                                 |
| Vishing ("I'm ShelterPawtners, read me your code")              | Email and script both say we never ask for a code back; staff never ask; no claimant name to lend credibility                                                    | A determined caller impersonating us; residual                                             |
| Claimant phones the business pretending to be us, after we call | Same message; 24-hour expiry; 5-attempt lockout                                                                                                                  | Residual                                                                                   |
| Employee (not owner) claims                                     | Role title recorded; `draft` organization; owner can contest; admin can revoke through existing membership management                                            | Accepted for the pilot; reconsider before shelters enter scope                             |
| Harassing a business with email or calls                        | Per-destination 3/day and 6/month caps across all claimants; per-claimant caps; staff decide when to call                                                        | Up to 3 emails per day per business                                                        |
| Email budget exhaustion starving sign-up email                  | 40/day PIN budget below the account's daily limit; over budget routes to manual                                                                                  | Bounded by the budget                                                                      |
| PIN guessing                                                    | 6 digits and 5 wrong entries per claim before lockout: at most a 1 in 200,000 chance per claim, and only after a correct name and address                        | Spread across many accounts: `new_account` and per-destination caps limit it               |
| Competing claimant blocks PIN approval                          | `contested` routes both to an administrator; no wrong approval results                                                                                           | Slower approval for the legitimate owner                                                   |
| PIN exposure on the administrator's screen                      | Shown once per call, platform administrators only, never stored in plaintext; a new call invalidates the old PIN; reveal audited                                 | A compromised administrator account (already able to approve claims directly)              |
| Enumeration of who is claiming a listing                        | Rate-limit and trigger messages never mention other claimants; `contested` is shown to the claimant as "needs a quick manual check"; destinations are masked     | None material                                                                              |

## Audit

`private.audit_events`, append-only, never containing a PIN or hash:

- `organization_claim_verification.begin` (channel, outcome `send`, `staff_call_queued`, `manual_review` or `match_failed`, reasons, match verdicts)
- `organization_claim_verification.send` (channel, provider, outcome, provider error code; destination masked)
- `organization_claim_verification.staff_call_start` (administrator, masked phone; the PIN reveal)
- `organization_claim_verification.staff_call_log` (administrator, outcome, `provider = staff_call`)
- `organization_claim_verification.confirm` (outcome `wrong`, `expired`, `locked`, `verified`, attempts used)
- `organization_claim_verification.cancel` (reason)
- `organization_claim.approve` with `decided_by: 'pin'`, `verification_id` and `verification_method` (`email_pin` or `phone_callback`), from the shared core; `actor_id` is the claimant who entered the PIN

## Access matrix changes (adds to CL-04)

| Actor                                                     | Verifications                                                                                                                        | PIN sends and calls                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| Anonymous                                                 | None                                                                                                                                 | None                                     |
| Signed-in claimant                                        | Begin, confirm, resend email and read status for their own pending claim only; never the hash, PIN or call notes                     | None                                     |
| Other users, including the claimed organization's members | None                                                                                                                                 | None                                     |
| `service_role` (Edge Function)                            | Issue PIN, record delivery, (later) record provider check; no direct table grants                                                    | Append through RPC only                  |
| Platform administrator                                    | Read all (no hash), see the queue, start staff calls (PIN shown once), log calls, cancel; decide through `review_organization_claim` | Read; append staff-call rows through RPC |

Every new table lives in `private` with all privileges revoked from `public`, `anon` and `authenticated`. PIN approval grants membership only in the claimed listing's new organization, exactly as manual approval does.

## pgTAP plan (`supabase/tests/cl04b_claim_verification.sql`)

1. Schema: tables in `private`, no grants to `anon`/`authenticated`; `email_pin` accepted; `website_domain` and `public_phone_e164` normalization tables (www, ports, paths, shared hosts; 10/11 digits, extension, letters, non-US, 555-01xx → null); `contact_changed_at` trigger on each contact column.
2. Match: pass cases (suffixes, `&`, abbreviations, suite) and each field's failure.
3. Email destinations: curated `public_email`; domain mailbox on an eligible domain; refused on a shared host, a free-mail domain, a different domain or a subdomain trick (`fernsgrooming.com.evil.test`); claimant cannot supply a full address.
4. Each manual trigger routes to `manual_required` with its code and issues nothing.
5. Email happy path: begin → issue (service role) → confirm with the returned PIN → claim `approved`, `reviewed_by` null, `verification_method = 'email_pin'`, `draft` organization, owner membership, listing `claimed`, other pending claims `superseded`, audit rows.
6. Staff call: begin → `awaiting_staff_call`, nothing issued; a non-administrator cannot `start_staff_call` or `log_staff_call`; start → PIN returned once, hash stored, no plaintext in any table; second start invalidates the first PIN; `no_answer` keeps it open; `wrong_number` closes it; a note containing the PIN is refused; confirm → `approved` with `phone_callback`; call cap.
7. Wrong PIN × 5 (across resends, calls and restarts) → `locked`; correct PIN after lock rejected; expiry (clock moved by updating `pin_expires_at`) → `expired`; email resend invalidates the earlier PIN; 60-second gap and 3-send cap.
8. Rate limits: per-destination daily and monthly, per-claimant starts and failed entries, daily email budget → `send_budget_exhausted` (staff call unaffected).
9. † triggers at confirm: competing claim filed after issue, and listing contact changed after issue (open verification cancelled).
10. Cancellation on withdraw, administrator decision, supersede, suppress and merge.
11. Access: claimant cannot read or confirm another user's verification; `authenticated` cannot call `issue_claim_pin`, `record_claim_pin_delivery` or `record_provider_check`; no RPC returns `pin_hash`; non-admins cannot call review or staff-call RPCs.
12. Regression: the #453 suite still passes after the approval core moves into `private.cl04_approve_claim`.

Plus: Deno unit tests for the Edge Function against the fake (start, resend, confirm, missing configuration → `manual_review`, loopback guard, `staff_call_queued` sends nothing), and one intercepted Playwright path for CX-08 (claim → verify by email → approved; and → staff call queued).

## Acceptance criteria for the implementation packet

1. Migration-only database change with clean replay; full pgTAP suite passes; `INTERFACES.md` and types in the same PR.
2. Every row of the abuse table that names a control has a test.
3. Edge Function ships with `fake` and `resend` implementations; no secret is set and nothing is deployed until the founder approves enabling it on the hosted project.
4. PIN email can be switched off without a deploy: when `CLAIM_PIN_EMAIL_PROVIDER` is unset, the email channel routes to manual review, and staff calls keep working.
5. Adding a paid SMS provider later is one provider implementation and its secrets: no migration.

## Owner decisions needed

1. **Approve this free v1** (email PIN through the existing Resend account, staff call from Google Voice, provider interface kept). Cost: no new vendor; Resend free-tier headroom and the Google Voice account type (personal or Workspace) for business calls are assumptions to confirm before go-live, not verified today.
2. **PIN-approval scope.** Recommended: local businesses only; shelters and rescues always go to an administrator, with the PIN result attached as evidence, because shelter ownership feeds adoption verification and ShelterCARD eligibility. Alternatives: all organization types; or PIN as evidence only, with no PIN approval during the pilot.
3. **Trigger defaults.** Approve the trigger table and limits above as the initial "special triggers", tunable later by migration.
4. **Later (not now):** at about 20 claims a month, revisit a managed SMS/voice verification provider (re-check price and US carrier registration then).
