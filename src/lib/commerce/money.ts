// SYNTHETIC ONLY: mock checkout domain. No live payments, no real money.

export type Money = { currency: string; minor: number };

export type CommerceErrorCode =
  | "invalid_money"
  | "currency_mismatch"
  | "invalid_discount"
  | "invalid_order"
  | "obligation_below_minimum"
  | "policy_missing"
  | "stacked_match"
  | "campaign_conflict"
  | "order_conflict"
  | "request_conflict"
  | "unknown_order"
  | "unknown_line"
  | "not_qualifying"
  | "amount_mismatch"
  | "event_conflict"
  | "fact_conflict"
  | "payment_not_captured"
  | "refund_exceeds_line"
  | "obligation_reversed"
  | "budget_missing"
  | "budget_conflict"
  | "pledge_budget_exhausted"
  | "unknown_budget";

export class CommerceError extends Error {
  constructor(readonly code: CommerceErrorCode) {
    super(code);
  }
}

export function fail(code: CommerceErrorCode): never {
  throw new CommerceError(code);
}

/** A non-negative safe integer count of minor units. */
export function minorUnits(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) fail("invalid_money");
  return value;
}

export function moneyIn(currency: string, money: Money): number {
  if (money.currency !== currency) fail("currency_mismatch");
  return minorUnits(money.minor);
}

export function sumMinor(values: readonly number[]): number {
  return values.reduce((total, value) => minorUnits(total + value), 0);
}

/** `amount * bps / 10000`, exact, rounded half up or down. */
export function portion(
  amount: number,
  bps: number,
  rounding: "half_up" | "down",
): number {
  const bias = rounding === "half_up" ? 5000n : 0n;
  return Number((BigInt(amount) * BigInt(bps) + bias) / 10_000n);
}
