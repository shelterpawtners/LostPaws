// CL-04B Edge Function unit tests (Vitest; the repo runs no Deno tests).
// The database RPCs are faked here; their behaviour is covered by
// supabase/tests/cl04b_claim_verification.sql.
import { describe, expect, it, vi } from "vitest";
import {
  claimPinEmail,
  ClaimPinConfigError,
  FakeClaimPinProvider,
  isLocalSupabaseUrl,
  ResendClaimPinProvider,
  selectClaimPinProvider,
} from "../_shared/claim-pin-provider.ts";
import {
  createClaimVerificationHandler,
  type ClaimVerificationDeps,
  type RpcResult,
} from "./handler.ts";

const VID = "11111111-1111-1111-1111-111111111111";
const RID = "22222222-2222-2222-2222-222222222222";

function post(route: string, body: unknown, jwt: string | null = "user-jwt") {
  return new Request(
    `http://localhost/functions/v1/claim-verification/${route}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      },
      body: JSON.stringify(body),
    },
  );
}

function setup(
  overrides: Partial<Record<string, RpcResult>> = {},
  provider: ReturnType<
    ClaimVerificationDeps["selectProvider"]
  > = new FakeClaimPinProvider(),
) {
  const results: Record<string, RpcResult> = {
    begin_claim_verification: {
      data: [
        {
          verification_id: VID,
          outcome: "send",
          state: "ready_to_send",
          reasons: [],
          destination_display: "h***@fern.test",
        },
      ],
      error: null,
    },
    issue_claim_pin: {
      data: [
        {
          outcome: "send",
          pin: "123456",
          destination: "hello@fern.test",
          channel: "email",
          business_name: "Fern's Grooming",
          expires_at: "2026-12-09T15:30:00Z",
        },
      ],
      error: null,
    },
    record_claim_pin_delivery: {
      data: [{ state: "awaiting_pin" }],
      error: null,
    },
    request_claim_pin_resend: {
      data: [
        {
          verification_id: VID,
          state: "awaiting_pin",
          sends_left: 2,
          resend_after: null,
        },
      ],
      error: null,
    },
    confirm_claim_pin: {
      data: [
        {
          state: "verified",
          attempts_left: 5,
          request_status: "approved",
          organization_id: "org-1",
        },
      ],
      error: null,
    },
    ...overrides,
  };
  const calls: Array<{
    as: string;
    fn: string;
    args: Record<string, unknown>;
  }> = [];
  const deps: ClaimVerificationDeps = {
    userRpc: vi.fn(async (jwt, fn, args) => {
      calls.push({ as: jwt, fn, args });
      return results[fn];
    }),
    serviceRpc: vi.fn(async (fn, args) => {
      calls.push({ as: "service", fn, args });
      return results[fn];
    }),
    selectProvider: vi.fn(() => provider),
  };
  return { handle: createClaimVerificationHandler(deps), calls, provider };
}

const start = {
  request_id: RID,
  business_name: "Fern's Grooming",
  street_address: "100 N Main St",
  postal_code: "48067",
};

describe("claim-verification /start", () => {
  it("begins with the caller's JWT, issues with the service role, sends and records delivery", async () => {
    const { handle, calls, provider } = setup();
    const response = await handle(post("start", start));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(calls.map((c) => `${c.as}:${c.fn}`)).toEqual([
      "user-jwt:begin_claim_verification",
      "service:issue_claim_pin",
      "service:record_claim_pin_delivery",
    ]);
    expect(calls[0].args).toMatchObject({
      p_request_id: RID,
      p_channel: "email",
      p_domain_mailbox: null,
    });
    expect(calls[2].args).toMatchObject({
      p_provider: "fake",
      p_outcome: "accepted",
      p_error_code: null,
    });
    expect(body).toMatchObject({
      verification_id: VID,
      outcome: "sent",
      state: "awaiting_pin",
      destination_display: "h***@fern.test",
    });
    expect(JSON.stringify(body)).not.toContain("123456");
    expect(JSON.stringify(body)).not.toContain("hello@fern.test");
    expect(response.headers.get("X-Fake-Pin")).toBe("123456");
    expect((provider as FakeClaimPinProvider).sent[0]).toMatchObject({
      destination: "hello@fern.test",
      pin: "123456",
    });
  });

  it("routes to manual review and touches nothing when no provider is configured", async () => {
    const { handle, calls } = setup({}, null);
    const response = await handle(post("start", start));
    expect(await response.json()).toEqual({
      verification_id: null,
      outcome: "manual_review",
      state: "none",
      reasons: ["channel_unavailable"],
    });
    expect(calls).toEqual([]);
  });

  it("returns manual review and match failures without issuing a PIN", async () => {
    const { handle, calls } = setup({
      begin_claim_verification: {
        data: [
          {
            verification_id: VID,
            outcome: "manual_review",
            state: "manual_required",
            reasons: ["manual_check"],
            destination_display: null,
          },
        ],
        error: null,
      },
    });
    const body = await (await handle(post("start", start))).json();
    expect(body).toMatchObject({
      outcome: "manual_review",
      reasons: ["manual_check"],
    });
    expect(calls.map((c) => c.fn)).toEqual(["begin_claim_verification"]);
  });

  it("does not resend when a code is already out", async () => {
    const { handle, calls } = setup({
      begin_claim_verification: {
        data: [
          {
            verification_id: VID,
            outcome: "send",
            state: "awaiting_pin",
            reasons: [],
            destination_display: "h***@fern.test",
          },
        ],
        error: null,
      },
    });
    await handle(post("start", start));
    expect(calls.map((c) => c.fn)).toEqual(["begin_claim_verification"]);
  });

  it("reports the budget route when the PIN is not issued", async () => {
    const { handle, calls } = setup({
      issue_claim_pin: {
        data: [
          {
            outcome: "manual_review",
            pin: null,
            destination: null,
            channel: "email",
            business_name: null,
            expires_at: null,
          },
        ],
        error: null,
      },
    });
    const body = await (await handle(post("start", start))).json();
    expect(body).toMatchObject({
      outcome: "manual_review",
      reasons: ["send_budget_exhausted"],
    });
    expect(calls.map((c) => c.fn)).not.toContain("record_claim_pin_delivery");
  });

  it("records a failed delivery", async () => {
    const failing = new FakeClaimPinProvider();
    failing.send = async () => ({
      accepted: false,
      providerRef: null,
      errorCode: "resend_500",
    });
    const { handle, calls } = setup(
      {
        record_claim_pin_delivery: {
          data: [{ state: "awaiting_pin" }],
          error: null,
        },
      },
      failing,
    );
    const body = await (await handle(post("start", start))).json();
    expect(body.outcome).toBe("delivery_failed");
    expect(calls[2].args).toMatchObject({
      p_outcome: "failed",
      p_error_code: "resend_500",
    });
  });

  it("maps rate limits to 429 with Retry-After", async () => {
    const { handle } = setup({
      begin_claim_verification: {
        data: null,
        error: {
          code: "23514",
          message: "Too many verification attempts today. Try again later",
          hint: "rate_limited",
          details: "3600",
        },
      },
    });
    const response = await handle(post("start", start));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(await response.json()).toMatchObject({
      code: "rate_limited",
      retry_after: 3600,
    });
  });

  it("maps permission and input errors", async () => {
    for (const [code, status] of [
      ["42501", 403],
      ["22023", 400],
      ["P0002", 404],
      ["XX000", 500],
    ] as const) {
      const { handle } = setup({
        begin_claim_verification: {
          data: null,
          error: { code, message: "nope", hint: null },
        },
      });
      expect((await handle(post("start", start))).status).toBe(status);
    }
  });

  it("requires a signed-in caller and a POST", async () => {
    const { handle } = setup();
    expect((await handle(post("start", start, null))).status).toBe(401);
    expect(
      (
        await handle(
          new Request("http://localhost/claim-verification/start", {
            method: "GET",
          }),
        )
      ).status,
    ).toBe(405);
  });

  it("refuses the fake provider outside a local stack", async () => {
    const deps: ClaimVerificationDeps = {
      userRpc: vi.fn(),
      serviceRpc: vi.fn(),
      selectProvider: (channel) =>
        selectClaimPinProvider(
          channel,
          (n) =>
            ({
              CLAIM_PIN_EMAIL_PROVIDER: "fake",
              SUPABASE_URL: "https://abc.supabase.co",
            })[n],
          vi.fn(),
        ),
    };
    const response = await createClaimVerificationHandler(deps)(
      post("start", start),
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: "misconfigured" });
    expect(deps.userRpc).not.toHaveBeenCalled();
  });
});

describe("claim-verification /resend and /confirm", () => {
  it("resends through the same send path", async () => {
    const { handle, calls } = setup();
    const body = await (
      await handle(post("resend", { verification_id: VID }))
    ).json();
    expect(calls.map((c) => `${c.as}:${c.fn}`)).toEqual([
      "user-jwt:request_claim_pin_resend",
      "service:issue_claim_pin",
      "service:record_claim_pin_delivery",
    ]);
    expect(body).toMatchObject({ outcome: "sent", state: "awaiting_pin" });
  });

  it("does not send when the attempt is no longer open", async () => {
    const { handle, calls } = setup({
      request_claim_pin_resend: {
        data: [
          {
            verification_id: VID,
            state: "expired",
            sends_left: 0,
            resend_after: null,
          },
        ],
        error: null,
      },
    });
    expect(
      await (await handle(post("resend", { verification_id: VID }))).json(),
    ).toMatchObject({ state: "expired" });
    expect(calls).toHaveLength(1);
  });

  it("forwards the code to confirm_claim_pin with the caller's JWT", async () => {
    const { handle, calls } = setup();
    const body = await (
      await handle(post("confirm", { verification_id: VID, pin: "123456" }))
    ).json();
    expect(calls).toEqual([
      {
        as: "user-jwt",
        fn: "confirm_claim_pin",
        args: { p_verification_id: VID, p_pin: "123456" },
      },
    ]);
    expect(body).toEqual({
      state: "verified",
      attempts_left: 5,
      request_status: "approved",
      organization_id: "org-1",
    });
  });
});

describe("claim PIN providers", () => {
  it("selects nothing without configuration", () => {
    expect(
      selectClaimPinProvider("email", () => undefined, vi.fn()),
    ).toBeNull();
    expect(
      selectClaimPinProvider(
        "email",
        (n) => ({ CLAIM_PIN_EMAIL_PROVIDER: "resend" })[n],
        vi.fn(),
      ),
    ).toBeNull();
    expect(
      selectClaimPinProvider(
        "sms",
        (n) => ({ CLAIM_PIN_EMAIL_PROVIDER: "resend" })[n],
        vi.fn(),
      ),
    ).toBeNull();
  });

  it("guards the fake to loopback and kong hosts", () => {
    expect(isLocalSupabaseUrl("http://127.0.0.1:54321")).toBe(true);
    expect(isLocalSupabaseUrl("http://kong:8000")).toBe(true);
    expect(isLocalSupabaseUrl("http://localhost:54321")).toBe(true);
    expect(isLocalSupabaseUrl("https://abc.supabase.co")).toBe(false);
    expect(isLocalSupabaseUrl("http://127.0.0.1.evil.test")).toBe(false);
    expect(isLocalSupabaseUrl(undefined)).toBe(false);
    expect(() =>
      selectClaimPinProvider(
        "email",
        (n) =>
          ({
            CLAIM_PIN_EMAIL_PROVIDER: "fake",
            SUPABASE_URL: "https://abc.supabase.co",
          })[n],
        vi.fn(),
      ),
    ).toThrow(ClaimPinConfigError);
    expect(
      selectClaimPinProvider(
        "email",
        (n) =>
          ({
            CLAIM_PIN_EMAIL_PROVIDER: "fake",
            SUPABASE_URL: "http://kong:8000",
          })[n],
        vi.fn(),
      ),
    ).toBeInstanceOf(FakeClaimPinProvider);
  });

  it("sends plain-text email through Resend with an idempotency key", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200 }),
    );
    const provider = selectClaimPinProvider(
      "email",
      (n) =>
        ({
          CLAIM_PIN_EMAIL_PROVIDER: "resend",
          RESEND_API_KEY: "test-key",
          CLAIM_PIN_EMAIL_FROM: "ShelterPawtners <verify@auth.example.test>",
        })[n],
      fetchMock,
    );
    expect(provider).toBeInstanceOf(ResendClaimPinProvider);
    const result = await provider!.send({
      destination: "hello@fern.test",
      channel: "email",
      pin: "042517",
      businessName: "Fern's Grooming",
      verificationId: VID,
      expiresAt: "2026-12-09T15:30:00Z",
    });
    expect(result).toEqual({ accepted: true, providerRef: "re_1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      `claim-pin-${VID}-2026-12-09T15:30:00Z`,
    );
    const payload = JSON.parse(String(init.body));
    expect(payload).toMatchObject({
      to: ["hello@fern.test"],
      subject: "Your ShelterPawtners listing code",
    });
    expect(payload.text).toContain("042517");
    expect(payload.text).not.toMatch(/https?:\/\//);
    expect(payload).not.toHaveProperty("html");
  });

  it("reports provider and transport failures without throwing", async () => {
    const rejected = new ResendClaimPinProvider({
      apiKey: "k",
      from: "f",
      fetch: vi.fn(async () => new Response("{}", { status: 422 })),
    });
    const offline = new ResendClaimPinProvider({
      apiKey: "k",
      from: "f",
      fetch: vi.fn(async () => {
        throw new Error("down");
      }),
    });
    const input = {
      destination: "a@b.test",
      channel: "email" as const,
      pin: "000001",
      businessName: "B",
      verificationId: VID,
      expiresAt: "x",
    };
    expect(await rejected.send(input)).toEqual({
      accepted: false,
      providerRef: null,
      errorCode: "resend_422",
    });
    expect(await offline.send(input)).toEqual({
      accepted: false,
      providerRef: null,
      errorCode: "transport_unavailable",
    });
  });

  it("writes the contract email text", () => {
    const email = claimPinEmail("Fern's Grooming", "123456");
    expect(email.text).toContain(
      "Someone asked to manage Fern's Grooming's free listing on ShelterPawtners.",
    );
    expect(email.text).toContain(
      "ShelterPawtners will never ask you to send this code back.",
    );
  });
});
