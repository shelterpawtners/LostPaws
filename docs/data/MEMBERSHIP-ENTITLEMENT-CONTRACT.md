# Membership entitlement contract (#582, #607)

## Status

Synthetic pure logic in `src/lib/membership/`. It is not wired into the running app, has no database or UI, and billing is disabled. It exports nothing that charges. Plan records are test fixtures supplied by the caller. This document authorizes nothing: no billing, price, plan offer or release. Prices are deliberately not recorded here.

## Owner decision 2026-12-29 (supersedes the paid-plan rules below)

Recorded from the founder's own words in chat on 2026-12-29 ([D-054](../DECISIONS.md#d-054--every-account-is-free-shelter-pet-benefits-follow-the-pet)). Planning direction only; the code in `src/lib/membership/` has not been changed to match and still models the earlier paid plan.

- **Every account is free today.** Guardians are always free with no cost. Partners are free for now and pay only a transaction fee and a donation pledge. Vets and shelters are free. An account becomes paid only if a monthly or annual fee to register as a partner and make offers is turned on, which the founder expects perhaps in year 2 or 3.
- **No Guardian membership charge.** The 365 free days followed by $19.99 a year or $100 for life (Drive, 2026-12-24) is withdrawn. There is no annual, lifetime, renewal or Guardian refund term to build.
- **Benefits follow the pet.** What changes is standard pet versus shelter pet: a verified shelter pet unlocks the deeper, exclusive ShelterCARD discounts.
- **When the last verified shelter pet leaves:** the Guardian keeps shelter-pet benefits for **90 days after a rehoming** and **12 months after the pet's death**, then has standard-pet benefits. The account stays free throughout.
- **Co-Guardians (decided 2026-12-29):** a co-Guardian of a verified shelter pet gets its shelter-pet benefits while the co-Guardian link is active. Each offer's own limits still apply.
- **Window start (decided 2026-12-29):** the 90-day or 12-month window counts from the date of the rehoming or death, not the day it is recorded, so a late update does not extend benefits. Claims made inside the window stay valid.

## Earlier rules (paid-plan parts superseded 2026-12-29)

- One membership per Guardian login covers all linked pets. An extra pet costs nothing more.
- Membership is waived while at least one active, verified shelter pet is linked to the account.
- The shelter-pet path is always free and never asks for payment. Verified shelter benefits never depend on membership.
- Adoption certification and pet-offer eligibility belong to each pet. Payment, a waiver or another linked pet never certifies a pet.
- A standard account has 365 free days. Day 365 is free and day 366 is the first day after.
- A standard annual membership expires at its end date. After the free period the only result is "choice required", with no preselected plan and no automatic charge.
- Losing paid access never removes free shelter rights or access to history.
- Annual and lifetime are alternatives, never both active. Lifetime has no anniversary fee.

## Interface

- `evaluateMembership({ asOf, freePeriodStart, pets, plan })` returns the account state.
- `certifyPet(facts)` takes one pet's own verification facts only.
- `refundOutcome()` returns the open refund decision.

Dates are `YYYY-MM-DD` calendar days compared in UTC. The caller supplies `asOf`. `freePeriodStart` is day 1, and `endsOn` is the last covered day. Every outcome carries `shelterPathFree: true` and `historyRetained: true`.

A pet counts for the waiver when its link is active and is the account's own, its shelter adoption is verified, its record is active and it is living.

## States

First matching row wins.

| Status                 | When                                                                              | Note                                       |
| ---------------------- | --------------------------------------------------------------------------------- | ------------------------------------------ |
| `invalid_input`        | Bad date, future start, term ending before it starts, annual overlapping lifetime | Typed `error` code                         |
| `waived`               | At least one pet counts                                                           | Open decision if an annual term is running |
| `active_lifetime`      | Lifetime record                                                                   | No end date                                |
| `active_annual`        | `asOf` is on or before the term's end                                             |                                            |
| `free_period`          | `asOf` is within the 365 days                                                     |                                            |
| `needs_owner_decision` | Free days over, no active plan, an own pet was verified but no longer counts      | `last_verified_pet_left`                   |
| `needs_owner_decision` | Same, but only a co-guardian link is or was verified                              | `co_guardian_waiver`                       |
| `choice_required`      | Free days over and an annual term has ended                                       | `annual_term_ended`, grace still open      |
| `choice_required`      | Free days over, no plan                                                           | `free_period_ended`                        |

`revoked` and `expired` are read as "was verified once". `pending` and `none` are not.

## Unresolved owner decisions (most are moot after 2026-12-29)

After the 2026-12-29 decision, the free-period, paid-term, renewal and refund rows no longer apply. The last-verified-pet row is decided (90 days after a rehoming, 12 months after a death, counted from the event date), and so is the co-guardian row (benefits while the link is active).

The code does not decide these. Each option below is a **recommendation only, not approved**.

| Question                                                                                                       | Code                             | Recommendation                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which event starts the free period?                                                                            | Required input `freePeriodStart` | Recommendation: the date the Guardian account is created, stored once and never reset.                                                                                     |
| The last verified pet is rehomed, revoked, expires or dies after the free days, with no plan. Grace or notice? | `last_verified_pet_left`         | Recommendation: a stated notice period with no charge, and gentle handling after a death. Never bill automatically.                                                        |
| Does a waiver pause an unused paid annual term?                                                                | `waiver_effect_on_paid_term`     | Recommendation: pause the clock and resume the unused days when the waiver ends.                                                                                           |
| Renewal and lapse grace after an annual term                                                                   | `renewal_or_lapse_grace`         | Recommendation: no automatic renewal at launch, a reminder before the end date and a short grace period.                                                                   |
| Does a co-guardian's pet waive the co-guardian's own membership?                                               | `co_guardian_waiver`             | Recommendation: yes while the co-guardian link is active, so no caregiver pays to care for a verified shelter pet. Weigh the risk of links added only to avoid membership. |
| Refunds                                                                                                        | `refund_terms`                   | Recommendation: decide with legal review before any billing work; consider pro rata refunds for annual terms.                                                              |
