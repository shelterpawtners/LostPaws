// SYNTHETIC ONLY: mock checkout domain. No live payments, no real money.
import { fail, moneyIn, portion, sumMinor, type Money } from "./money";

/** Founder floor for a Pawtner-funded shelter obligation. */
export const OBLIGATION_FLOOR_MINOR = 100;

/**
 * Owner decisions D-055 and D-056 (2026-12-29). The config must state each one
 * exactly, so a change of policy is a visible code change.
 */
export const CHECKOUT_POLICIES = {
  /** A pledge already remitted stays with the shelter; the Pawtner bears it. */
  refundVestingAfterRemittance: "shelter_keeps_pawtner_bears",
  /** Card fees not returned on a refund or a lost dispute. */
  nonrecoverableFeeBearer: "pawtner",
  /** The Pawtner is the seller; a CPA has not yet confirmed it. */
  taxActor: "pawtner_seller_cpa_pending",
  /** A partial refund keeps the pledge and platform fee whole. */
  partialRefundProration: "pledge_and_fee_whole",
  /** Warn at 80% of a pledge budget; pause the offer before a short pledge. */
  sellerCapShortfall: "pause_offer_warn_at_80_percent",
} as const;

export type CheckoutPolicies = typeof CHECKOUT_POLICIES;

/** Share of a pledge budget at which the Pawtner is warned, in basis points. */
export const BUDGET_WARNING_BPS = 8_000;

export type CheckoutConfig = {
  currency: string;
  platformFeeMinor: number;
  minimumObligationMinor: number;
  policy: CheckoutPolicies;
};

export type Discount =
  { kind: "amount"; amount: Money } | { kind: "percent"; bps: number };

/**
 * The Pawtner's pledge budget for an offer. A new budget (a refill or a new
 * month) is a new `budgetId`; an id never changes amount.
 */
export type PledgeBudget = { budgetId: string; amount: Money };

/** One offer in the cart. Each line completes and is attributed on its own. */
export type CartLine = {
  lineId: string;
  offerId: string;
  pawtnerOrgId: string;
  price: Money;
  discount: Discount;
  /** Decided by the caller's eligibility rules. */
  qualifies: boolean;
  /** Fixed Pawtner-funded shelter obligation; required when qualifying. */
  obligation?: Money;
  /** Required when qualifying (D-055). */
  pledgeBudget?: PledgeBudget;
};

/** Supplied by the caller. This module never computes tax. */
export type TaxSnapshot = {
  jurisdiction: string;
  rateVersion: string;
  amount: Money;
};

export type MatchCampaign = {
  campaignId: string;
  sponsorOrgId: string;
  cap: Money;
  perOrderCap: Money;
  /** Share of each line obligation that is matched; 10000 is one for one. */
  matchBps: number;
};

export type OrderRequest = {
  orderKey: string;
  guardianAccountId: string;
  shelterOrgId: string;
  lines: CartLine[];
  tax: TaxSnapshot;
  /** A list so that an attempt to stack campaigns is rejected, not ignored. */
  matchCampaigns?: MatchCampaign[];
};

/** What the Guardian sees. Fees and obligations are deliberately absent. */
export type Quote = {
  currency: string;
  lines: {
    lineId: string;
    priceMinor: number;
    discountMinor: number;
    netMinor: number;
  }[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
};

export function checkConfig(config: CheckoutConfig): CheckoutConfig {
  const policies = Object.keys(CHECKOUT_POLICIES) as (keyof CheckoutPolicies)[];
  if (
    policies.some((name) => config.policy?.[name] !== CHECKOUT_POLICIES[name])
  )
    fail("policy_missing");
  moneyIn(config.currency, {
    currency: config.currency,
    minor: config.platformFeeMinor,
  });
  if (!(config.minimumObligationMinor >= OBLIGATION_FLOOR_MINOR))
    fail("obligation_below_minimum");
  return config;
}

function discountFor(currency: string, price: number, discount: Discount) {
  if (discount.kind === "amount")
    return Math.min(price, moneyIn(currency, discount.amount));
  const { bps } = discount;
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000)
    fail("invalid_discount");
  return portion(price, bps, "half_up");
}

export function quoteOrder(
  request: OrderRequest,
  config: CheckoutConfig,
): Quote {
  const { currency } = config;
  const ids = request.lines.map((line) => line.lineId);
  if (
    !request.orderKey ||
    ids.length === 0 ||
    new Set(ids).size !== ids.length ||
    request.lines.some((line) => !line.lineId || !line.pawtnerOrgId)
  )
    fail("invalid_order");

  const lines = request.lines.map((line) => {
    const priceMinor = moneyIn(currency, line.price);
    const discountMinor = discountFor(currency, priceMinor, line.discount);
    const obligation = line.obligation ? moneyIn(currency, line.obligation) : 0;
    if (line.qualifies && obligation < config.minimumObligationMinor)
      fail("obligation_below_minimum");
    if (line.qualifies) {
      if (!line.pledgeBudget?.budgetId) fail("budget_missing");
      moneyIn(currency, line.pledgeBudget.amount);
    }
    return {
      lineId: line.lineId,
      priceMinor,
      discountMinor,
      netMinor: priceMinor - discountMinor,
    };
  });

  const campaigns = request.matchCampaigns ?? [];
  if (campaigns.length > 1) fail("stacked_match");
  for (const campaign of campaigns) {
    moneyIn(currency, campaign.cap);
    moneyIn(currency, campaign.perOrderCap);
    const { matchBps } = campaign;
    if (!Number.isInteger(matchBps) || matchBps < 0 || matchBps > 10_000)
      fail("invalid_order");
  }

  const subtotalMinor = sumMinor(lines.map((line) => line.priceMinor));
  const discountMinor = sumMinor(lines.map((line) => line.discountMinor));
  const taxMinor = moneyIn(currency, request.tax.amount);
  return {
    currency,
    lines,
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor: sumMinor([subtotalMinor - discountMinor, taxMinor]),
  };
}
