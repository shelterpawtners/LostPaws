// CL-04B provider boundary (docs/data/CLAIM-VERIFICATION-CL-04B.md).
// v1 ships `fake` (local stacks only) and `resend` (email through the account
// the app already uses for Auth email). A paid SMS/voice provider later adds
// one implementation and its secrets here, with no schema change.
// Plain TypeScript with injected env and fetch, so Deno and Vitest both run it.

export type ClaimPinChannel = "email" | "sms" | "voice";

export interface ClaimPinSendInput {
  /** Email address or E.164 phone, always taken from the listing. */
  destination: string;
  channel: ClaimPinChannel;
  /** Null in provider mode (the provider generates and checks the code). */
  pin: string | null;
  businessName: string;
  verificationId: string;
  expiresAt: string;
}

export interface ClaimPinSendResult {
  accepted: boolean;
  providerRef: string | null;
  errorCode?: string;
}

export interface ClaimPinProvider {
  readonly name: string;
  readonly channels: readonly ClaimPinChannel[];
  readonly codeMode: "local" | "provider";
  send(input: ClaimPinSendInput): Promise<ClaimPinSendResult>;
  check?(input: {
    providerRef: string;
    destination: string;
    code: string;
  }): Promise<"approved" | "rejected" | "expired">;
}

export type EnvGetter = (name: string) => string | undefined;
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export class ClaimPinConfigError extends Error {}

/** The fake may only run against a local stack. */
export function isLocalSupabaseUrl(url: string | undefined): boolean {
  if (!url) return false;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    host === "localhost" ||
    host === "kong" ||
    host === "[::1]" ||
    host === "::1" ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
  );
}

/** Plain text, no links, no claimant details (contract wording). */
export function claimPinEmail(businessName: string, pin: string) {
  return {
    subject: "Your ShelterPawtners listing code",
    text:
      `Someone asked to manage ${businessName}'s free listing on ShelterPawtners. ` +
      `If that was you or your team, the code is ${pin}. It expires in 30 minutes.\n\n` +
      "If you did not ask, ignore this email; nothing changes. " +
      "ShelterPawtners will never ask you to send this code back.",
  };
}

export interface FakeMessage extends ClaimPinSendInput {
  providerRef: string;
}

export class FakeClaimPinProvider implements ClaimPinProvider {
  readonly name = "fake";
  readonly channels = ["email", "sms", "voice"] as const;
  readonly codeMode = "local" as const;
  readonly sent: FakeMessage[] = [];

  async send(input: ClaimPinSendInput): Promise<ClaimPinSendResult> {
    const providerRef = `fake-${input.verificationId}-${this.sent.length + 1}`;
    this.sent.push({ ...input, providerRef });
    return { accepted: true, providerRef };
  }
}

export class ResendClaimPinProvider implements ClaimPinProvider {
  readonly name = "resend";
  readonly channels = ["email"] as const;
  readonly codeMode = "local" as const;

  constructor(
    private readonly options: {
      apiKey: string;
      from: string;
      fetch: FetchLike;
    },
  ) {}

  async send(input: ClaimPinSendInput): Promise<ClaimPinSendResult> {
    if (input.channel !== "email" || !input.pin) {
      return {
        accepted: false,
        providerRef: null,
        errorCode: "unsupported_channel",
      };
    }
    const message = claimPinEmail(input.businessName, input.pin);
    let response: Response;
    try {
      response = await this.options.fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.options.apiKey}`,
          "Content-Type": "application/json",
          // One send per issued PIN, even if the function is retried.
          "Idempotency-Key": `claim-pin-${input.verificationId}-${input.expiresAt}`,
        },
        body: JSON.stringify({
          from: this.options.from,
          to: [input.destination],
          subject: message.subject,
          text: message.text,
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
}

/**
 * The provider for a channel, or null when none is configured: the caller
 * then routes the claimant to manual review and sends nothing.
 * Secrets: CLAIM_PIN_EMAIL_PROVIDER (`fake` | `resend`), RESEND_API_KEY,
 * CLAIM_PIN_EMAIL_FROM; later CLAIM_PIN_SMS_PROVIDER and its credentials.
 */
export function selectClaimPinProvider(
  channel: ClaimPinChannel,
  env: EnvGetter,
  fetchImpl: FetchLike,
): ClaimPinProvider | null {
  const kind = (
    channel === "email"
      ? env("CLAIM_PIN_EMAIL_PROVIDER")
      : env("CLAIM_PIN_SMS_PROVIDER")
  )
    ?.trim()
    .toLowerCase();
  if (!kind) return null;
  if (kind === "fake") {
    if (!isLocalSupabaseUrl(env("SUPABASE_URL"))) {
      throw new ClaimPinConfigError(
        "The fake claim PIN provider only runs on a local stack",
      );
    }
    return new FakeClaimPinProvider();
  }
  if (kind === "resend" && channel === "email") {
    const apiKey = env("RESEND_API_KEY")?.trim();
    const from = env("CLAIM_PIN_EMAIL_FROM")?.trim();
    if (!apiKey || !from) return null;
    return new ResendClaimPinProvider({ apiKey, from, fetch: fetchImpl });
  }
  return null;
}
