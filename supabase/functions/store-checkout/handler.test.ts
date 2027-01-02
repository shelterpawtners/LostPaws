// Vitest; the database RPCs are faked (see supabase/tests/607_store_checkout.sql).
import { describe, expect, it, vi } from "vitest";
import {
  createStoreCheckoutHandler,
  type StoreCheckoutDeps,
} from "./handler.ts";
import { createStripeWebhookHandler } from "../stripe-webhook/handler.ts";

const PRODUCT = "60000000-0000-0000-0000-000000000001";

function deps(over: Partial<StoreCheckoutDeps> = {}) {
  const rpc = vi.fn(async () => ({ data: { id: "order-1" }, error: null }));
  const send = vi.fn(async () =>
    Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c/x" }),
  );
  return {
    rpc,
    send,
    handler: createStoreCheckoutHandler({
      serviceRpc: rpc,
      orderLines: async () => [
        {
          name_snapshot: "Sticker",
          unit_price_minor: 500,
          quantity: 2,
          size: null,
        },
      ],
      userId: async () => null,
      fetch: send as unknown as typeof fetch,
      secretKey: "sk_test_x",
      siteUrl: "https://example.test/",
      shippingMinor: 0,
      ...over,
    }),
  };
}

const post = (body: unknown) =>
  new Request("https://example.test/store-checkout", {
    method: "POST",
    body: JSON.stringify(body),
  });

describe("store checkout", () => {
  it("refuses a live key before creating anything", async () => {
    const { handler, rpc, send } = deps({ secretKey: "sk_live_x" });
    const response = await handler(
      post({ items: [{ productId: PRODUCT, quantity: 1 }] }),
    );
    expect(response.status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("ignores any price sent by the browser", async () => {
    const { handler, rpc, send } = deps();
    const response = await handler(
      post({
        items: [{ productId: PRODUCT, quantity: 2, unit_price_minor: 1 }],
      }),
    );
    expect(await response.json()).toEqual({
      url: "https://checkout.stripe.com/c/x",
    });
    expect(rpc).toHaveBeenNthCalledWith(1, "create_store_order", {
      p_items: [{ product_id: PRODUCT, quantity: 2, size: null }],
      p_buyer: null,
      p_shipping_minor: 0,
    });
    const [, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(init.body)).toContain("unit_amount%5D=500");
  });

  it("rejects an unreadable cart", async () => {
    const { handler, rpc } = deps();
    expect((await handler(post({ items: [] }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("stripe webhook", () => {
  const secret = "whsec_test";
  const now = 1_800_000_000_000;

  async function signed(event: unknown, key = secret) {
    const body = JSON.stringify(event);
    const time = now / 1000;
    const hmac = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(key),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const bytes = await crypto.subtle.sign(
      "HMAC",
      hmac,
      new TextEncoder().encode(`${time}.${body}`),
    );
    const hex = Array.from(new Uint8Array(bytes), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    return new Request("https://example.test/stripe-webhook", {
      method: "POST",
      headers: { "Stripe-Signature": `t=${time},v1=${hex}` },
      body,
    });
  }

  const paid = (livemode: boolean) => ({
    type: "checkout.session.completed",
    livemode,
    data: {
      object: {
        id: "cs_1",
        client_reference_id: "order-1",
        payment_intent: "pi_1",
        payment_status: "paid",
        amount_total: 1000,
      },
    },
  });

  function webhook(error: { message: string } | null = null) {
    const rpc = vi.fn(async () => ({ data: null, error }));
    return {
      rpc,
      handler: createStripeWebhookHandler({
        serviceRpc: rpc,
        signingSecret: secret,
        now: () => now,
      }),
    };
  }

  it("records a signed test payment", async () => {
    const { handler, rpc } = webhook();
    expect((await handler(await signed(paid(false)))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "record_store_payment",
      expect.objectContaining({ p_order: "order-1", p_amount: 1000 }),
    );
  });

  it("refuses a wrong signature and ignores live events", async () => {
    const { handler, rpc } = webhook();
    expect((await handler(await signed(paid(false), "other"))).status).toBe(
      400,
    );
    expect((await handler(await signed(paid(true)))).status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("asks for a retry when the record fails", async () => {
    const { handler } = webhook({ message: "down" });
    expect((await handler(await signed(paid(false)))).status).toBe(500);
  });
});
