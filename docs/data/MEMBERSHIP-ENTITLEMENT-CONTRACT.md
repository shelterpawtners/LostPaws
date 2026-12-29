# Membership entitlement contract (#582, #607, #766)

## Status

Synthetic pure logic in `src/lib/membership/`. It is not wired into the running app and has no database or UI. Every account is free, so it has no plans, prices or charges. This document authorizes nothing: no billing, price, plan offer or release.

## Owner decision 2026-12-29

Recorded from the founder's own words in chat on 2026-12-29 ([D-054](../DECISIONS.md#d-054--every-account-is-free-shelter-pet-benefits-follow-the-pet)). The code in `src/lib/membership/` follows these rules since #766.

- **Every account is free today.** Guardians are always free with no cost. Partners are free for now and pay only a transaction fee and a donation pledge. Vets and shelters are free. An account becomes paid only if a monthly or annual fee to register as a partner and make offers is turned on, which the founder expects perhaps in year 2 or 3.
- **No Guardian membership charge.** The 365 free days followed by $19.99 a year or $100 for life (Drive, 2026-12-24) is withdrawn. There is no annual, lifetime, renewal or Guardian refund term to build.
- **Benefits follow the pet.** What changes is standard pet versus shelter pet: a verified shelter pet unlocks the deeper, exclusive ShelterCARD discounts.
- **When the last verified shelter pet leaves:** the Guardian keeps shelter-pet benefits for **90 days after a rehoming** and **12 months after the pet's death**, then has standard-pet benefits. The account stays free throughout.
- **Co-Guardians (decided 2026-12-29):** a co-Guardian of a verified shelter pet gets its shelter-pet benefits while the co-Guardian link is active. Each offer's own limits still apply.
- **Window start (decided 2026-12-29):** the 90-day or 12-month window counts from the date of the rehoming or death, not the day it is recorded, so a late update does not extend benefits. Claims made inside the window stay valid.

## Rules in the code

- Adoption certification and pet-offer eligibility belong to each pet. Payment or another linked pet never certifies a pet.
- An account has shelter-pet benefits while at least one active, verified, living shelter pet is linked to it, by an own link or a co-Guardian link.
- After a verified shelter pet is rehomed or dies, the account keeps shelter-pet benefits for a window counted from the event date: 90 days with the rehoming day as day 1, or until the day before the first anniversary of the death (a 29 February death ends on 28 February). When several windows apply, the one that ends last wins.
- Otherwise the account has standard benefits. Losing shelter-pet benefits never removes free shelter rights or access to history.

## Interface

- `evaluateMembership({ asOf, pets })` returns the account's benefit tier.
- `certifyPet(facts)` takes one pet's own verification facts only.
- `graceThrough(departure)` returns the last day of shelter-pet benefits after a rehoming or death.

A pet's `departure` is `{ reason: "rehomed" | "died", on }`, where `on` is the event date. A rehoming ends the link; a death marks the pet deceased. Dates are `YYYY-MM-DD` calendar days compared in UTC, and the caller supplies `asOf`. Every outcome carries `accountFree: true`, `shelterPathFree: true` and `historyRetained: true`.

## States

First matching row wins.

| Status                 | When                                                                             | Note                              |
| ---------------------- | -------------------------------------------------------------------------------- | --------------------------------- |
| `invalid_input`        | Bad or future date, a departure that contradicts the pet, a death without a date | Typed `error` code                |
| `shelter`              | At least one pet counts, own or co-Guardian                                      | Lists the pets                    |
| `shelter_grace`        | A verified pet was rehomed or died and its window has not ended                  | Gives `graceThrough`              |
| `needs_owner_decision` | A linked pet's verification is `revoked` or `expired`                            | `verification_ended`, not guessed |
| `standard`             | Anything else                                                                    |                                   |

## Unresolved owner decision

| Question                                                                                                   | Code                 | Recommendation                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| A linked pet's shelter verification is revoked or expires, with no rehoming or death. Does a window apply? | `verification_ended` | Recommendation only, not approved: no window for a revoked verification (it was never valid); the 90-day window for an expired one. |
