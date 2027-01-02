import { describe, expect, it, vi } from "vitest";
import { relayResend, signed } from "../../supabase/functions/helpdesk/resend";

const key = new TextEncoder().encode("a-test-signing-key-for-webhooks!");
const base64 = (data: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(data)));
async function sign(content: string) {
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const imported = await crypto.subtle.importKey("raw", key, algorithm, false, [
    "sign",
  ]);
  const bytes = new TextEncoder().encode(content);
  return base64(await crypto.subtle.sign("HMAC", imported, bytes));
}
const settings = {
  webhookSecret: `whsec_${base64(key)}`,
  apiKey: "test-key",
  apiBase: "https://mail.test",
  replyDomain: "help.example.test",
};

async function call(
  data: object,
  change: { time?: number; body?: string } = {},
) {
  const body = JSON.stringify({ type: "email.received", data });
  const time = change.time ?? Math.floor(Date.now() / 1000);
  const signature = await sign(`msg_1.${time}.${body}`);
  return new Request("https://site.test/resend", {
    method: "POST",
    headers: {
      "svix-id": "msg_1",
      "svix-timestamp": String(time),
      "svix-signature": `v1,wrong v1,${signature}`,
    },
    body: change.body ?? body,
  });
}
const mail = { email_id: "em_1", to: ["support+SP1@help.example.test"] };
const service = (raw = "From: a@b.test\r\n\r\nhi") =>
  vi.fn(async (url: string | URL | Request) =>
    String(url).includes("/emails/receiving/")
      ? Response.json({ raw: { download_url: "https://files.test/raw" } })
      : new Response(raw),
  );
const accept = vi.fn(async () => new Response(null, { status: 202 }));

describe("incoming support mail", () => {
  it("passes the original message to the helpdesk unaltered", async () => {
    const deliver = vi.fn(async (_raw: ArrayBuffer) => new Response());
    const send = service();
    const result = await relayResend(await call(mail), settings, deliver, send);
    expect(result.status).toBe(200);
    expect(new TextDecoder().decode(deliver.mock.calls[0][0])).toBe(
      "From: a@b.test\r\n\r\nhi",
    );
    expect(send.mock.calls[0][0]).toBe(
      "https://mail.test/emails/receiving/em_1",
    );
  });

  it("refuses a changed body or an old timestamp", async () => {
    const send = service();
    for (const request of [
      await call(mail, { body: "{}" }),
      await call(mail, { time: Math.floor(Date.now() / 1000) - 3600 }),
    ]) {
      const result = await relayResend(request, settings, accept, send);
      expect(result.status).toBe(401);
    }
    expect(send).not.toHaveBeenCalled();
    expect(await signed(new Headers(), "{}", settings.webhookSecret)).toBe(
      false,
    );
  });

  it("ignores mail for other addresses on the shared account", async () => {
    const send = service();
    const result = await relayResend(
      await call({ email_id: "em_2", to: ["x@help.example.test.evil.test"] }),
      settings,
      accept,
      send,
    );
    expect(result.status).toBe(200);
    expect(send).not.toHaveBeenCalled();
  });

  it("asks to be called again when the message cannot be handed over", async () => {
    const down = vi.fn(async () => new Response(null, { status: 500 }));
    expect(
      (await relayResend(await call(mail), settings, accept, down)).status,
    ).toBe(502);
    expect(
      (await relayResend(await call(mail), settings, down, service())).status,
    ).toBe(502);
  });
});
