import { describe, expect, it } from "vitest";
import { quoteOrder } from "./checkout";
import { createLedger, openOrder } from "./ledger";
import { CommerceError, sumMinor } from "./money";
import { EXAMPLE_CONFIG } from "./mock-provider";
import { campaign, line, order, usd } from "./test-support";

const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as CommerceError).code;
  }
  return "no_error";
};
const quote = (over = {}) => quoteOrder(order(over), EXAMPLE_CONFIG);
const one = (over: Parameters<typeof line>[1]) => ({
  lines: [line("a", over)],
});

describe("quote", () => {
  it("adds only caller-supplied tax and never adds fees or obligations", () => {
    const tax = { jurisdiction: "J", rateVersion: "v1", amount: usd(432) };
    expect(quote({ tax })).toMatchObject({
      subtotalMinor: 8000,
      discountMinor: 800,
      taxMinor: 432,
      totalMinor: 7632,
    });
    const without = quote({
      lines: ["a", "b", "c", "d"].map((id) =>
        line(id, { qualifies: false, obligation: undefined }),
      ),
    });
    const larger = quote({
      lines: ["a", "b", "c", "d"].map((id) =>
        line(id, { obligation: usd(900) }),
      ),
    });
    expect(without.totalMinor).toBe(7200);
    expect(larger.totalMinor).toBe(7200);
    expect(larger.lines).toEqual(without.lines);
  });

  it("rounds percent discounts half up and never goes below zero", () => {
    const net = (price: number, discount: Parameters<typeof line>[1]) =>
      quote(one({ price: usd(price), ...discount })).totalMinor;
    expect(net(5, { discount: { kind: "percent", bps: 1000 } })).toBe(4);
    expect(net(4, { discount: { kind: "percent", bps: 1000 } })).toBe(4);
    expect(net(500, { discount: { kind: "amount", amount: usd(900) } })).toBe(
      0,
    );
    expect(
      net(Number.MAX_SAFE_INTEGER, {
        discount: { kind: "percent", bps: 10_000 },
      }),
    ).toBe(0);
  });

  it.each([1.5, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    "rejects %s as money",
    (minor) => {
      expect(code(() => quote(one({ price: usd(minor) })))).toBe(
        "invalid_money",
      );
    },
  );

  it("rejects mixed currency, unsafe sums and bad input", () => {
    const eur = { currency: "EUR", minor: 100 };
    expect(code(() => quote(one({ price: eur })))).toBe("currency_mismatch");
    expect(code(() => quote(one({ obligation: eur })))).toBe(
      "currency_mismatch",
    );
    expect(code(() => sumMinor([Number.MAX_SAFE_INTEGER, 1]))).toBe(
      "invalid_money",
    );
    expect(
      code(() => quote(one({ discount: { kind: "percent", bps: 10_001 } }))),
    ).toBe("invalid_discount");
    expect(code(() => quote({ lines: [] }))).toBe("invalid_order");
    expect(code(() => quote({ lines: [line("a"), line("a")] }))).toBe(
      "invalid_order",
    );
  });

  it("enforces the obligation minimum on qualifying lines", () => {
    expect(code(() => quote(one({ obligation: usd(99) })))).toBe(
      "obligation_below_minimum",
    );
    expect(code(() => quote(one({ obligation: undefined })))).toBe(
      "obligation_below_minimum",
    );
    expect(code(() => quote(one({ obligation: usd(250) })))).toBe("no_error");
  });

  it("refuses a config below the floor or without the open policies", () => {
    expect(
      code(() =>
        createLedger({ ...EXAMPLE_CONFIG, minimumObligationMinor: 99 }),
      ),
    ).toBe("obligation_below_minimum");
    expect(
      code(() =>
        createLedger({ ...EXAMPLE_CONFIG, policy: undefined as never }),
      ),
    ).toBe("policy_missing");
    expect(
      code(() =>
        createLedger({
          ...EXAMPLE_CONFIG,
          policy: {
            ...EXAMPLE_CONFIG.policy,
            partialRefundProration: "prorate" as never,
          },
        }),
      ),
    ).toBe("policy_missing");
  });
});

describe("opening an order", () => {
  const start = createLedger(EXAMPLE_CONFIG);
  const first = openOrder(start, order(), 1);

  it("is idempotent by order key and rejects a different cart", () => {
    expect(openOrder(first.ledger, order(), 9)).toMatchObject({
      status: "duplicate",
      ledger: first.ledger,
    });
    expect(
      code(() => openOrder(first.ledger, order({ lines: [line("a")] }), 9)),
    ).toBe("order_conflict");
    expect(start.entries).toHaveLength(0);
  });

  it("does not stack match campaigns or redefine one", () => {
    const two = [campaign(), campaign({ campaignId: "match-2" })];
    expect(
      code(() => openOrder(start, order({ matchCampaigns: two }), 1)),
    ).toBe("stacked_match");
    const matched = openOrder(
      start,
      order({ matchCampaigns: [campaign()] }),
      1,
    );
    const changed = order({
      orderKey: "order-2",
      matchCampaigns: [campaign({ cap: usd(5) })],
    });
    expect(code(() => openOrder(matched.ledger, changed, 2))).toBe(
      "campaign_conflict",
    );
  });
});
