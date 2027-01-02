// Outgoing support email. The transport is injected: Resend's HTTP API in
// production, an in-memory outbox in the proof.
export type Mail = {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
};
export type Transport = (mail: Mail) => Promise<void>;

// The package's message kinds share few fields, so read them loosely.
type Message = { kind: string; to: string } & Record<string, any>;

export function render(m: Message): Mail {
  const base = { to: m.to, replyTo: m.replyTo as string | undefined };
  switch (m.kind) {
    case "customer-reply":
      return {
        ...base,
        subject: `Re: ${m.subject ?? m.reference} [${m.reference}]`,
        text: `${m.body}\n\n${m.agentName}`,
        headers: m.inReplyTo ? { "In-Reply-To": m.inReplyTo } : undefined,
      };
    case "customer-receipt":
      return {
        ...base,
        subject: `We got your message (${m.reference})`,
        text: "Thanks for writing to ShelterPawtners support. We will answer by email and in the site.",
      };
    case "customer-code":
      return {
        ...base,
        subject: `${m.code} is your code`,
        text: `Enter ${m.code} to confirm your address. If you did not write to us, ignore this email.`,
      };
    default:
      // Agent alerts and anything a later version adds.
      return {
        ...base,
        subject: String(m.subject ?? `Support: ${m.kind}`),
        text: [m.body, m.url].filter(Boolean).join("\n\n"),
      };
  }
}

export function resendTransport(
  apiKey: string,
  from: string,
  send = fetch,
): Transport {
  return async (mail) => {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        reply_to: mail.replyTo,
        headers: mail.headers,
      }),
    });
    // A refused send (including over quota) throws, so the helpdesk job retries.
    if (!response.ok) throw new Error(`email send failed: ${response.status}`);
  };
}
