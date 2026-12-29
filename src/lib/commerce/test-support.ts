// SYNTHETIC TEST DATA ONLY: fictional accounts and fake tender. No live payments.
import { EXAMPLE_CONFIG } from "./mock-provider";
import {
  createLedger,
  openOrder,
  receive,
  type Fact,
  type Ledger,
} from "./ledger";
import type { CartLine, MatchCampaign, OrderRequest } from "./checkout";

export const usd = (minor: number) => ({ currency: "USD", minor });

export const line = (id: string, over: Partial<CartLine> = {}): CartLine => ({
  lineId: id,
  offerId: `offer-${id}`,
  pawtnerOrgId: `pawtner-${id}`,
  price: usd(2000),
  discount: { kind: "percent", bps: 1000 },
  qualifies: true,
  obligation: usd(100),
  pledgeBudget: { budgetId: `budget-${id}`, amount: usd(10_000) },
  ...over,
});

export const order = (over: Partial<OrderRequest> = {}): OrderRequest => ({
  orderKey: "order-1",
  guardianAccountId: "guardian-fictional",
  shelterOrgId: "shelter-fictional",
  lines: [line("a"), line("b"), line("c"), line("d")],
  tax: {
    jurisdiction: "Fictional County",
    rateVersion: "test-1",
    amount: usd(0),
  },
  ...over,
});

export const campaign = (over: Partial<MatchCampaign> = {}): MatchCampaign => ({
  campaignId: "match-1",
  sponsorOrgId: "sponsor-fictional",
  cap: usd(10_000),
  perOrderCap: usd(10_000),
  matchBps: 10_000,
  ...over,
});

export const open = (
  request = order(),
  ledger = createLedger(EXAMPLE_CONFIG),
) => openOrder(ledger, request, 1).ledger;

let counter = 0;
export function send(
  ledger: Ledger,
  fact: Fact,
  eventId = `evt-${++counter}`,
  orderKey = "order-1",
) {
  return receive(ledger, { orderKey, eventId, fact }, 2);
}

export function apply(ledger: Ledger, ...facts: Fact[]) {
  return facts.reduce((current, fact) => send(current, fact).ledger, ledger);
}

export const captured = (minor = 7200): Fact => ({
  type: "payment_captured",
  amount: usd(minor),
});
export const fulfilled = (lineId: string): Fact => ({
  type: "line_fulfilled",
  lineId,
});
export const allFulfilled = ["a", "b", "c", "d"].map(fulfilled);
export const refunded = (
  lineId: string,
  minor = 1800,
  refundId = `refund-${lineId}-${minor}`,
): Fact => ({
  type: "line_refunded",
  refundId,
  lineId,
  amount: usd(minor),
});
export const remitted = (
  lineId: string,
  kind: "fee" | "shelter" | "match" = "shelter",
  minor = 100,
): Fact => ({ type: "remitted", lineId, kind, amount: usd(minor) });
export const confirmed = (
  lineId: string,
  kind: "shelter" | "match" = "shelter",
  minor = 100,
): Fact => ({ type: "recipient_confirmed", lineId, kind, amount: usd(minor) });
