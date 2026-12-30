import { describe, expect, it } from "vitest";
import {
  createLedger,
  heldEvents,
  openOrder,
  orderView,
  pledgeBudgetView,
  totals,
} from "./ledger";
import { EXAMPLE_CONFIG } from "./mock-provider";
import {
  allFulfilled,
  apply,
  campaign,
  captured,
  confirmed,
  fulfilled,
  line,
  open,
  order,
  refunded,
  remitted,
  send,
  usd,
} from "./test-support";

const nothing = {
  fee: { accruedMinor: 0, remittedMinor: 0 },
  shelter: { accruedMinor: 0, remittedMinor: 0, confirmedMinor: 0 },
  match: { accruedMinor: 0, remittedMinor: 0, confirmedMinor: 0 },
};
const paid = () => apply(open(), captured(), ...allFulfilled);
const accruals = (ledger: ReturnType<typeof open>) =>
  ledger.entries.filter((entry) => entry.type === "accrual");

describe("completion", () => {
  it("turns one payment into four fees and four obligations", () => {
    const ledger = paid();
    expect(
      ledger.entries.filter(
        (e) => e.type === "fact" && e.fact.type === "payment_captured",
      ),
    ).toHaveLength(1);
    const own = accruals(ledger).map((e) => `${e.lineId}:${e.kind}`);
    expect(own.filter((key) => key.endsWith(":fee"))).toHaveLength(4);
    expect(own.filter((key) => key.endsWith(":shelter"))).toHaveLength(4);
    expect(totals(ledger).fee.accruedMinor).toBe(400);
    expect(totals(ledger).shelter.accruedMinor).toBe(400);
    expect(totals(ledger, { pawtnerOrgId: "pawtner-b" })).toMatchObject({
      fee: { accruedMinor: 100 },
      shelter: { accruedMinor: 100 },
    });
    expect(orderView(ledger, "order-1").quote.totalMinor).toBe(7200);
  });

  it("creates nothing for a claim, or for payment without completion", () => {
    expect(totals(open())).toMatchObject(nothing);
    expect(totals(apply(open(), ...allFulfilled))).toMatchObject(nothing);
    expect(totals(apply(open(), captured()))).toMatchObject(nothing);
  });

  it.each(["payment_failed", "payment_voided"] as const)(
    "creates nothing after %s and refuses a later capture",
    (type) => {
      const ledger = apply(open(), { type }, ...allFulfilled);
      const late = send(ledger, captured());
      expect(late).toMatchObject({
        status: "rejected",
        code: "fact_conflict",
      });
      expect(totals(late.ledger)).toMatchObject(nothing);
      expect(send(ledger, refunded("a"))).toMatchObject({
        code: "payment_not_captured",
      });
    },
  );

  it("accrues only qualifying lines, and only as they are fulfilled", () => {
    const lines = [
      line("a"),
      line("b", { qualifies: false }),
      line("c"),
      line("d"),
    ];
    const ledger = apply(
      open(order({ lines })),
      captured(),
      fulfilled("a"),
      fulfilled("b"),
    );
    expect(accruals(ledger).map((e) => e.lineId)).toEqual(["a", "a"]);
    expect(totals(apply(ledger, fulfilled("c"))).fee.accruedMinor).toBe(200);
    expect(send(ledger, remitted("b"))).toMatchObject({
      code: "not_qualifying",
    });
  });

  it("rejects a wrong amount, currency, line or order", () => {
    const ledger = open();
    expect(send(ledger, captured(1))).toMatchObject({
      code: "amount_mismatch",
    });
    expect(
      send(ledger, {
        type: "payment_captured",
        amount: { currency: "EUR", minor: 7200 },
      }),
    ).toMatchObject({ code: "currency_mismatch" });
    expect(send(ledger, captured(7200.5))).toMatchObject({
      code: "invalid_money",
    });
    expect(send(ledger, fulfilled("z"))).toMatchObject({
      code: "unknown_line",
    });
    expect(send(ledger, captured(), "evt-x", "order-9")).toMatchObject({
      code: "unknown_order",
    });
  });
});

describe("replays", () => {
  const base = send(apply(open(), ...allFulfilled), captured(), "pay-1");

  it("ignores the same event and the same fact under a new id", () => {
    const again = send(base.ledger, captured(), "pay-1");
    expect(again.status).toBe("duplicate");
    expect(again.ledger).toBe(base.ledger);
    const renamed = send(base.ledger, captured(), "pay-2");
    expect(renamed.status).toBe("duplicate");
    expect(accruals(renamed.ledger)).toHaveLength(8);
    expect(send(renamed.ledger, fulfilled("a"), "pay-2")).toMatchObject({
      code: "event_conflict",
    });
  });

  it("rejects a reused event id with a different payload", () => {
    const conflict = send(base.ledger, captured(1), "pay-1");
    expect(conflict).toMatchObject({
      status: "rejected",
      code: "event_conflict",
    });
    expect(totals(conflict.ledger)).toEqual(totals(base.ledger));
    expect(conflict.ledger.entries.at(-1)?.type).toBe("rejected");
  });

  it("never edits an earlier entry", () => {
    const next = apply(base.ledger, refunded("a"));
    expect(next.entries.slice(0, base.ledger.entries.length)).toEqual(
      base.ledger.entries,
    );
  });
});

describe("out of order", () => {
  it("holds with a reason and applies once the cause arrives", () => {
    let ledger = apply(open(), confirmed("a"), remitted("a"), refunded("b"));
    expect(heldEvents(ledger).map((held) => held.code)).toEqual([
      "awaiting_accrual",
      "awaiting_accrual",
      "awaiting_payment",
    ]);
    expect(totals(ledger)).toMatchObject(nothing);
    ledger = apply(ledger, fulfilled("a"), captured());
    expect(heldEvents(ledger)).toEqual([]);
    expect(totals(ledger).shelter).toEqual({
      accruedMinor: 100,
      remittedMinor: 100,
      confirmedMinor: 100,
    });
    expect(orderView(ledger, "order-1").lines.b.refundedMinor).toBe(1800);
  });

  it("treats a redelivered held event as a duplicate", () => {
    const held = send(open(), remitted("a"), "r-1");
    expect(held).toMatchObject({ status: "held", code: "awaiting_accrual" });
    expect(send(held.ledger, remitted("a"), "r-1").status).toBe("duplicate");
    expect(send(held.ledger, remitted("b"), "r-1").code).toBe("event_conflict");
  });
});

describe("remittance stages", () => {
  it("counts received money only after recipient confirmation", () => {
    let ledger = paid();
    expect(totals(ledger).shelter).toEqual({
      accruedMinor: 400,
      remittedMinor: 0,
      confirmedMinor: 0,
    });
    expect(send(ledger, confirmed("a"))).toMatchObject({
      status: "held",
      code: "awaiting_remittance",
    });
    ledger = apply(ledger, remitted("a"), remitted("b"), confirmed("a"));
    expect(totals(ledger).shelter).toEqual({
      accruedMinor: 400,
      remittedMinor: 200,
      confirmedMinor: 100,
    });
    expect(totals(ledger).fee).toEqual({
      accruedMinor: 400,
      remittedMinor: 0,
    });
    expect(Object.keys(totals(ledger)).sort()).toEqual([
      "currency",
      "fee",
      "match",
      "shelter",
    ]);
    expect(send(ledger, remitted("c", "shelter", 50))).toMatchObject({
      code: "amount_mismatch",
    });
  });
});

describe("matching", () => {
  const matched = (over = {}, orderKey = "order-1") =>
    order({ orderKey, matchCampaigns: [campaign(over)] });
  const complete = (ledger: ReturnType<typeof open>, key: string) =>
    [captured(), ...allFulfilled].reduce(
      (current, fact, i) => send(current, fact, `${key}-${i}`, key).ledger,
      ledger,
    );

  it("is a separate sponsor obligation across the qualifying lines", () => {
    const ledger = complete(open(matched()), "order-1");
    expect(totals(ledger).match.accruedMinor).toBe(400);
    expect(totals(ledger).shelter.accruedMinor).toBe(400);
    expect(
      accruals(ledger)
        .filter((e) => e.kind === "match")
        .every((e) => e.payerOrgId === "sponsor-fictional"),
    ).toBe(true);
  });

  it("respects the per-order cap", () => {
    const ledger = complete(
      open(matched({ perOrderCap: usd(250) })),
      "order-1",
    );
    expect(totals(ledger).match.accruedMinor).toBe(250);
  });

  it("never exceeds the campaign cap across orders", () => {
    const cap = { cap: usd(550) };
    let ledger = open(matched(cap));
    for (const key of ["order-2", "order-3"])
      ledger = open(matched(cap, key), ledger);
    for (const key of ["order-3", "order-1", "order-2"])
      ledger = complete(ledger, key);
    const match = (orderKey: string) =>
      totals(ledger, { orderKey }).match.accruedMinor;
    expect([match("order-3"), match("order-1"), match("order-2")]).toEqual([
      400, 150, 0,
    ]);
    expect(totals(ledger).shelter.accruedMinor).toBe(1200);
    expect(accruals(ledger).every((e) => e.amountMinor > 0)).toBe(true);
  });

  it("returns headroom only through an appended reversal", () => {
    const ledger = apply(complete(open(matched()), "order-1"), refunded("a"));
    expect(totals(ledger).match.accruedMinor).toBe(300);
    expect(
      ledger.entries.filter((e) => e.type === "reversal").map((e) => e.kind),
    ).toEqual(["fee", "shelter", "match"]);
  });
});

describe("refunds and chargebacks", () => {
  const view = (ledger: ReturnType<typeof open>) =>
    orderView(ledger, "order-1");

  it("reverses a full line refund before remittance", () => {
    const ledger = apply(paid(), refunded("a"));
    expect(totals(ledger).fee.accruedMinor).toBe(300);
    expect(totals(ledger).shelter.accruedMinor).toBe(300);
    expect(view(ledger).lines.a.shelter?.stage).toBe("reversed");
    expect(send(ledger, remitted("a"))).toMatchObject({
      code: "obligation_reversed",
    });
  });

  it("does not accrue a line refunded before fulfillment", () => {
    const ledger = apply(open(), captured(), refunded("a"), fulfilled("a"));
    expect(totals(ledger)).toMatchObject(nothing);
  });

  it("keeps a remitted fee and reverses the unremitted pledge on a full refund", () => {
    const ledger = apply(paid(), remitted("a", "fee"), refunded("a"));
    expect(totals(ledger).fee.accruedMinor).toBe(400);
    expect(totals(ledger).shelter.accruedMinor).toBe(300);
    expect(view(ledger).lines.a.fee).toMatchObject({
      stage: "remitted",
      keptAfterRefund: true,
    });
    expect(view(ledger).lines.a.shelter?.stage).toBe("reversed");
  });

  it("leaves a remitted pledge with the shelter after a full refund (D-056)", () => {
    const before = apply(paid(), remitted("a"), confirmed("a"));
    const after = apply(before, refunded("a"));
    expect(totals(after).shelter).toEqual(totals(before).shelter);
    expect(view(after).lines.a.shelter).toMatchObject({
      stage: "confirmed",
      keptAfterRefund: true,
    });
    const kept = after.entries.filter((e) => e.type === "kept");
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ kind: "shelter", payerOrgId: "pawtner-a" });
    // The unremitted fee on the same line is cancelled.
    expect(view(after).lines.a.fee?.stage).toBe("reversed");
  });

  it("keeps the pledge and fee whole on a partial refund (D-056)", () => {
    const partial = apply(paid(), refunded("a", 800));
    expect(totals(partial)).toEqual(totals(paid()));
    expect(send(partial, refunded("a", 1001))).toMatchObject({
      code: "refund_exceeds_line",
    });
    const rest = apply(partial, refunded("a", 1000));
    expect(totals(rest).fee.accruedMinor).toBe(300);
    expect(totals(rest).shelter.accruedMinor).toBe(300);
  });

  it("counts a repeated refund id once", () => {
    const fact = refunded("a", 800, "rf-1");
    const ledger = apply(paid(), fact, fact);
    expect(view(ledger).lines.a.refundedMinor).toBe(800);
    expect(send(ledger, refunded("a", 900, "rf-1"))).toMatchObject({
      code: "fact_conflict",
    });
  });

  const dispute = (outcome: "won" | "lost", minor = 7200) => [
    {
      type: "chargeback_opened" as const,
      chargebackId: "cb-1",
      amount: usd(minor),
    },
    { type: "chargeback_closed" as const, chargebackId: "cb-1", outcome },
  ];

  it("moves no numbers when the business wins a dispute", () => {
    const ledger = apply(paid(), ...dispute("won"));
    expect(view(ledger).chargebacks).toEqual({ "cb-1": "won" });
    expect(totals(ledger)).toEqual(totals(paid()));
  });

  it("treats a dispute lost on the whole order like a full refund (D-057)", () => {
    const before = apply(paid(), remitted("a"));
    const after = apply(before, ...dispute("lost"));
    expect(view(after).cardFeesOwedBy).toBe("pawtner");
    // Line a's pledge was remitted, so the shelter keeps it.
    expect(view(after).lines.a.shelter).toMatchObject({
      stage: "remitted",
      keptAfterRefund: true,
    });
    // Everything not yet remitted is cancelled.
    expect(totals(after).fee.accruedMinor).toBe(0);
    expect(totals(after).shelter.accruedMinor).toBe(100);
    expect(
      after.entries
        .filter((e) => e.type === "reversal" || e.type === "kept")
        .every((e) => "reason" in e && e.reason.startsWith("dispute_lost")),
    ).toBe(true);
  });

  it("treats a dispute lost on part of the order like a partial refund", () => {
    const ledger = apply(paid(), ...dispute("lost", 1800));
    expect(totals(ledger)).toEqual(totals(paid()));
  });

  it("accrues nothing for a line fulfilled after a lost dispute", () => {
    const ledger = apply(
      open(),
      captured(),
      ...dispute("lost"),
      ...allFulfilled,
    );
    expect(totals(ledger)).toMatchObject(nothing);
  });

  it("states the tax role without computing tax", () => {
    expect(view(paid()).tax).toEqual({ actor: "pawtner", cpaConfirmed: false });
  });

  it("starts empty", () => {
    expect(totals(createLedger(EXAMPLE_CONFIG))).toMatchObject(nothing);
  });
});

describe("pledge budgets (D-055)", () => {
  const budget = (minor: number, budgetId = "budget-shared") => ({
    budgetId,
    amount: usd(minor),
  });
  const shared = (key: string, minor: number, budgetId?: string) =>
    order({
      orderKey: key,
      lines: [line("a", { pledgeBudget: budget(minor, budgetId) })],
    });
  const openAll = (minor: number, count: number) => {
    let ledger = createLedger(EXAMPLE_CONFIG);
    for (let i = 1; i <= count; i++)
      ledger = openOrder(ledger, shared(`order-${i}`, minor), i).ledger;
    return ledger;
  };

  it("warns the Pawtner once 80% of the budget is used", () => {
    expect(pledgeBudgetView(openAll(500, 3), "budget-shared")).toMatchObject({
      reservedMinor: 300,
      warning: false,
      status: "open",
    });
    expect(pledgeBudgetView(openAll(500, 4), "budget-shared")).toMatchObject({
      reservedMinor: 400,
      remainingMinor: 100,
      warning: true,
      status: "open",
    });
  });

  it("pauses the offer with donations on hold instead of a partial pledge", () => {
    // 40 cents left of a $50 budget with $1 pledges.
    const ledger = openAll(4940, 49);
    expect(pledgeBudgetView(ledger, "budget-shared")).toMatchObject({
      remainingMinor: 40,
      status: "paused",
      donationsOnHold: true,
    });
    expect(() => openOrder(ledger, shared("order-50", 4940), 50)).toThrowError(
      "pledge_budget_exhausted",
    );
  });

  it("counts every qualifying line in one cart against the budget", () => {
    const request = order({
      lines: [
        line("a", { pledgeBudget: budget(150) }),
        line("b", { pledgeBudget: budget(150) }),
      ],
    });
    expect(() =>
      openOrder(createLedger(EXAMPLE_CONFIG), request, 1),
    ).toThrowError("pledge_budget_exhausted");
  });

  it("lets a new budget lift the pause", () => {
    const ledger = openAll(100, 1);
    expect(pledgeBudgetView(ledger, "budget-shared").status).toBe("paused");
    const refilled = openOrder(ledger, shared("order-2", 5000, "budget-2"), 2);
    expect(refilled.status).toBe("opened");
    expect(pledgeBudgetView(refilled.ledger, "budget-2").status).toBe("open");
  });

  it("releases a reservation when the payment fails", () => {
    const ledger = apply(open(shared("order-1", 100)), {
      type: "payment_failed",
    });
    expect(pledgeBudgetView(ledger, "budget-shared")).toMatchObject({
      reservedMinor: 0,
      status: "open",
    });
  });

  it("refuses a budget id that changes amount, or a qualifying line without one", () => {
    const ledger = openAll(500, 1);
    expect(() => openOrder(ledger, shared("order-2", 600), 2)).toThrowError(
      "budget_conflict",
    );
    const bare = order({ lines: [line("a", { pledgeBudget: undefined })] });
    expect(() => openOrder(createLedger(EXAMPLE_CONFIG), bare, 1)).toThrowError(
      "budget_missing",
    );
  });
});
