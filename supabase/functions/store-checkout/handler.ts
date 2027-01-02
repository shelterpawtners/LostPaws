// Store checkout (#607). Prices are set by the database; this opens a hosted
// card payment page for a pending order. TEST MODE ONLY: a live key is refused.

export type RpcResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
};

export type StoreCheckoutDeps = {
  serviceRpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  orderLines: (orderId: string) => Promise<OrderLine[]>;
  userId: (jwt: string) => Promise<string | null>;
  fetch: typeof fetch;
  secretKey: string | undefined;
  siteUrl: string | undefined;
  shippingMinor: number;
};

export type OrderLine = {
  name_snapshot: string;
  unit_price_minor: number;
  quantity: number;
  size: string | null;
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isTestKey(key: string | undefined): key is string {
  return !!key && /^(sk|rk)_test_/.test(key);
}

function cartItems(body: unknown) {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.length || items.length > 20) return null;
  const clean = [];
  for (const item of items) {
    const { productId, quantity, size } = (item ?? {}) as Record<
      string,
      unknown
    >;
    if (typeof productId !== "string" || !UUID.test(productId)) return null;
    if (!Number.isInteger(quantity)) return null;
    clean.push({
      product_id: productId,
      quantity,
      size: typeof size === "string" ? size.slice(0, 80) : null,
    });
  }
  return clean;
}

export function sessionForm(
  orderId: string,
  lines: OrderLine[],
  siteUrl: string,
  shippingMinor: number,
) {
  const form = new URLSearchParams({
    mode: "payment",
    client_reference_id: orderId,
    success_url: `${siteUrl}/store/order-received`,
    cancel_url: `${siteUrl}/store/cart`,
    "shipping_address_collection[allowed_countries][0]": "US",
  });
  lines.forEach((line, i) => {
    const key = `line_items[${i}]`;
    form.set(`${key}[quantity]`, String(line.quantity));
    form.set(`${key}[price_data][currency]`, "usd");
    form.set(`${key}[price_data][unit_amount]`, String(line.unit_price_minor));
    form.set(
      `${key}[price_data][product_data][name]`,
      line.size ? `${line.name_snapshot} (${line.size})` : line.name_snapshot,
    );
  });
  if (shippingMinor > 0) {
    const key = "shipping_options[0][shipping_rate_data]";
    form.set(`${key}[type]`, "fixed_amount");
    form.set(`${key}[display_name]`, "Shipping");
    form.set(`${key}[fixed_amount][amount]`, String(shippingMinor));
    form.set(`${key}[fixed_amount][currency]`, "usd");
  }
  return form;
}

export function createStoreCheckoutHandler(deps: StoreCheckoutDeps) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return reply(405, { error: "POST only." });
    const siteUrl = deps.siteUrl?.replace(/\/$/, "");
    if (!isTestKey(deps.secretKey) || !siteUrl)
      return reply(503, { error: "Checkout is not available." });

    const items = cartItems(await request.json().catch(() => null));
    if (!items) return reply(400, { error: "Your cart could not be read." });

    const jwt = request.headers.get("Authorization")?.replace(/^Bearer /, "");
    const order = await deps.serviceRpc("create_store_order", {
      p_items: items,
      p_buyer: jwt ? await deps.userId(jwt) : null,
      p_shipping_minor: deps.shippingMinor,
    });
    if (order.error)
      return reply(order.error.code === "P0001" ? 409 : 500, {
        error:
          order.error.code === "P0001"
            ? order.error.message
            : "Checkout could not be started.",
      });
    const orderId = (order.data as { id: string }).id;
    const lines = await deps.orderLines(orderId);

    const response = await deps.fetch(
      "https://api.stripe.com/v1/checkout/sessions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${deps.secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": orderId,
        },
        body: sessionForm(orderId, lines, siteUrl, deps.shippingMinor),
      },
    );
    const session = (await response.json().catch(() => null)) as {
      id?: string;
      url?: string;
    } | null;
    if (!response.ok || !session?.id || !session.url)
      return reply(502, { error: "Checkout could not be started." });
    const saved = await deps.serviceRpc("attach_store_session", {
      p_order: orderId,
      p_session: session.id,
    });
    if (saved.error)
      return reply(500, { error: "Checkout could not be started." });
    return reply(200, { url: session.url });
  };
}
