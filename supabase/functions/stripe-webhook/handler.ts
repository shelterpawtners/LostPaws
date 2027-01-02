// Records Store payments from the processor's signed events (#607). The
// signature is the only authentication, and live-mode events are ignored.

import type { RpcResult } from "../store-checkout/handler.ts";

export type StripeWebhookDeps = {
  serviceRpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  signingSecret: string | undefined;
  now?: () => number;
};

const TOLERANCE_SECONDS = 300;

export async function signatureIsValid(
  payload: string,
  header: string,
  secret: string,
  nowMs: number,
) {
  const parts = header.split(",").map((part) => part.split("="));
  const time = parts.find(([k]) => k === "t")?.[1];
  if (!time || Math.abs(nowMs / 1000 - Number(time)) > TOLERANCE_SECONDS)
    return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  for (const [k, hex] of parts) {
    if (k !== "v1" || !/^[0-9a-f]{64}$/i.test(hex ?? "")) continue;
    const bytes = new Uint8Array(hex.match(/../g)!.map((b) => parseInt(b, 16)));
    const data = new TextEncoder().encode(`${time}.${payload}`);
    if (await crypto.subtle.verify("HMAC", key, bytes, data)) return true;
  }
  return false;
}

type StripeObject = {
  id: string;
  client_reference_id?: string | null;
  payment_intent?: string | null;
  payment_status?: string;
  amount_total?: number;
  amount_refunded?: number;
  customer_details?: { email?: string | null } | null;
  shipping_details?: unknown;
  collected_information?: { shipping_details?: unknown } | null;
};

function call(
  type: string,
  object: StripeObject,
): [string, Record<string, unknown>] | null {
  if (
    (type === "checkout.session.completed" ||
      type === "checkout.session.async_payment_succeeded") &&
    object.payment_status === "paid"
  )
    return [
      "record_store_payment",
      {
        p_order: object.client_reference_id,
        p_session: object.id,
        p_payment: object.payment_intent,
        p_amount: object.amount_total,
        p_email: object.customer_details?.email ?? null,
        p_shipping:
          object.collected_information?.shipping_details ??
          object.shipping_details ??
          null,
      },
    ];
  if (type === "checkout.session.expired")
    return ["expire_store_order", { p_session: object.id }];
  if (type === "charge.refunded")
    return [
      "record_store_refund",
      { p_payment: object.payment_intent, p_refunded: object.amount_refunded },
    ];
  return null;
}

export function createStripeWebhookHandler(deps: StripeWebhookDeps) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    if (!deps.signingSecret) return new Response(null, { status: 503 });
    const payload = await request.text();
    const valid = await signatureIsValid(
      payload,
      request.headers.get("Stripe-Signature") ?? "",
      deps.signingSecret,
      (deps.now ?? Date.now)(),
    );
    if (!valid) return new Response("Bad signature", { status: 400 });
    const event = JSON.parse(payload) as {
      type: string;
      livemode: boolean;
      data: { object: StripeObject };
    };
    const action = event.livemode ? null : call(event.type, event.data.object);
    if (action) {
      const { error } = await deps.serviceRpc(...action);
      // A non-2xx answer makes the processor send the event again.
      if (error) return new Response("Not recorded", { status: 500 });
    }
    return new Response("ok");
  };
}
