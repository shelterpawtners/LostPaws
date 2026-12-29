# Mock checkout contract

Issue #583. Code: `src/lib/commerce/`.

## Purpose

A small model of how one Guardian checkout with several offers is accounted for, so that the rules
can be tested before any real payment work is considered.

## Status

Synthetic only. Fictional accounts, fake tender, simulated events. It is not wired into the app, has
no database, network or provider connection, and authorizes nothing: not payments, not giving, not
any public statement to Guardians, businesses or shelters.

## Rules

- One cart is one customer payment. Each qualifying line completes and is attributed on its own.
- A line completes when the payment is captured and that line is fulfilled.
- Completion creates two separate entries owed by the line's Pawtner: a platform fee and a new
  shelter obligation (fixed amount, at least 100 minor units).
- Claims, clicks, unfulfilled lines and failed or voided payments create neither.
- Fees and obligations never change the Guardian's discount or total. Tax is a supplied snapshot.
- Percent discounts round half up; no line goes below zero. Amounts are integer minor units.
- Matching is a separate sponsor obligation. One campaign per order at most, limited by the
  per-order cap and the campaign's remaining cap. An exhausted cap gives the remainder or nothing.

## Worked example

Four offers priced 2000 with 10% off, in minor units. Example fee 100, obligation 100, no tax, and
a one-for-one match campaign with 250 remaining.

| Line  | Guardian pays | Pawtner fee | Pawtner shelter obligation | Sponsor match |
| ----- | ------------- | ----------- | -------------------------- | ------------- |
| A     | 1800          | 100         | 100                        | 100           |
| B     | 1800          | 100         | 100                        | 100           |
| C     | 1800          | 100         | 100                        | 50            |
| D     | 1800          | 100         | 100                        | 0             |
| Total | 7200, once    | 400         | 400                        | 250           |

## Events and states

The log is append-only. State is computed from it; corrections are new entries.

| Log entry        | Meaning                                                 |
| ---------------- | ------------------------------------------------------- |
| `order_opened`   | Cart, quote and campaign snapshot                       |
| `fact`           | An accepted event (list below)                          |
| `duplicate_fact` | The same fact under another event id; no effect         |
| `held`           | Arrived before its cause; retried automatically         |
| `rejected`       | Refused, with a reason code                             |
| `accrual`        | A fee, shelter obligation or match became owed          |
| `reversal`       | An accrual cancelled by a full refund before remittance |

Facts: payment captured, failed or voided; line fulfilled; line refunded; remitted (fee, shelter or
match); recipient confirmed (shelter or match); chargeback opened; chargeback closed won or lost.

- Money stages: accrued, then remitted, then recipient confirmed. Only confirmed money has been
  received by a shelter. Fee, shelter and match totals are always reported separately.
- A retried order key, a replayed event or a restated fact creates nothing new. A reused event id or
  business key with different content is rejected.
- Held reasons: awaiting payment, accrual, remittance or chargeback.
- A failed or voided payment is final for that order; a new attempt needs a new order key.
- Full line refund before anything on the line is remitted: fee, obligation and match are reversed.
- After any remittance on the line, or on a partial refund: the refund is recorded, the line shows
  `needs_policy_decision` and no numbers move.
- A lost chargeback flags the order. Won or lost, it moves no numbers.

## Interpretations to confirm

- Matching accrues line by line as lines complete, in completion order, against the caps.
- Reversing an obligation also reverses its match and frees that cap room. Orders already limited by
  the cap are not topped up.
- "Full" refund means the discounted line price, excluding tax.
- Remittance and confirmation must equal the accrued amount; instalments are not modeled.
- A remittance reported for a reversed obligation is rejected and kept in the log.

## Unresolved owner decisions

The config requires each of these to be passed in as `unresolved`; there is no default.

| Decision                        | Until decided                                  |
| ------------------------------- | ---------------------------------------------- |
| Refund vesting after remittance | Decided 2026-12-29 (D-056); not yet modeled    |
| Who bears nonrecoverable fees   | Decided 2026-12-29 (D-056); not yet modeled    |
| Who is the tax actor            | Decided 2026-12-29 (D-056), CPA to confirm     |
| Partial-refund proration        | Decided 2026-12-29 (D-056); not yet modeled    |
| Seller (Pawtner) cap shortfall  | Decided 2026-12-29, see below; not yet modeled |

Tax refunds and disputes over an open chargeback are also not modeled.

## Owner decision 2026-12-29: pledge budget shortfall ([D-055](../DECISIONS.md#d-055--when-a-pawtners-pledge-budget-runs-out-the-offer-pauses))

- Warn the Pawtner at 80% of the offer's monthly pledge budget.
- When the remaining budget cannot cover a full pledge, flag the offer in red as out of pledge budget with donations on hold, and stop the offer until the Pawtner adds a new budget. Never take a partial pledge.
- Guardians can ask the Pawtner to refill the budget so the offer can resume.
- Open before build: the refill payment path (counsel and CPA review, because ShelterPawtners would hold pledge money) and the form of the Guardian request.

## Owner decisions 2026-12-29: refunds, fees and tax ([D-056](../DECISIONS.md#d-056--checkout-money-fees-partial-refunds-refunds-after-a-pledge-is-paid-and-tax))

- Card fees not returned on a refund or a lost dispute: the Pawtner pays.
- Partial refund: the $1 pledge and the $1 platform fee stay whole; only a full refund cancels them.
- Full refund after the pledge was paid to the shelter: the shelter keeps it and the Pawtner bears it.
- Tax: each Pawtner collects and files its own sales tax as the seller; a CPA confirms before any checkout is built.
