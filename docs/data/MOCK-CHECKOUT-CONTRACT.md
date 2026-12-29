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

| Log entry        | Meaning                                                  |
| ---------------- | -------------------------------------------------------- |
| `order_opened`   | Cart, quote and campaign snapshot                        |
| `fact`           | An accepted event (list below)                           |
| `duplicate_fact` | The same fact under another event id; no effect          |
| `held`           | Arrived before its cause; retried automatically          |
| `rejected`       | Refused, with a reason code                              |
| `accrual`        | A fee, shelter obligation or match became owed           |
| `reversal`       | An accrual cancelled by a full refund before remittance  |
| `kept`           | A remitted amount that stays after a full refund (D-056) |

Facts: payment captured, failed or voided; line fulfilled; line refunded; remitted (fee, shelter or
match); recipient confirmed (shelter or match); chargeback opened; chargeback closed won or lost.

- Money stages: accrued, then remitted, then recipient confirmed. Only confirmed money has been
  received by a shelter. Fee, shelter and match totals are always reported separately.
- A retried order key, a replayed event or a restated fact creates nothing new. A reused event id or
  business key with different content is rejected.
- Held reasons: awaiting payment, accrual, remittance or chargeback.
- A failed or voided payment is final for that order; a new attempt needs a new order key.
- Full line refund: each fee, obligation or match not yet remitted is reversed. Each one already
  remitted stays with its recipient, marked `keptAfterRefund` and borne by its payer (D-056). A
  shelter is never asked to return a pledge.
- Partial refund: the refund is recorded and the pledge and fee stay whole (D-056).
- A dispute the Pawtner loses for the whole order total works like a full refund of every line,
  with reasons `dispute_lost_before_remittance` and `dispute_lost_after_remittance` (D-057). A
  dispute lost for less than the total works like a partial refund: nothing moves. A won dispute
  moves nothing. Card fees not returned are owed by the Pawtner (`cardFeesOwedBy`).
- Tax: the Pawtner is the seller and tax actor; the order view says `cpaConfirmed: false`. Only the
  supplied snapshot is stored.
- Pledge budgets (D-055): every qualifying line names a `pledgeBudget` (`budgetId` and amount). A
  budget id never changes amount; a refill or a new month is a new id. Opening an order reserves its
  pledges. `pledgeBudgetView` warns at 80% reserved and shows `paused` with donations on hold once
  the rest cannot cover a full pledge. Opening an order that would exceed the budget is refused, so
  no partial pledge is created. A failed or voided payment, or a reversal, releases its reservation.

## Interpretations to confirm

- Matching accrues line by line as lines complete, in completion order, against the caps.
- Reversing an obligation also reverses its match and frees that cap room. Orders already limited by
  the cap are not topped up.
- "Full" refund means the discounted line price, excluding tax.
- Remittance and confirmation must equal the accrued amount; instalments are not modeled.
- A remittance reported for a reversed obligation is rejected and kept in the log.
- After a full refund, a platform fee or sponsor match that was already remitted also stays put,
  like the pledge. D-056 decides this for the pledge only.
- A pledge is reserved against its budget when the order opens, not when the line completes, so a
  paid order can never find its budget gone.

## Owner policies

The config must state each policy exactly as `CHECKOUT_POLICIES` in `checkout.ts` defines it.

| Decision                        | Status                                     |
| ------------------------------- | ------------------------------------------ |
| Refund vesting after remittance | Decided 2026-12-29 (D-056); modeled        |
| Who bears nonrecoverable fees   | Decided 2026-12-29 (D-056); modeled        |
| Who is the tax actor            | Decided 2026-12-29 (D-056); CPA to confirm |
| Partial-refund proration        | Decided 2026-12-29 (D-056); modeled        |
| Seller (Pawtner) cap shortfall  | Decided 2026-12-29 (D-055); modeled        |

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
