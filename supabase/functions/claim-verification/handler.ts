// CL-04B claim verification routes (docs/data/CLAIM-VERIFICATION-CL-04B.md).
//   POST /start   begin_claim_verification (caller's JWT); on `send`, issue the
//                 PIN (service role), send it, record delivery.
//   POST /resend  request_claim_pin_resend (caller's JWT), then the send path.
//   POST /confirm confirm_claim_pin (caller's JWT).
// With no provider configured for the channel, /start answers manual_review
// and touches nothing: the claim stays in today's administrator review.
// Responses never carry the PIN or the unmasked destination (the local fake
// adds an X-Fake-Pin header for automated tests).

import {
  ClaimPinConfigError,
  type ClaimPinChannel,
  type ClaimPinProvider,
} from "../_shared/claim-pin-provider.ts";

export interface RpcError {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}
export interface RpcResult {
  data: unknown;
  error: RpcError | null;
}

export interface ClaimVerificationDeps {
  userRpc: (
    jwt: string,
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<RpcResult>;
  serviceRpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  selectProvider: (channel: ClaimPinChannel) => ClaimPinProvider | null;
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", ...extraHeaders },
  });
}

/** Maps a database error to an HTTP answer without leaking internals. */
export function rpcErrorResponse(error: RpcError): Response {
  const body: Record<string, unknown> = {
    error: error.message,
    code: error.hint ?? error.code ?? "error",
  };
  switch (error.code) {
    case "42501":
      return json(body, 403);
    case "22023":
      return json(body, 400);
    case "P0002":
      return json(body, 404);
    case "23514":
      if (error.hint === "rate_limited") {
        const retryAfter = Math.max(
          1,
          Number.parseInt(error.details ?? "", 10) || 60,
        );
        return json({ ...body, retry_after: retryAfter }, 429, {
          "Retry-After": String(retryAfter),
        });
      }
      return json(body, 409);
    default:
      return json(
        { error: "Verification is unavailable", code: "unavailable" },
        500,
      );
  }
}

function firstRow<T>(data: unknown): T | null {
  return Array.isArray(data) ? ((data[0] as T) ?? null) : ((data as T) ?? null);
}

const channels: readonly ClaimPinChannel[] = ["email", "sms", "voice"];

interface IssueRow {
  outcome: string;
  pin: string | null;
  destination: string | null;
  channel: ClaimPinChannel;
  business_name: string | null;
  expires_at: string | null;
}

export function createClaimVerificationHandler(deps: ClaimVerificationDeps) {
  function provider(channel: ClaimPinChannel) {
    return deps.selectProvider(channel);
  }

  // Issue (service role), send, record delivery.
  async function sendPin(
    verificationId: string,
    selected: ClaimPinProvider,
    extra: Record<string, unknown>,
  ): Promise<Response> {
    const issued = await deps.serviceRpc("issue_claim_pin", {
      p_verification_id: verificationId,
      p_code_mode: selected.codeMode,
    });
    if (issued.error) return rpcErrorResponse(issued.error);
    const row = firstRow<IssueRow>(issued.data);
    if (!row || row.outcome !== "send" || !row.destination) {
      const outcome = row?.outcome ?? "unavailable";
      return json({
        ...extra,
        verification_id: verificationId,
        outcome: outcome === "manual_review" ? "manual_review" : outcome,
        state: outcome === "manual_review" ? "manual_required" : outcome,
        reasons: outcome === "manual_review" ? ["send_budget_exhausted"] : [],
      });
    }
    let result;
    try {
      result = await selected.send({
        destination: row.destination,
        channel: row.channel,
        pin: row.pin,
        businessName: row.business_name ?? "",
        verificationId,
        expiresAt: row.expires_at ?? "",
      });
    } catch {
      result = {
        accepted: false,
        providerRef: null,
        errorCode: "provider_exception",
      };
    }
    const recorded = await deps.serviceRpc("record_claim_pin_delivery", {
      p_verification_id: verificationId,
      p_provider: selected.name,
      p_provider_ref: result.providerRef,
      p_outcome: result.accepted ? "accepted" : "failed",
      p_error_code: result.accepted ? null : (result.errorCode ?? "failed"),
    });
    if (recorded.error) return rpcErrorResponse(recorded.error);
    const state =
      firstRow<{ state: string }>(recorded.data)?.state ?? "awaiting_pin";
    const headers: Record<string, string> =
      selected.name === "fake" && row.pin ? { "X-Fake-Pin": row.pin } : {};
    return json(
      {
        ...extra,
        verification_id: verificationId,
        outcome: result.accepted ? "sent" : "delivery_failed",
        state,
        expires_at: row.expires_at,
      },
      200,
      headers,
    );
  }

  return async function handle(request: Request): Promise<Response> {
    if (request.method === "OPTIONS")
      return new Response("ok", { headers: cors });
    if (request.method !== "POST")
      return json({ error: "Method not allowed" }, 405);
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return json(
        { error: "Sign in to verify a claim", code: "unauthorized" },
        401,
      );
    }
    const jwt = authorization.slice(7);
    const route = new URL(request.url).pathname
      .split("/")
      .filter(Boolean)
      .pop();
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return json({ error: "Send a JSON body", code: "bad_request" }, 400);
    }
    if (!body || typeof body !== "object") {
      return json({ error: "Send a JSON body", code: "bad_request" }, 400);
    }

    try {
      if (route === "start") {
        const channel = (body.channel ?? "email") as ClaimPinChannel;
        if (!channels.includes(channel)) {
          return json(
            {
              error: "Choose email to receive a code",
              code: "channel_unavailable",
            },
            400,
          );
        }
        const selected = provider(channel);
        if (!selected) {
          return json({
            verification_id: null,
            outcome: "manual_review",
            state: "none",
            reasons: ["channel_unavailable"],
          });
        }
        const begun = await deps.userRpc(jwt, "begin_claim_verification", {
          p_request_id: body.request_id,
          p_business_name: body.business_name,
          p_street_address: body.street_address,
          p_postal_code: body.postal_code,
          p_channel: channel,
          p_domain_mailbox: body.domain_mailbox ?? null,
        });
        if (begun.error) return rpcErrorResponse(begun.error);
        const row = firstRow<{
          verification_id: string;
          outcome: string;
          state: string;
          reasons: string[];
          destination_display: string | null;
        }>(begun.data);
        if (!row) return rpcErrorResponse({ message: "No result" });
        const summary = {
          verification_id: row.verification_id,
          outcome: row.outcome,
          state: row.state,
          reasons: row.reasons ?? [],
          destination_display: row.destination_display,
        };
        if (row.outcome !== "send" || row.state !== "ready_to_send") {
          return json(summary);
        }
        return await sendPin(row.verification_id, selected, {
          reasons: summary.reasons,
          destination_display: summary.destination_display,
        });
      }

      if (route === "resend") {
        const selected = provider("email");
        if (!selected) {
          return json(
            {
              error: "Codes cannot be sent right now",
              code: "channel_unavailable",
            },
            503,
          );
        }
        const asked = await deps.userRpc(jwt, "request_claim_pin_resend", {
          p_verification_id: body.verification_id,
        });
        if (asked.error) return rpcErrorResponse(asked.error);
        const row = firstRow<{ verification_id: string; state: string }>(
          asked.data,
        );
        if (!row) return rpcErrorResponse({ message: "No result" });
        if (row.state !== "awaiting_pin") {
          return json({
            verification_id: row.verification_id,
            outcome: row.state,
            state: row.state,
          });
        }
        return await sendPin(row.verification_id, selected, {});
      }

      if (route === "confirm") {
        const confirmed = await deps.userRpc(jwt, "confirm_claim_pin", {
          p_verification_id: body.verification_id,
          p_pin: typeof body.pin === "string" ? body.pin : null,
        });
        if (confirmed.error) {
          if (confirmed.error.hint === "provider_mode") {
            // Provider-checked codes arrive with a paid SMS provider later.
            return json(
              {
                error: "This code cannot be checked yet",
                code: "provider_mode",
              },
              501,
            );
          }
          return rpcErrorResponse(confirmed.error);
        }
        return json(firstRow(confirmed.data));
      }
    } catch (error) {
      if (error instanceof ClaimPinConfigError) {
        return json(
          { error: "Verification is misconfigured", code: "misconfigured" },
          500,
        );
      }
      return json(
        { error: "Verification is unavailable", code: "unavailable" },
        500,
      );
    }
    return json({ error: "Not found" }, 404);
  };
}
