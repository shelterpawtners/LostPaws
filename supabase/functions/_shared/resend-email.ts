// One Resend send path for every Edge Function email (claim PINs, adoption
// verification outreach). Uses the account the app already uses for Auth
// email. Plain text, with optional HTML. Plain TypeScript with injected fetch, so Deno and
// Vitest both run it.

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface ResendMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Resend de-duplicates a retried request with the same key. */
  idempotencyKey: string;
  replyTo?: string | null;
}

export interface ResendOptions {
  apiKey: string;
  from: string;
  fetch: FetchLike;
}

export interface ResendSendResult {
  accepted: boolean;
  providerRef: string | null;
  /** Lower-case code safe to store, e.g. `resend_422`. */
  errorCode?: string;
}

export async function sendResendEmail(
  options: ResendOptions,
  message: ResendMessage,
): Promise<ResendSendResult> {
  let response: Response;
  try {
    response = await options.fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": message.idempotencyKey,
      },
      body: JSON.stringify({
        from: options.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
    });
  } catch {
    return {
      accepted: false,
      providerRef: null,
      errorCode: "transport_unavailable",
    };
  }
  if (!response.ok) {
    return {
      accepted: false,
      providerRef: null,
      errorCode: `resend_${response.status}`,
    };
  }
  const body = (await response.json().catch(() => ({}))) as { id?: unknown };
  return {
    accepted: true,
    providerRef: typeof body.id === "string" ? body.id : null,
  };
}
