// CL-07 (#607 S2) invitation worker unit tests. The database RPCs and the email
// provider are faked; the RPCs are covered by supabase/tests/cl07_adoption_activation.sql.
import { describe, expect, it, vi } from "vitest";
import {
  activationInviteEmail,
  CONSENT_WORDING_STATUS,
} from "../_shared/adoption-activation-email.ts";
import {
  FakeOutreachEmailProvider,
  type OutreachEmailProvider,
  selectOutreachEmailProvider,
} from "../_shared/adoption-outreach-email.ts";
import type { RpcResult } from "../adoption-verification-outreach/handler.ts";
import {
  type ActivationInviteDeps,
  createActivationInviteHandler,
  inviteIdempotencyKey,
} from "./handler.ts";

const SECRET = "s".repeat(40);
const POSTAL = "1 Example Street, Testville, MI 00000";
const TOKEN = "a".repeat(64);
const ORIGIN = "https://app.example.test";
const LINK = `${ORIGIN}/adopted/invite#token=${TOKEN}`;
const STOP = `${ORIGIN}/adopted/stop-email#token=${TOKEN}`;

function row(overrides: Record<string, unknown> = {}) {
  return {
    delivery_id: "11111111-1111-1111-1111-111111111111",
    lease_token: "22222222-2222-2222-2222-222222222222",
    delivery_kind: "invitation",
    adopter_email: "adopter@example.test",
    adopter_name: "Sam Adopter",
    shelter_name: "Royal Oak Test Shelter",
    pet_name: "Biscuit",
    invitation_token: TOKEN,
    token_expires_at: "2027-01-29T17:00:00Z",
    is_demo: false,
    ...overrides,
  };
}

const post = (secret: string | null = SECRET) =>
  new Request("http://localhost/functions/v1/adoption-activation-outreach", {
    method: "POST",
    headers: secret ? { "x-adoption-invite-secret": secret } : {},
  });

/** A stand-in for the real provider: same name, nothing leaves the test. */
function mockResend(accepted = true) {
  const send = vi.fn(async () =>
    accepted
      ? { accepted: true, providerRef: "re_1" }
      : { accepted: false, providerRef: null, errorCode: "resend_429" },
  );
  return { name: "resend", send } satisfies OutreachEmailProvider;
}

function setup(
  options: {
    claim?: unknown[];
    complete?: RpcResult;
    purge?: RpcResult;
    provider?: OutreachEmailProvider | null;
    overrides?: Partial<ActivationInviteDeps>;
  } = {},
) {
  const provider =
    options.provider === undefined ? mockResend() : options.provider;
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const logs: Record<string, unknown>[] = [];
  const handler = createActivationInviteHandler({
    serviceRpc: async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "purge_adoption_activations")
        return (
          options.purge ?? {
            data: [
              { expired_count: 1, purged_count: 0, contact_cleared_count: 0 },
            ],
            error: null,
          }
        );
      if (fn === "claim_adoption_activation_deliveries")
        return { data: options.claim ?? [], error: null };
      return options.complete ?? { data: "sent", error: null };
    },
    selectProvider: () => provider,
    invokeSecret: SECRET,
    siteOrigin: ORIGIN,
    postalAddress: POSTAL,
    log: (entry) => logs.push(entry),
    ...options.overrides,
  });
  return { handler, calls, logs, provider };
}

describe("adoption invitation email", () => {
  const input = {
    kind: "invitation" as const,
    adopterName: "Sam",
    shelterName: "Royal Oak Test Shelter",
    petName: "Biscuit",
    acceptUrl: LINK,
    stopUrl: STOP,
    expiresAt: "2027-01-29T17:00:00Z",
    postalAddress: POSTAL,
  };

  it("names shelter and pet, with one button, a stop link, the expiry and a not-you line", () => {
    const email = activationInviteEmail(input);
    expect(email.subject).toBe(
      "Royal Oak Test Shelter invites you to claim Biscuit's ShelterCARD",
    );
    expect(email.text).toContain(
      "Royal Oak Test Shelter recorded that you adopted Biscuit.",
    );
    expect(email.text).toContain(LINK);
    expect(email.text).toContain("expires on January 29, 2027");
    expect(email.text).toContain("Not you, or did you not adopt Biscuit?");
    expect(email.text).toContain(STOP);
    expect(email.text).toContain(`ShelterPawtners, ${POSTAL}`);
    expect(email.html).toContain(`ShelterPawtners, ${POSTAL}`);
    expect(email.text.match(/https?:\/\//g)).toHaveLength(2);
    expect(email.html.match(/<a /g)).toHaveLength(2);
    expect(email.html).toContain(`href="${LINK}"`);
    expect(email.html).toContain(`href="${STOP}"`);
    expect(`${email.subject} ${email.text}`).not.toMatch(/[‒–—―!]/);
    expect(CONSENT_WORDING_STATUS).toBe("pending_attorney_review");
  });

  it("calls a reminder a reminder, without promising it is the last", () => {
    const email = activationInviteEmail({ ...input, kind: "reminder" });
    expect(email.subject).toMatch(/^Reminder:/);
    expect(email.text).toContain(
      "This is a reminder about an earlier invitation.",
    );
    expect(email.text).not.toMatch(/another|one reminder/);
    expect(email.text).toContain("You can stop these emails at any time.");
    expect(email.text).toContain(STOP);
  });

  it("escapes shelter-entered text in HTML and keeps the subject on one line", () => {
    const email = activationInviteEmail({
      ...input,
      petName: '<a href="https://evil.example">Rex</a>\r\nBcc: x',
    });
    expect(email.html.match(/<a /g)).toHaveLength(2);
    expect(email.html).toContain("&lt;a href=&quot;");
    expect(email.subject).not.toMatch(/[\r\n]/);
  });

  it("reads its own provider settings, not the verification outreach ones", () => {
    const env = (values: Record<string, string>) => (name: string) =>
      values[name];
    const select = (prefix: string) =>
      selectOutreachEmailProvider(
        env({
          [`${prefix}_EMAIL_PROVIDER`]: "resend",
          [`${prefix}_EMAIL_FROM`]: "a@example.test",
          RESEND_API_KEY: "k",
        }),
        vi.fn(),
        "ADOPTION_INVITE",
      );
    expect(select("ADOPTION_INVITE")?.name).toBe("resend");
    expect(select("ADOPTION_OUTREACH")).toBeNull();
  });
});

describe("adoption invitation handler", () => {
  it("refuses a wrong method or secret without touching the database", async () => {
    const { handler, calls } = setup();
    expect((await handler(new Request("http://localhost/"))).status).toBe(404);
    expect((await handler(post(null))).status).toBe(401);
    expect((await handler(post("x".repeat(40)))).status).toBe(401);
    const unset = setup({ overrides: { invokeSecret: undefined } });
    expect((await unset.handler(post())).status).toBe(503);
    expect(calls).toHaveLength(0);
    expect(unset.calls).toHaveLength(0);
  });

  it("purges but claims and sends nothing when email is not configured", async () => {
    for (const options of [
      { provider: null },
      { overrides: { siteOrigin: null } },
      { overrides: { postalAddress: undefined } },
      { overrides: { postalAddress: "  " } },
    ]) {
      const { handler, calls } = setup({ ...options, claim: [row()] });
      expect(await (await handler(post())).json()).toMatchObject({
        status: "not_configured",
        sent: 0,
        retention: { expired_count: 1 },
      });
      expect(calls.map((c) => c.fn)).toEqual(["purge_adoption_activations"]);
    }
  });

  it("sends each claimed delivery and marks it under its lease", async () => {
    const provider = mockResend();
    const { handler, calls, logs } = setup({
      provider,
      claim: [row(), row({ delivery_kind: "reminder" })],
    });
    const response = await handler(post());
    const body = await response.text();
    expect(JSON.parse(body)).toMatchObject({
      sent: 2,
      invitations_sent: 1,
      reminders_sent: 1,
      failed: 0,
    });
    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "adopter@example.test",
        text: expect.stringContaining(LINK),
        html: expect.stringContaining(LINK),
        idempotencyKey: await inviteIdempotencyKey(row()),
      }),
    );
    expect(calls[2].args).toEqual({
      p_delivery_id: row().delivery_id,
      p_lease_token: row().lease_token,
      p_delivered: true,
      p_error_code: null,
    });
    for (const secret of [TOKEN, "adopter@example.test", "Sam Adopter"]) {
      expect(body).not.toContain(secret);
      expect(JSON.stringify(logs)).not.toContain(secret);
    }
  });

  it("keeps one duplicate-check key per link, whatever the lease", async () => {
    const key = await inviteIdempotencyKey(row());
    expect(await inviteIdempotencyKey(row({ lease_token: "other" }))).toBe(key);
    expect(
      await inviteIdempotencyKey(row({ invitation_token: "b".repeat(64) })),
    ).not.toBe(key);
    expect(key).not.toContain(TOKEN);
  });

  it("records a failed send with the provider error code", async () => {
    const { handler, calls } = setup({
      provider: mockResend(false),
      claim: [row()],
      complete: { data: "retry_scheduled", error: null },
    });
    expect(await (await handler(post())).json()).toMatchObject({
      sent: 0,
      failed: 1,
      outcomes: { retry_scheduled: 1 },
    });
    expect(calls[2].args).toMatchObject({
      p_delivered: false,
      p_error_code: "resend_429",
    });
  });

  it("never sends a demo row to a real provider", async () => {
    const provider = mockResend();
    const { handler, calls } = setup({
      provider,
      claim: [row({ is_demo: true })],
      complete: { data: "retry_scheduled", error: null },
    });
    expect(await (await handler(post())).json()).toMatchObject({
      sent: 0,
      failed: 0,
      demo_suppressed: 1,
    });
    expect(provider.send).not.toHaveBeenCalled();
    expect(calls[2].args).toMatchObject({
      p_delivered: false,
      p_error_code: "demo_suppressed",
    });
    const fake = new FakeOutreachEmailProvider();
    await setup({
      provider: fake,
      claim: [row({ is_demo: true })],
    }).handler(post());
    expect(fake.sent).toHaveLength(1);
  });

  it("stops before claiming when the purge fails", async () => {
    const { handler, calls } = setup({
      purge: { data: null, error: { message: "boom" } },
    });
    expect((await handler(post())).status).toBe(503);
    expect(calls).toHaveLength(1);
  });
});
