// SYNTHETIC ONLY: mock checkout domain. No live payments, no real money.
import { fail, moneyIn, portion, sumMinor, type Money } from "./money";

/** Founder floor for a Pawtner-funded shelter obligation. */
export const OBLIGATION_FLOOR_MINOR = 100;

/**
 * Owner decisions that are still open. Every one must be passed in; "unresolved"
 * is the only value until the owner decides, so nothing is assumed by default.
 */
export type OpenPolicies = {
  refundVestingAfterRemittance: "unresolved";
  nonrecoverableFeeBearer: "unresolved";
  taxActor: "unresolved";
  partialRefundProration: "unresolved";
  sellerCapShortfall: "unresolved";
};

export type CheckoutConfig = {
  currency: string;
  platformFeeMinor: number;
  minimumObligationMinor: number;
  policy: OpenPolicies;
};

export type Discount =
  { kind: "amount"; amount: Money } | { kind: "percent"; bps: number };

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
  const policies: (keyof OpenPolicies)[] = [
    "refundVestingAfterRemittance",
    "nonrecoverableFeeBearer",
    "taxActor",
    "partialRefundProration",
    "sellerCapShortfall",
  ];
  if (policies.some((name) => config.policy?.[name] !== "unresolved"))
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
