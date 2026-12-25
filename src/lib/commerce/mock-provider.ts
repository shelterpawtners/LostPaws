// SYNTHETIC ONLY: an in-memory stand-in for a checkout provider. No live
// payments, no network, no keys. Events are unsigned fakes built for tests.
import type { CheckoutConfig } from "./checkout";
import type { Fact, ProviderEvent } from "./ledger";
import { fail, type Money } from "./money";

export const EXAMPLE_CONFIG: CheckoutConfig = {
  currency: "USD",
  platformFeeMinor: 100,
  minimumObligationMinor: 100,
  policy: {
    refundVestingAfterRemittance: "unresolved",
    nonrecoverableFeeBearer: "unresolved",
    taxActor: "unresolved",
    partialRefundProration: "unresolved",
    sellerCapShortfall: "unresolved",
  },
};

export type MockScenario =
  | "approve"
  | "decline"
  | "void"
  /** The same event delivered twice. */
  | "replay"
  /** The same fact under a second event id. */
  | "restate"
  | "delay";

export type MockTender = {
  kind: "mock_tender";
  scenario: MockScenario;
  delayMs?: number;
};

export type PaymentRequest = {
  orderKey: string;
  amount: Money;
  tender: MockTender;
};
export type RefundRequest = {
  orderKey: string;
  refundId: string;
  lineId: string;
  amount: Money;
};

export interface CheckoutProvider {
  submitPayment(request: PaymentRequest, now: number): void;
  submitRefund(request: RefundRequest, now: number): void;
  /** Events due at `now`, each handed out once. */
  deliver(now: number): ProviderEvent[];
}

export function createMockProvider(
  nextEventId: () => string,
): CheckoutProvider {
  const requests = new Map<string, string>();
  let queue: { dueAt: number; event: ProviderEvent }[] = [];

  /** False for a retry of a request already taken; a changed retry throws. */
  const isNew = (key: string, request: unknown) => {
    const print = JSON.stringify(request);
    const seen = requests.get(key);
    if (seen !== undefined && seen !== print) fail("request_conflict");
    requests.set(key, print);
    return seen === undefined;
  };
  const emit = (orderKey: string, fact: Fact, dueAt: number) => {
    const event = { orderKey, eventId: nextEventId(), fact };
    queue.push({ dueAt, event });
    return event;
  };

  return {
    submitPayment(request, now) {
      const { orderKey, amount, tender } = request;
      if (!isNew(`payment:${orderKey}`, request)) return;
      const fact: Fact =
        tender.scenario === "decline"
          ? { type: "payment_failed" }
          : tender.scenario === "void"
            ? { type: "payment_voided" }
            : { type: "payment_captured", amount };
      const dueAt =
        tender.scenario === "delay" ? now + (tender.delayMs ?? 0) : now;
      const event = emit(orderKey, fact, dueAt);
      if (tender.scenario === "replay") queue.push({ dueAt, event });
      if (tender.scenario === "restate") emit(orderKey, fact, dueAt);
    },
    submitRefund(request, now) {
      const { orderKey, refundId, lineId, amount } = request;
      if (!isNew(`refund:${orderKey}:${refundId}`, request)) return;
      emit(orderKey, { type: "line_refunded", refundId, lineId, amount }, now);
    },
    deliver(now) {
      const due = queue.filter((item) => item.dueAt <= now);
      queue = queue.filter((item) => item.dueAt > now);
      return due.map((item) => item.event);
    },
  };
}
