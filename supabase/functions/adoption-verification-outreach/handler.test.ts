// J1 (#442) adoption verification outreach unit tests (Vitest; the repo runs
// no Deno tests). The database RPCs are faked here; their behaviour is covered
// by supabase/tests/j1_adoption_verification_outreach.sql.
import { describe, expect, it, vi } from "vitest";
import {
  FakeOutreachEmailProvider,
  formatDateOnly,
  guardianExpiryEmail,
  OutreachConfigError,
  outreachSiteOrigin,
  ResendOutreachEmailProvider,
  selectOutreachEmailProvider,
  shelterOutreachEmail,
} from "../_shared/adoption-outreach-email.ts";
import {
  createOutreachHandler,
  NOT_CONFIGURED_MESSAGE,
  type OutreachDeps,
  type RpcResult,
} from "./handler.ts";

const RID = "11111111-1111-1111-1111-111111111111";
const LEASE = "22222222-2222-2222-2222-222222222222";
const TOKEN = "a".repeat(64);
const SECRET = "s".repeat(40);
const ORIGIN = "https://app.example.test";

function claimRow(overrides: Record<string, unknown> = {}) {
  return {
    request_id: RID,
    lease_token: LEASE,
    outreach_kind: "initial",
    reminder_number: 0,
    responder_token: TOKEN,
    token_expires_at: "2027-01-09T17:00:00Z",
    first_sent_at: null,
    shelter_email: "adoptions@shelter.example",
    shelter_name: "Royal Oak Test Shelter",
    shelter_contact_name: "Pat",
    pet_name: "Biscuit",
    approximate_adoption_date: "2026-11-01",
    ...overrides,
  };
}

function post(secret: string | null = SECRET) {
  return new Request(
    "http://localhost/functions/v1/adoption-verification-outreach",
    {
      method: "POST",
      headers: secret ? { "x-adoption-outreach-secret": secret } : {},
    },
  );
}

function setup(
  options: {
    claim?: unknown[];
    expired?: unknown[];
    complete?: RpcResult;
    provider?: FakeOutreachEmailProvider | null;
    overrides?: Partial<OutreachDeps>;
  } = {},
) {
  const provider =
    options.provider === undefined
      ? new FakeOutreachEmailProvider()
      : options.provider;
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const logs: Record<string, unknown>[] = [];
  const serviceRpc = vi.fn(
    async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "expire_adoption_verification_requests")
        return { data: options.expired ?? [], error: null };
      if (fn === "claim_adoption_verification_outreach")
        return { data: options.claim ?? [], error: null };
      if (fn === "complete_adoption_verification_outreach")
        return options.complete ?? { data: "sent", error: null };
      return { data: null, error: null };
    },
  );
  const handler = createOutreachHandler({
    serviceRpc,
    selectProvider: () => provider,
    invokeSecret: SECRET,
    siteOrigin: ORIGIN,
    log: (entry) => logs.push(entry),
    ...options.overrides,
  });
  return { handler, calls, logs, provider };
}

const dashes = /[‒–—―]/;
const clinical = /medical|vaccin|diagnos|medication|clinic|health|allerg/i;

describe("adoption outreach email copy", () => {
  const base = {
    kind: "initial" as const,
    reminderNumber: 0,
    shelterName: "Royal Oak Test Shelter",
    shelterContactName: null,
    petName: "Biscuit",
    approximateAdoptionDate: "2026-11-01",
    responderUrl: `${ORIGIN}/verify/adoption/${TOKEN}`,
    expiresAt: "2027-01-09T17:00:00Z",
    firstSentAt: null,
  };

  it("asks the shelter plainly and links only to the responder page", () => {
    const email = shelterOutreachEmail(base);
    expect(email.subject).toBe(
      "Please confirm an adoption from Royal Oak Test Shelter",
    );
    expect(email.text).toContain("Hello Royal Oak Test Shelter team,");
    expect(email.text).toContain("Pet name at adoption: Biscuit");
    expect(email.text).toContain("Approximate adoption date: November 1, 2026");
    expect(email.text).toContain(`${ORIGIN}/verify/adoption/${TOKEN}`);
    expect(email.text).toContain('"Confirm this adoption"');
    expect(email.text).toContain('"I cannot confirm this adoption"');
    expect(email.text).toContain("It expires on January 9, 2027.");
    expect(email.text).toContain("does not open the Guardian's account");
    expect(email.text.match(/https?:\/\//g)).toHaveLength(1);
  });

  it("greets a named contact and handles a missing adoption date", () => {
    const email = shelterOutreachEmail({
      ...base,
      shelterContactName: " Pat ",
      approximateAdoptionDate: null,
    });
    expect(email.text.startsWith("Hello Pat,")).toBe(true);
    expect(email.text).toContain("Approximate adoption date: Not provided");
  });

  it("words reminders and the last reminder differently", () => {
    const first = shelterOutreachEmail({
      ...base,
      kind: "reminder",
      reminderNumber: 1,
      firstSentAt: "2026-12-10T15:00:00Z",
    });
    expect(first.subject).toBe(
      "Reminder: please confirm an adoption from Royal Oak Test Shelter",
    );
    expect(first.text).toContain(
      "On December 10, 2026 we asked you to confirm",
    );
    expect(first.text).toContain(
      "Any earlier link we sent for this request also works",
    );
    expect(first.text).not.toContain("last reminder");

    const last = shelterOutreachEmail({
      ...base,
      kind: "reminder",
      reminderNumber: 3,
      firstSentAt: "2026-12-10T15:00:00Z",
    });
    expect(last.subject).toBe(
      "Last reminder: please confirm an adoption from Royal Oak Test Shelter",
    );
    expect(last.text).toContain(
      "This is the last reminder. The request closes on January 9, 2027.",
    );
  });

  it("tells the Guardian the request expired and what to do next", () => {
    const email = guardianExpiryEmail({
      shelterName: "Royal Oak Test Shelter",
      petName: "Biscuit",
    });
    expect(email.subject).toBe(
      "Your adoption confirmation request has expired",
    );
    expect(email.text).toContain("did not receive an answer within 30 days");
    expect(email.text).toContain(
      "Nothing in Biscuit's Digital Pet Passport has changed.",
    );
    expect(email.text).toContain("send a new request");
  });

  it("uses no em or en dashes and no clinical wording in any email", () => {
    const all = [
      shelterOutreachEmail(base),
      shelterOutreachEmail({
        ...base,
        kind: "reminder",
        reminderNumber: 2,
        firstSentAt: "2026-12-10T15:00:00Z",
      }),
      shelterOutreachEmail({
        ...base,
        kind: "reminder",
        reminderNumber: 3,
        firstSentAt: null,
      }),
      guardianExpiryEmail({
        shelterName: "Royal Oak Test Shelter",
        petName: "Biscuit",
      }),
    ];
    for (const email of all) {
      expect(email.subject).not.toMatch(dashes);
      expect(email.text).not.toMatch(dashes);
      expect(`${email.subject} ${email.text}`).not.toMatch(clinical);
      expect(email.text).not.toMatch(/!/);
    }
  });

  it("formats a date-only value without a time-zone shift", () => {
    expect(formatDateOnly("2026-01-01")).toBe("January 1, 2026");
  });
});

describe("outreach provider selection", () => {
  const fetchImpl = vi.fn();

  it("returns null when no provider is configured", () => {
    expect(selectOutreachEmailProvider(() => undefined, fetchImpl)).toBeNull();
  });

  it("allows the fake provider only on a local stack", () => {
    const env = (local: boolean) => (name: string) =>
      ({
        ADOPTION_OUTREACH_EMAIL_PROVIDER: "fake",
        SUPABASE_URL: local ? "http://kong:8000" : "https://abc.supabase.co",
      })[name];
    expect(selectOutreachEmailProvider(env(true), fetchImpl)?.name).toBe(
      "fake",
    );
    expect(() => selectOutreachEmailProvider(env(false), fetchImpl)).toThrow(
      OutreachConfigError,
    );
  });

  it("needs the shared Resend key and a from address", () => {
    const env = (values: Record<string, string>) => (name: string) =>
      ({ ADOPTION_OUTREACH_EMAIL_PROVIDER: "resend", ...values })[name];
    expect(
      selectOutreachEmailProvider(env({ RESEND_API_KEY: "k" }), fetchImpl),
    ).toBeNull();
    expect(
      selectOutreachEmailProvider(
        env({
          RESEND_API_KEY: "k",
          ADOPTION_OUTREACH_EMAIL_FROM: "ShelterPawtners <verify@example.test>",
        }),
        fetchImpl,
      )?.name,
    ).toBe("resend");
  });

  it("sends plain text through Resend with the idempotency key and reply-to", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200 }),
    );
    const provider = new ResendOutreachEmailProvider({
      apiKey: "key",
      from: "ShelterPawtners <verify@example.test>",
      replyTo: "help@example.test",
      fetch: fetchMock,
    });
    const result = await provider.send({
      to: "a@example.test",
      subject: "S",
      text: "T",
      idempotencyKey: "k1",
    });
    expect(result).toEqual({ accepted: true, providerRef: "re_1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "k1",
    );
    expect(JSON.parse(init.body as string)).toEqual({
      from: "ShelterPawtners <verify@example.test>",
      to: ["a@example.test"],
      subject: "S",
      text: "T",
      reply_to: "help@example.test",
    });
  });

  it("maps a Resend rejection to a storable error code", async () => {
    const provider = new ResendOutreachEmailProvider({
      apiKey: "key",
      from: "f@example.test",
      replyTo: null,
      fetch: async () => new Response("{}", { status: 422 }),
    });
    expect(
      await provider.send({
        to: "a",
        subject: "S",
        text: "T",
        idempotencyKey: "k",
      }),
    ).toEqual({
      accepted: false,
      providerRef: null,
      errorCode: "resend_422",
    });
  });

  it("accepts only https origins, or http on a local host", () => {
    expect(outreachSiteOrigin("https://app.example.test/some/path")).toBe(
      "https://app.example.test",
    );
    expect(outreachSiteOrigin("http://127.0.0.1:5173")).toBe(
      "http://127.0.0.1:5173",
    );
    expect(outreachSiteOrigin("http://app.example.test")).toBeNull();
    expect(outreachSiteOrigin("not a url")).toBeNull();
    expect(outreachSiteOrigin(undefined)).toBeNull();
  });
});

describe("adoption outreach handler", () => {
  it("refuses methods other than POST", async () => {
    const { handler, calls } = setup();
    expect(
      (await handler(new Request("http://localhost/", { method: "GET" })))
        .status,
    ).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("refuses a missing or wrong invoke secret without touching the database", async () => {
    const { handler, calls } = setup();
    expect((await handler(post(null))).status).toBe(401);
    expect((await handler(post("x".repeat(40)))).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("is unavailable when no invoke secret is set", async () => {
    const { handler, calls } = setup({
      overrides: { invokeSecret: undefined },
    });
    const response = await handler(post());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      status: "not_configured",
      sent: 0,
    });
    expect(calls).toHaveLength(0);
  });

  it("sends nothing, changes nothing and says so with no email provider", async () => {
    const { handler, calls, logs } = setup({
      provider: null,
      claim: [claimRow()],
    });
    const response = await handler(post());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "not_configured",
      sent: 0,
      message: NOT_CONFIGURED_MESSAGE,
    });
    expect(calls).toHaveLength(0);
    expect(logs).toEqual([
      { event: "adoption_outreach_not_configured", reason: "email_provider" },
    ]);
  });

  it("sends nothing without a valid site origin", async () => {
    const { handler, calls, provider } = setup({
      overrides: { siteOrigin: null },
      claim: [claimRow()],
    });
    expect(await (await handler(post())).json()).toMatchObject({
      status: "not_configured",
      sent: 0,
    });
    expect(calls).toHaveLength(0);
    expect(provider?.sent).toHaveLength(0);
  });

  it("reports a forbidden provider configuration", async () => {
    const { handler, calls } = setup({
      overrides: {
        selectProvider: () => {
          throw new OutreachConfigError(
            "The fake outreach provider only runs on a local stack",
          );
        },
      },
    });
    const response = await handler(post());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      status: "misconfigured",
      sent: 0,
    });
    expect(calls).toHaveLength(0);
  });

  it("emails each claimed request and records delivery under its lease", async () => {
    const { handler, calls, provider } = setup({ claim: [claimRow()] });
    const response = await handler(post());
    const body = await response.json();
    expect(body).toMatchObject({
      status: "ok",
      provider: "fake",
      sent: 1,
      initial_sent: 1,
      failed: 0,
      outcomes: { sent: 1 },
    });
    expect(provider?.sent).toHaveLength(1);
    expect(provider?.sent[0].to).toBe("adoptions@shelter.example");
    expect(provider?.sent[0].text).toContain(
      `${ORIGIN}/verify/adoption/${TOKEN}`,
    );
    expect(provider?.sent[0].idempotencyKey).toBe(
      `adoption-outreach-${RID}-${LEASE}`,
    );
    expect(calls.map((c) => c.fn)).toEqual([
      "expire_adoption_verification_requests",
      "claim_adoption_verification_outreach",
      "complete_adoption_verification_outreach",
    ]);
    expect(calls[2].args).toEqual({
      p_request_id: RID,
      p_lease_token: LEASE,
      p_delivered: true,
      p_error_code: null,
    });
  });

  it("never returns or logs the token, link or email address", async () => {
    const { handler, logs } = setup({
      claim: [claimRow()],
      expired: [
        {
          request_id: RID,
          guardian_email: "guardian@example.test",
          shelter_name: "S",
          pet_name: "P",
        },
      ],
    });
    const text = await (await handler(post())).text();
    const logged = JSON.stringify(logs);
    for (const secret of [
      TOKEN,
      "adoptions@shelter.example",
      "guardian@example.test",
      "/verify/adoption/",
    ]) {
      expect(text).not.toContain(secret);
      expect(logged).not.toContain(secret);
    }
  });

  it("records a failed send with the provider error code", async () => {
    const provider = new FakeOutreachEmailProvider(
      new Set(["adoptions@shelter.example"]),
    );
    const { handler, calls } = setup({
      provider,
      claim: [claimRow()],
      complete: { data: "retry_scheduled", error: null },
    });
    const body = await (await handler(post())).json();
    expect(body).toMatchObject({
      sent: 0,
      failed: 1,
      outcomes: { retry_scheduled: 1 },
    });
    expect(calls[2].args).toMatchObject({
      p_delivered: false,
      p_error_code: "fake_rejected",
    });
  });

  it("counts reminders separately", async () => {
    const { handler, provider } = setup({
      claim: [
        claimRow({
          outreach_kind: "reminder",
          reminder_number: 3,
          first_sent_at: "2026-12-10T15:00:00Z",
        }),
      ],
      complete: { data: "reminder_recorded", error: null },
    });
    const body = await (await handler(post())).json();
    expect(body).toMatchObject({ sent: 1, initial_sent: 0, reminders_sent: 1 });
    expect(provider?.sent[0].subject).toMatch(/^Last reminder:/);
  });

  it("sends each Guardian expiry notice once and records it", async () => {
    const { handler, calls, provider } = setup({
      expired: [
        {
          request_id: RID,
          guardian_email: "guardian@example.test",
          shelter_name: "Royal Oak Test Shelter",
          pet_name: "Biscuit",
        },
      ],
    });
    const body = await (await handler(post())).json();
    expect(body).toMatchObject({ expiry_notices_sent: 1, sent: 0 });
    expect(provider?.sent[0]).toMatchObject({
      to: "guardian@example.test",
      idempotencyKey: `adoption-expiry-${RID}`,
    });
    expect(
      calls.find((c) => c.fn === "record_adoption_verification_expiry_notice")
        ?.args,
    ).toEqual({
      p_request_id: RID,
      p_delivered: true,
      p_error_code: null,
    });
  });

  it("stops before sending when the claim fails", async () => {
    const serviceRpc = vi.fn(async (fn: string) =>
      fn === "claim_adoption_verification_outreach"
        ? { data: null, error: { message: "boom" } }
        : { data: [], error: null },
    );
    const provider = new FakeOutreachEmailProvider();
    const handler = createOutreachHandler({
      serviceRpc,
      selectProvider: () => provider,
      invokeSecret: SECRET,
      siteOrigin: ORIGIN,
      log: () => undefined,
    });
    const response = await handler(post());
    expect(response.status).toBe(503);
    expect(provider.sent).toHaveLength(0);
  });
});
