import { describe, expect, it } from "vitest";
import { orderView, receive, totals } from "./ledger";
import { createMockProvider, type MockScenario } from "./mock-provider";
import { allFulfilled, apply, open, usd } from "./test-support";

function run(scenario: MockScenario, now = 0) {
  let id = 0;
  const provider = createMockProvider(() => `mock-${++id}`);
  const request = {
    orderKey: "order-1",
    amount: usd(7200),
    tender: { kind: "mock_tender" as const, scenario, delayMs: 500 },
  };
  provider.submitPayment(request, now);
  provider.submitPayment(request, now);
  return { provider, request };
}

function result(events: Parameters<typeof receive>[1][]) {
  const ledger = events.reduce(
    (current, event) => receive(current, event, 1).ledger,
    apply(open(), ...allFulfilled),
  );
  return {
    payment: orderView(ledger, "order-1").payment,
    fees: totals(ledger).fee.accruedMinor,
  };
}

describe("mock provider", () => {
  it.each([
    ["approve", 1, "captured", 400],
    ["replay", 2, "captured", 400],
    ["restate", 2, "captured", 400],
    ["decline", 1, "failed", 0],
    ["void", 1, "voided", 0],
  ] as const)("%s", (scenario, count, payment, fees) => {
    const events = run(scenario).provider.deliver(0);
    expect(events).toHaveLength(count);
    expect(result(events)).toEqual({ payment, fees });
  });

  it("delays delivery until the time passed in", () => {
    const { provider } = run("delay", 100);
    expect(provider.deliver(599)).toEqual([]);
    expect(provider.deliver(600)).toHaveLength(1);
    expect(provider.deliver(600)).toEqual([]);
  });

  it("emits one refund per refund id and refuses a changed request", () => {
    const { provider, request } = run("approve");
    const refund = {
      orderKey: "order-1",
      refundId: "rf-1",
      lineId: "a",
      amount: usd(1800),
    };
    provider.submitRefund(refund, 1);
    provider.submitRefund(refund, 2);
    expect(provider.deliver(2).map((e) => e.fact.type)).toEqual([
      "payment_captured",
      "line_refunded",
    ]);
    expect(() =>
      provider.submitPayment({ ...request, amount: usd(1) }, 3),
    ).toThrow("request_conflict");
    expect(() =>
      provider.submitRefund({ ...refund, amount: usd(1) }, 3),
    ).toThrow("request_conflict");
  });
});
