// J1 (#442) adoption verification outreach worker. One POST runs one batch:
//   1. expire_adoption_verification_requests: close unanswered requests after
//      30 days and send each Guardian one notice;
//   2. claim_adoption_verification_outreach: initial emails, retries and the
//      day 10, 20 and 27 reminders, each with a fresh single-use link;
//   3. complete_adoption_verification_outreach: record each result.
// Called by a scheduler with the x-adoption-outreach-secret header
// (verify_jwt = false, like support-delivery). With no email provider or site
// origin configured it sends nothing, changes no request and says so.
// Responses and logs never carry tokens, links or email addresses.

import {
  guardianExpiryEmail,
  OutreachConfigError,
  type OutreachEmailProvider,
  shelterOutreachEmail,
} from "../_shared/adoption-outreach-email.ts";

export interface RpcError {
  code?: string;
  message: string;
}
export interface RpcResult {
  data: unknown;
  error: RpcError | null;
}

export interface OutreachDeps {
  serviceRpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  /** May throw OutreachConfigError for a forbidden configuration. */
  selectProvider: () => OutreachEmailProvider | null;
  invokeSecret: string | undefined;
  /** Validated origin for responder links, or null. */
  siteOrigin: string | null;
  log?: (entry: Record<string, unknown>) => void;
}

interface ClaimRow {
  request_id: string;
  lease_token: string;
  outreach_kind: "initial" | "reminder";
  reminder_number: number;
  responder_token: string;
  token_expires_at: string;
  first_sent_at: string | null;
  shelter_email: string;
  shelter_name: string;
  shelter_contact_name: string | null;
  pet_name: string;
  approximate_adoption_date: string | null;
}

interface ExpiredRow {
  request_id: string;
  guardian_email: string;
  shelter_name: string;
  pet_name: string;
}

export const CLAIM_LIMIT = 25;
export const LEASE_SECONDS = 300;
export const EXPIRE_LIMIT = 100;

export const NOT_CONFIGURED_MESSAGE =
  "Adoption outreach email is not configured, so nothing was sent and no request changed.";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function hasExpectedSecret(
  actual: string | null,
  expected: string | undefined,
) {
  if (!actual || !expected || actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let index = 0; index < actual.length; index += 1) {
    mismatch |= actual.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return mismatch === 0;
}

function rows<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

export function responderUrl(origin: string, token: string) {
  return `${origin}/verify/adoption/${encodeURIComponent(token)}`;
}

export function createOutreachHandler(deps: OutreachDeps) {
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ error: "Not found" }, 404);

    if (!deps.invokeSecret) {
      log({
        event: "adoption_outreach_not_configured",
        reason: "invoke_secret",
      });
      return json(
        { status: "not_configured", sent: 0, message: NOT_CONFIGURED_MESSAGE },
        503,
      );
    }
    if (
      !hasExpectedSecret(
        request.headers.get("x-adoption-outreach-secret"),
        deps.invokeSecret,
      )
    ) {
      return json({ error: "Unauthorized" }, 401);
    }

    let provider: OutreachEmailProvider | null;
    try {
      provider = deps.selectProvider();
    } catch (error) {
      if (error instanceof OutreachConfigError) {
        log({ event: "adoption_outreach_misconfigured" });
        return json(
          { status: "misconfigured", sent: 0, message: error.message },
          503,
        );
      }
      throw error;
    }
    if (!provider || !deps.siteOrigin) {
      log({
        event: "adoption_outreach_not_configured",
        reason: provider ? "site_origin" : "email_provider",
      });
      return json({
        status: "not_configured",
        sent: 0,
        message: NOT_CONFIGURED_MESSAGE,
      });
    }

    const summary = {
      status: "ok",
      provider: provider.name,
      sent: 0,
      initial_sent: 0,
      reminders_sent: 0,
      failed: 0,
      expiry_notices_sent: 0,
      expiry_notices_failed: 0,
      outcomes: {} as Record<string, number>,
    };

    // 1. Expiry first, so a request past its window is never reminded.
    const expired = await deps.serviceRpc(
      "expire_adoption_verification_requests",
      {
        p_limit: EXPIRE_LIMIT,
      },
    );
    if (expired.error) {
      log({ event: "adoption_outreach_expire_failed" });
      return json(
        { error: "Adoption outreach is temporarily unavailable." },
        503,
      );
    }
    for (const row of rows<ExpiredRow>(expired.data)) {
      const message = guardianExpiryEmail({
        shelterName: row.shelter_name,
        petName: row.pet_name,
      });
      const result = await provider.send({
        to: row.guardian_email,
        subject: message.subject,
        text: message.text,
        idempotencyKey: `adoption-expiry-${row.request_id}`,
      });
      await deps.serviceRpc("record_adoption_verification_expiry_notice", {
        p_request_id: row.request_id,
        p_delivered: result.accepted,
        p_error_code: result.accepted ? null : (result.errorCode ?? null),
      });
      if (result.accepted) summary.expiry_notices_sent += 1;
      else summary.expiry_notices_failed += 1;
    }

    // 2. Claim due sends and reminders under a lease.
    const claimed = await deps.serviceRpc(
      "claim_adoption_verification_outreach",
      {
        p_limit: CLAIM_LIMIT,
        p_lease_seconds: LEASE_SECONDS,
      },
    );
    if (claimed.error) {
      log({ event: "adoption_outreach_claim_failed" });
      return json(
        { error: "Adoption outreach is temporarily unavailable." },
        503,
      );
    }

    for (const row of rows<ClaimRow>(claimed.data)) {
      const message = shelterOutreachEmail({
        kind: row.outreach_kind,
        reminderNumber: row.reminder_number,
        shelterName: row.shelter_name,
        shelterContactName: row.shelter_contact_name,
        petName: row.pet_name,
        approximateAdoptionDate: row.approximate_adoption_date,
        responderUrl: responderUrl(deps.siteOrigin, row.responder_token),
        expiresAt: row.token_expires_at,
        firstSentAt: row.first_sent_at,
      });
      const result = await provider.send({
        to: row.shelter_email,
        subject: message.subject,
        text: message.text,
        // A retried call for the same lease is de-duplicated by the provider.
        idempotencyKey: `adoption-outreach-${row.request_id}-${row.lease_token}`,
      });
      const completed = await deps.serviceRpc(
        "complete_adoption_verification_outreach",
        {
          p_request_id: row.request_id,
          p_lease_token: row.lease_token,
          p_delivered: result.accepted,
          p_error_code: result.accepted ? null : (result.errorCode ?? null),
        },
      );
      const outcome = completed.error
        ? "complete_failed"
        : typeof completed.data === "string"
          ? completed.data
          : "unknown";
      summary.outcomes[outcome] = (summary.outcomes[outcome] ?? 0) + 1;
      if (result.accepted && !completed.error) {
        summary.sent += 1;
        if (row.outreach_kind === "initial") summary.initial_sent += 1;
        else summary.reminders_sent += 1;
      } else {
        summary.failed += 1;
      }
    }

    log({ event: "adoption_outreach_complete", ...summary });
    return json(summary);
  };
}
