// SYNTHETIC ONLY: mock checkout domain. No live payments, no real money.
// Append-only event log; every piece of state is derived by folding the entries.
import {
  checkConfig,
  quoteOrder,
  type CheckoutConfig,
  type OrderRequest,
  type Quote,
} from "./checkout";
import {
  CommerceError,
  fail,
  moneyIn,
  portion,
  sumMinor,
  type CommerceErrorCode,
  type Money,
} from "./money";

export type ObligationKind = "fee" | "shelter" | "match";

/** Something a (mock) provider or operator says happened. */
export type Fact =
  | { type: "payment_captured"; amount: Money }
  | { type: "payment_failed" }
  | { type: "payment_voided" }
  | { type: "line_fulfilled"; lineId: string }
  | { type: "line_refunded"; refundId: string; lineId: string; amount: Money }
  | { type: "remitted"; lineId: string; kind: ObligationKind; amount: Money }
  | {
      type: "recipient_confirmed";
      lineId: string;
      kind: "shelter" | "match";
      amount: Money;
    }
  | { type: "chargeback_opened"; chargebackId: string; amount: Money }
  | {
      type: "chargeback_closed";
      chargebackId: string;
      outcome: "won" | "lost";
    };

export type ProviderEvent = { orderKey: string; eventId: string; fact: Fact };

export type HoldCode =
  | "awaiting_payment"
  | "awaiting_accrual"
  | "awaiting_remittance"
  | "awaiting_chargeback";

type Posting = {
  kind: ObligationKind;
  lineId: string;
  amountMinor: number;
  /** Who owes it: the line's Pawtner, or the match sponsor. */
  payerOrgId: string;
};

type Body =
  | { type: "order_opened"; request: OrderRequest; quote: Quote }
  | { type: "fact" | "duplicate_fact"; eventId: string; fact: Fact }
  | { type: "held"; eventId: string; fact: Fact; code: HoldCode }
  | {
      type: "rejected";
      eventId: string;
      fact: Fact;
      code: CommerceErrorCode;
    }
  | ({ type: "accrual" } & Posting)
  | ({ type: "reversal"; reason: "full_refund_before_remittance" } & Posting);

export type Entry = Body & { seq: number; at: number; orderKey: string };

export type Ledger = {
  readonly config: CheckoutConfig;
  readonly entries: readonly Entry[];
};

export type Stage = "accrued" | "remitted" | "confirmed" | "reversed";
export type Obligation = { amountMinor: number; stage: Stage };
export type ReviewReason =
  "partial_refund" | "refund_after_remittance" | "chargeback_lost";

type LineState = {
  pawtnerOrgId: string;
  qualifies: boolean;
  netMinor: number;
  fulfilled: boolean;
  refundedMinor: number;
} & Partial<Record<ObligationKind, Obligation>>;

type OrderState = {
  request: OrderRequest;
  quote: Quote;
  payment: "pending" | "captured" | "failed" | "voided";
  lines: Map<string, LineState>;
  chargebacks: Map<string, "open" | "won" | "lost">;
};

const KINDS: ObligationKind[] = ["fee", "shelter", "match"];

export function createLedger(config: CheckoutConfig): Ledger {
  return { config: checkConfig(config), entries: [] };
}

function append(
  ledger: Ledger,
  orderKey: string,
  at: number,
  body: Body,
): Ledger {
  const entry = { ...body, orderKey, at, seq: ledger.entries.length + 1 };
  return { ...ledger, entries: [...ledger.entries, entry] };
}

/** Key-order independent text of a value, to compare payloads. */
function fingerprint(value: unknown): string {
  return JSON.stringify(value, (_, inner) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort())
      : inner,
  );
}

/** The business identity of a fact, whatever event id carried it. */
function factKey(fact: Fact): string {
  switch (fact.type) {
    case "payment_captured":
    case "payment_failed":
    case "payment_voided":
      return "payment";
    case "line_fulfilled":
      return `fulfilled:${fact.lineId}`;
    case "line_refunded":
      return `refund:${fact.refundId}`;
    case "remitted":
    case "recipient_confirmed":
      return `${fact.type}:${fact.lineId}:${fact.kind}`;
    default:
      return `${fact.type}:${fact.chargebackId}`;
  }
}

function foldOrders(entries: readonly Entry[]): Map<string, OrderState> {
  const orders = new Map<string, OrderState>();
  for (const entry of entries) {
    if (entry.type === "order_opened") {
      const lines = entry.request.lines.map((line, i): [string, LineState] => [
        line.lineId,
        {
          pawtnerOrgId: line.pawtnerOrgId,
          qualifies: line.qualifies,
          netMinor: entry.quote.lines[i].netMinor,
          fulfilled: false,
          refundedMinor: 0,
        },
      ]);
      orders.set(entry.orderKey, {
        request: entry.request,
        quote: entry.quote,
        payment: "pending",
        lines: new Map(lines),
        chargebacks: new Map(),
      });
      continue;
    }
    const order = orders.get(entry.orderKey)!;
    if (entry.type === "accrual") {
      order.lines.get(entry.lineId)![entry.kind] = {
        amountMinor: entry.amountMinor,
        stage: "accrued",
      };
    } else if (entry.type === "reversal") {
      order.lines.get(entry.lineId)![entry.kind]!.stage = "reversed";
    } else if (entry.type === "fact") {
      const { fact } = entry;
      if (fact.type === "payment_captured") order.payment = "captured";
      else if (fact.type === "payment_failed") order.payment = "failed";
      else if (fact.type === "payment_voided") order.payment = "voided";
      else if (fact.type === "chargeback_opened")
        order.chargebacks.set(fact.chargebackId, "open");
      else if (fact.type === "chargeback_closed")
        order.chargebacks.set(fact.chargebackId, fact.outcome);
      else {
        const line = order.lines.get(fact.lineId)!;
        if (fact.type === "line_fulfilled") line.fulfilled = true;
        else if (fact.type === "line_refunded")
          line.refundedMinor += fact.amount.minor;
        else
          line[fact.kind]!.stage =
            fact.type === "remitted" ? "remitted" : "confirmed";
      }
    }
  }
  return orders;
}

export function openOrder(
  ledger: Ledger,
  request: OrderRequest,
  now: number,
): { ledger: Ledger; quote: Quote; status: "opened" | "duplicate" } {
  const quote = quoteOrder(request, ledger.config);
  const orders = foldOrders(ledger.entries);
  const existing = orders.get(request.orderKey);
  if (existing) {
    if (fingerprint(existing.request) !== fingerprint(request))
      fail("order_conflict");
    return { ledger, quote: existing.quote, status: "duplicate" };
  }
  const campaign = request.matchCampaigns?.[0];
  const redefined = [...orders.values()].some((order) => {
    const other = order.request.matchCampaigns?.[0];
    return (
      other?.campaignId === campaign?.campaignId &&
      fingerprint(other) !== fingerprint(campaign)
    );
  });
  if (redefined) fail("campaign_conflict");
  return {
    ledger: append(ledger, request.orderKey, now, {
      type: "order_opened",
      request: structuredClone(request),
      quote,
    }),
    quote,
    status: "opened",
  };
}

/** Returns why the fact must wait, or nothing when it can apply now. */
function check(
  currency: string,
  order: OrderState,
  fact: Fact,
): HoldCode | undefined {
  const amount = "amount" in fact ? moneyIn(currency, fact.amount) : 0;
  const line = "lineId" in fact ? order.lines.get(fact.lineId) : undefined;
  if ("lineId" in fact && !line) fail("unknown_line");
  const needsPayment = () => {
    if (order.payment === "failed" || order.payment === "voided")
      fail("payment_not_captured");
    return order.payment === "pending" ? "awaiting_payment" : undefined;
  };

  switch (fact.type) {
    case "payment_captured":
      if (amount !== order.quote.totalMinor) fail("amount_mismatch");
      return;
    case "line_refunded":
      if (amount === 0) fail("invalid_money");
      if (amount > line!.netMinor - line!.refundedMinor)
        fail("refund_exceeds_line");
      return needsPayment();
    case "remitted":
    case "recipient_confirmed": {
      if (!line!.qualifies) fail("not_qualifying");
      const obligation = line![fact.kind];
      if (!obligation) return "awaiting_accrual";
      if (obligation.stage === "reversed") fail("obligation_reversed");
      if (amount !== obligation.amountMinor) fail("amount_mismatch");
      return fact.type === "recipient_confirmed" &&
        obligation.stage === "accrued"
        ? "awaiting_remittance"
        : undefined;
    }
    case "chargeback_opened":
      if (amount === 0 || amount > order.quote.totalMinor)
        fail("amount_mismatch");
      return needsPayment();
    case "chargeback_closed":
      return order.chargebacks.has(fact.chargebackId)
        ? undefined
        : "awaiting_chargeback";
  }
}

function matchFor(ledger: Ledger, orderKey: string, obligationMinor: number) {
  const orders = foldOrders(ledger.entries);
  const campaign = orders.get(orderKey)!.request.matchCampaigns?.[0];
  if (!campaign) return;
  const used = (keys: string[]) =>
    sumMinor(
      keys.flatMap((key) =>
        [...orders.get(key)!.lines.values()].map((line) =>
          line.match && line.match.stage !== "reversed"
            ? line.match.amountMinor
            : 0,
        ),
      ),
    );
  const sharing = [...orders.keys()].filter(
    (key) =>
      orders.get(key)!.request.matchCampaigns?.[0]?.campaignId ===
      campaign.campaignId,
  );
  const amountMinor = Math.min(
    portion(obligationMinor, campaign.matchBps, "down"),
    campaign.perOrderCap.minor - used([orderKey]),
    campaign.cap.minor - used(sharing),
  );
  if (amountMinor > 0)
    return { amountMinor, payerOrgId: campaign.sponsorOrgId };
}

/** Appends the accruals and reversals that the recorded facts now require. */
function post(ledger: Ledger, orderKey: string, at: number): Ledger {
  const order = foldOrders(ledger.entries).get(orderKey)!;
  let next = ledger;
  for (const request of order.request.lines) {
    const { lineId, pawtnerOrgId } = request;
    const line = order.lines.get(lineId)!;
    const fullyRefunded =
      line.refundedMinor > 0 && line.refundedMinor === line.netMinor;
    const posted = KINDS.filter((kind) => line[kind]);

    if (fullyRefunded) {
      // Once anything on the line has been remitted, nothing moves by itself.
      if (posted.some((kind) => line[kind]!.stage !== "accrued")) continue;
      for (const kind of posted)
        next = append(next, orderKey, at, {
          type: "reversal",
          reason: "full_refund_before_remittance",
          kind,
          lineId,
          amountMinor: line[kind]!.amountMinor,
          payerOrgId:
            kind === "match"
              ? order.request.matchCampaigns![0].sponsorOrgId
              : pawtnerOrgId,
        });
    } else if (
      order.payment === "captured" &&
      line.qualifies &&
      line.fulfilled &&
      posted.length === 0
    ) {
      const obligation = request.obligation!.minor;
      const accrue = (
        kind: ObligationKind,
        amountMinor: number,
        payerOrgId: string,
      ) => {
        next = append(next, orderKey, at, {
          type: "accrual",
          kind,
          lineId,
          amountMinor,
          payerOrgId,
        });
      };
      const fee = next.config.platformFeeMinor;
      if (fee > 0) accrue("fee", fee, pawtnerOrgId);
      accrue("shelter", obligation, pawtnerOrgId);
      const match = matchFor(next, orderKey, obligation);
      if (match) accrue("match", match.amountMinor, match.payerOrgId);
    }
  }
  return next;
}

export type Receipt = {
  ledger: Ledger;
  status: "applied" | "duplicate" | "held" | "rejected";
  code?: CommerceErrorCode | HoldCode;
};

function attempt(ledger: Ledger, event: ProviderEvent, at: number): Receipt {
  const { orderKey, eventId } = event;
  const order = foldOrders(ledger.entries).get(orderKey);
  if (!order) return { ledger, status: "rejected", code: "unknown_order" };

  const fact = structuredClone(event.fact);
  const print = fingerprint(fact);
  const mine = ledger.entries.flatMap((entry) =>
    entry.orderKey === orderKey && "fact" in entry ? [entry] : [],
  );
  const sameId = mine.filter(
    (entry) => entry.eventId === eventId && entry.type !== "rejected",
  );
  const reject = (code: CommerceErrorCode): Receipt => ({
    ledger: append(ledger, orderKey, at, {
      type: "rejected",
      eventId,
      fact,
      code,
    }),
    status: "rejected",
    code,
  });

  if (sameId.some((entry) => fingerprint(entry.fact) !== print))
    return reject("event_conflict");
  const settled = sameId.some((entry) => entry.type !== "held");
  if (settled) return { ledger, status: "duplicate" };

  const known = mine.find(
    (entry) => entry.type === "fact" && factKey(entry.fact) === factKey(fact),
  );
  if (known) {
    if (fingerprint(known.fact) !== print) return reject("fact_conflict");
    const body = { type: "duplicate_fact" as const, eventId, fact };
    return {
      ledger: append(ledger, orderKey, at, body),
      status: "duplicate",
    };
  }

  let wait: HoldCode | undefined;
  try {
    wait = check(ledger.config.currency, order, fact);
  } catch (error) {
    if (error instanceof CommerceError) return reject(error.code);
    throw error;
  }
  if (wait) {
    // Already held under this id: a redelivery adds nothing to the log.
    if (sameId.length) return { ledger, status: "duplicate", code: wait };
    const body = { type: "held" as const, eventId, fact, code: wait };
    return {
      ledger: append(ledger, orderKey, at, body),
      status: "held",
      code: wait,
    };
  }
  const recorded = append(ledger, orderKey, at, {
    type: "fact",
    eventId,
    fact,
  });
  return { ledger: post(recorded, orderKey, at), status: "applied" };
}

/** Held events that have not yet been applied, deduplicated or rejected. */
export function heldEvents(ledger: Ledger) {
  const waiting = new Map<string, Extract<Entry, { type: "held" }>>();
  for (const entry of ledger.entries) {
    if (!("eventId" in entry)) continue;
    const key = fingerprint([entry.orderKey, entry.eventId, entry.fact]);
    if (entry.type === "held") waiting.set(key, entry);
    else waiting.delete(key);
  }
  return [...waiting.values()];
}

/** Records one event, then retries anything that was waiting on it. */
export function receive(
  ledger: Ledger,
  event: ProviderEvent,
  now: number,
): Receipt {
  const receipt = attempt(ledger, event, now);
  let next = receipt.ledger;
  let progressed = receipt.status === "applied";
  while (progressed) {
    progressed = false;
    for (const held of heldEvents(next)) {
      const retried = attempt(next, held, now);
      if (retried.ledger === next) continue;
      next = retried.ledger;
      progressed = true;
    }
  }
  return { ...receipt, ledger: next };
}

export function orderView(ledger: Ledger, orderKey: string) {
  const order = foldOrders(ledger.entries).get(orderKey);
  if (!order) fail("unknown_order");
  const lines = Object.fromEntries(
    [...order.lines].map(([lineId, line]) => {
      const review: ReviewReason[] = [];
      if (line.refundedMinor > 0 && line.refundedMinor < line.netMinor)
        review.push("partial_refund");
      else if (
        line.refundedMinor > 0 &&
        KINDS.some((kind) =>
          ["remitted", "confirmed"].includes(line[kind]?.stage ?? ""),
        )
      )
        review.push("refund_after_remittance");
      return [lineId, { ...line, review }];
    }),
  );
  const review: ReviewReason[] = [...order.chargebacks.values()].includes(
    "lost",
  )
    ? ["chargeback_lost"]
    : [];
  const open =
    review.length > 0 || Object.values(lines).some((l) => l.review.length);
  return {
    quote: order.quote,
    payment: order.payment,
    lines,
    chargebacks: Object.fromEntries(order.chargebacks),
    review,
    status: open ? ("needs_policy_decision" as const) : ("clear" as const),
  };
}

/**
 * Separate totals by kind and stage; deliberately no combined figure. Each stage
 * includes the later ones. Only `confirmedMinor` has been received by a shelter.
 */
export function totals(
  ledger: Ledger,
  filter: { orderKey?: string; pawtnerOrgId?: string } = {},
) {
  const lines = [...foldOrders(ledger.entries)]
    .filter(([key]) => !filter.orderKey || key === filter.orderKey)
    .flatMap(([, order]) => [...order.lines.values()])
    .filter(
      (line) =>
        !filter.pawtnerOrgId || line.pawtnerOrgId === filter.pawtnerOrgId,
    );
  const at = (kind: ObligationKind, stages: Stage[]) =>
    sumMinor(
      lines.map((line) => {
        const found = line[kind];
        return found && stages.includes(found.stage) ? found.amountMinor : 0;
      }),
    );
  const staged = (kind: ObligationKind) => ({
    accruedMinor: at(kind, ["accrued", "remitted", "confirmed"]),
    remittedMinor: at(kind, ["remitted", "confirmed"]),
    confirmedMinor: at(kind, ["confirmed"]),
  });
  const { accruedMinor, remittedMinor } = staged("fee");
  return {
    currency: ledger.config.currency,
    fee: { accruedMinor, remittedMinor },
    shelter: staged("shelter"),
    match: staged("match"),
  };
}
