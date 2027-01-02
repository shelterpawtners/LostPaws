// Incoming mail. Resend calls this with only the facts about a received email,
// so the original message is fetched and passed on unaltered: the helpdesk
// checks the sender's own signature on it before it joins a member's request.

export type ResendSettings = {
  webhookSecret: string;
  apiKey: string;
  apiBase: string;
  replyDomain: string;
};

const MAX_BYTES = 10 * 1024 * 1024;

const bytes = (base64: string) =>
  Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/** Resend signs webhooks the Svix way: HMAC-SHA256 of "id.timestamp.body". */
export async function signed(
  headers: Headers,
  body: string,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  const id = headers.get("svix-id");
  const time = headers.get("svix-timestamp");
  const given = headers.get("svix-signature");
  if (!id || !time || !given) return false;
  if (!(Math.abs(now / 1000 - Number(time)) <= 300)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(secret.replace(/^whsec_/, "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const content = new TextEncoder().encode(`${id}.${time}.${body}`);
  for (const entry of given.split(" ")) {
    const [version, signature] = entry.split(",");
    if (version !== "v1" || !signature) continue;
    try {
      if (await crypto.subtle.verify("HMAC", key, bytes(signature), content))
        return true;
    } catch {
      // Not base64: try the next entry.
    }
  }
  return false;
}

export async function relayResend(
  request: Request,
  settings: ResendSettings,
  deliver: (raw: ArrayBuffer) => Promise<Response>,
  send: typeof fetch = fetch,
): Promise<Response> {
  const answer = (status: number) => new Response(null, { status });
  if (request.method !== "POST") return answer(405);
  const body = await request.text();
  if (!(await signed(request.headers, body, settings.webhookSecret)))
    return answer(401);

  let event: any;
  try {
    event = JSON.parse(body);
  } catch {
    return answer(400);
  }
  // The Resend account is shared, so act only on mail to the support domain.
  const to: string[] = [
    ...(event?.data?.to ?? []),
    ...(event?.data?.received_for ?? []),
  ];
  const domain = `@${settings.replyDomain.toLowerCase()}`;
  const ours = to.some((address) =>
    String(address).toLowerCase().replace(/>$/, "").endsWith(domain),
  );
  const id = event?.data?.email_id;
  if (event?.type !== "email.received" || !ours || typeof id !== "string")
    return answer(200);

  // A failure answers 502 so that Resend delivers the event again.
  const found = await send(
    `${settings.apiBase}/emails/receiving/${encodeURIComponent(id)}`,
    { headers: { authorization: `Bearer ${settings.apiKey}` } },
  );
  if (!found.ok) return answer(502);
  const link = (await found.json())?.raw?.download_url;
  if (!link) return answer(502);
  const file = await send(link);
  if (!file.ok) return answer(502);
  const raw = await file.arrayBuffer();
  if (raw.byteLength > MAX_BYTES) {
    console.warn("[support] incoming email over the size limit was skipped");
    return answer(200);
  }
  const delivered = await deliver(raw);
  // A message the helpdesk can never read is not worth sending again.
  if (delivered.ok || delivered.status === 400 || delivered.status === 413)
    return answer(200);
  return answer(502);
}
