# Membership entitlement contract (#582, #607)

## Status

Synthetic pure logic in `src/lib/membership/`. It is not wired into the running app, has no database or UI, and billing is disabled. It exports nothing that charges. Plan records are test fixtures supplied by the caller. This document authorizes nothing: no billing, price, plan offer or release. Prices are deliberately not recorded here.

## Approved rules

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

## Unresolved owner decisions

The code does not decide these. Each option below is a **recommendation only, not approved**.

| Question                                                                                                       | Code                             | Recommendation                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which event starts the free period?                                                                            | Required input `freePeriodStart` | Recommendation: the date the Guardian account is created, stored once and never reset.                                                                                     |
| The last verified pet is rehomed, revoked, expires or dies after the free days, with no plan. Grace or notice? | `last_verified_pet_left`         | Recommendation: a stated notice period with no charge, and gentle handling after a death. Never bill automatically.                                                        |
| Does a waiver pause an unused paid annual term?                                                                | `waiver_effect_on_paid_term`     | Recommendation: pause the clock and resume the unused days when the waiver ends.                                                                                           |
| Renewal and lapse grace after an annual term                                                                   | `renewal_or_lapse_grace`         | Recommendation: no automatic renewal at launch, a reminder before the end date and a short grace period.                                                                   |
| Does a co-guardian's pet waive the co-guardian's own membership?                                               | `co_guardian_waiver`             | Recommendation: yes while the co-guardian link is active, so no caregiver pays to care for a verified shelter pet. Weigh the risk of links added only to avoid membership. |
| Refunds                                                                                                        | `refund_terms`                   | Recommendation: decide with legal review before any billing work; consider pro rata refunds for annual terms.                                                              |
