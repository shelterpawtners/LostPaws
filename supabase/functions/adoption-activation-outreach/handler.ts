// CL-07 (#607 S2) adoption invitation worker. One POST runs one batch:
//   1. purge_adoption_activations: expire old invitations, removing no data
//      (runs even when email is not configured);
//   2. claim_adoption_activation_deliveries: queued invitations, reminders and
//      retries, each with a fresh single-use link. It also queues the scheduled
//      reminders, when an administrator has switched them on;
//   3. complete_adoption_activation_delivery: record each result.
// The shelter queues the invitation and its own reminder
// (send_adoption_activation); this worker only sends what is queued. Called by a scheduler with the
// x-adoption-invite-secret header (verify_jwt = false). With no email provider,
// site origin or postal address configured it claims and sends nothing and says so.
// Responses and logs never carry tokens, links, names or email addresses.

import {
  acceptInviteUrl,
  activationInviteEmail,
  stopEmailUrl,
} from "../_shared/adoption-activation-email.ts";
import {
  OutreachConfigError,
  type OutreachEmailProvider,
} from "../_shared/adoption-outreach-email.ts";
import {
  hasExpectedSecret,
  type RpcResult,
} from "../adoption-verification-outreach/handler.ts";

export interface ActivationInviteDeps {
  serviceRpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  /** May throw OutreachConfigError for a forbidden configuration. */
  selectProvider: () => OutreachEmailProvider | null;
  invokeSecret: string | undefined;
  /** Validated origin for invitation links, or null. */
  siteOrigin: string | null;
  /** Sender's postal address. Nothing is sent without one. */
  postalAddress: string | undefined;
  log?: (entry: Record<string, unknown>) => void;
}

interface DeliveryRow {
  delivery_id: string;
  lease_token: string;
  delivery_kind: "invitation" | "reminder";
  adopter_email: string;
  adopter_name: string;
  shelter_name: string;
  pet_name: string;
  invitation_token: string;
  token_expires_at: string;
  is_demo: boolean;
}

export const CLAIM_LIMIT = 25;
export const LEASE_SECONDS = 300;

export const NOT_CONFIGURED_MESSAGE =
  "Adoption invitation email is not configured, so nothing was sent.";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** One key per emailed link. The link itself never leaves as a key. */
export async function inviteIdempotencyKey(
  row: Pick<DeliveryRow, "delivery_id" | "invitation_token">,
) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${row.delivery_id}:${row.invitation_token}`),
  );
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `adoption-invite-${hex.slice(0, 48)}`;
}

export function createActivationInviteHandler(deps: ActivationInviteDeps) {
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));
  const unavailable = (event: string) => {
    log({ event });
    return json(
      { error: "Adoption invitations are temporarily unavailable." },
      503,
    );
  };

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ error: "Not found" }, 404);

    if (!deps.invokeSecret) {
      log({ event: "adoption_invite_not_configured", reason: "invoke_secret" });
      return json(
        { status: "not_configured", sent: 0, message: NOT_CONFIGURED_MESSAGE },
        503,
      );
    }
    if (
      !hasExpectedSecret(
        request.headers.get("x-adoption-invite-secret"),
        deps.invokeSecret,
      )
    ) {
      return json({ error: "Unauthorized" }, 401);
    }

    // 1. Expiry does not depend on email being configured.
    const purged = await deps.serviceRpc("purge_adoption_activations", {});
    if (purged.error) return unavailable("adoption_invite_purge_failed");
    const retention = Array.isArray(purged.data) ? purged.data[0] : null;

    let provider: OutreachEmailProvider | null;
    try {
      provider = deps.selectProvider();
    } catch (error) {
      if (!(error instanceof OutreachConfigError)) throw error;
      log({ event: "adoption_invite_misconfigured" });
      return json(
        { status: "misconfigured", sent: 0, message: error.message },
        503,
      );
    }
    const postalAddress = deps.postalAddress?.trim();
    if (!provider || !deps.siteOrigin || !postalAddress) {
      log({
        event: "adoption_invite_not_configured",
        reason: !provider
          ? "email_provider"
          : !deps.siteOrigin
            ? "site_origin"
            : "postal_address",
        retention,
      });
      return json({
        status: "not_configured",
        sent: 0,
        message: NOT_CONFIGURED_MESSAGE,
        retention,
      });
    }

    const summary = {
      status: "ok",
      provider: provider.name,
      sent: 0,
      invitations_sent: 0,
      reminders_sent: 0,
      failed: 0,
      demo_suppressed: 0,
      outcomes: {} as Record<string, number>,
      retention,
    };

    // 2. Claim queued invitations and reminders under a lease.
    const claimed = await deps.serviceRpc(
      "claim_adoption_activation_deliveries",
      { p_limit: CLAIM_LIMIT, p_lease_seconds: LEASE_SECONDS },
    );
    if (claimed.error) return unavailable("adoption_invite_claim_failed");
    const rows = Array.isArray(claimed.data)
      ? (claimed.data as DeliveryRow[])
      : [];

    for (const row of rows) {
      // Demo rows never reach a real email provider.
      const suppressed = row.is_demo && provider.name !== "fake";
      let result: { accepted: boolean; errorCode?: string };
      if (suppressed) {
        result = { accepted: false, errorCode: "demo_suppressed" };
      } else {
        const message = activationInviteEmail({
          kind: row.delivery_kind,
          adopterName: row.adopter_name,
          shelterName: row.shelter_name,
          petName: row.pet_name,
          acceptUrl: acceptInviteUrl(deps.siteOrigin, row.invitation_token),
          stopUrl: stopEmailUrl(deps.siteOrigin, row.invitation_token),
          expiresAt: row.token_expires_at,
          postalAddress,
        });
        result = await provider.send({
          to: row.adopter_email,
          ...message,
          // An attempt with no recorded result is claimed again with the same
          // link, so the provider drops the duplicate.
          idempotencyKey: await inviteIdempotencyKey(row),
        });
      }

      const completed = await deps.serviceRpc(
        "complete_adoption_activation_delivery",
        {
          p_delivery_id: row.delivery_id,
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
      if (suppressed) {
        summary.demo_suppressed += 1;
      } else if (result.accepted && !completed.error) {
        summary.sent += 1;
        if (row.delivery_kind === "reminder") summary.reminders_sent += 1;
        else summary.invitations_sent += 1;
      } else {
        summary.failed += 1;
      }
    }

    log({ event: "adoption_invite_complete", ...summary });
    return json(summary);
  };
}
