import { describe, expect, it, vi } from "vitest";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { passedTwoStep } from "../../supabase/functions/_shared/two-step";
import { cleanCode, needsCode, passCode } from "./two-step";

const token = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;
const session = (claims: object, status?: string) =>
  ({
    access_token: token(claims),
    user: {
      factors: status ? [{ id: "f1", factor_type: "totp", status }] : undefined,
    },
  }) as unknown as Session;

describe("needsCode", () => {
  it("asks only when a finished app has not been used in this session", () => {
    expect(needsCode(null)).toBe(false);
    expect(needsCode(session({ aal: "aal1" }))).toBe(false);
    expect(needsCode(session({ aal: "aal1" }, "unverified"))).toBe(false);
    expect(needsCode(session({ aal: "aal1" }, "verified"))).toBe(true);
    expect(needsCode(session({ aal: "aal2" }, "verified"))).toBe(false);
  });
  it("asks when the token cannot be read", () => {
    const odd = { ...session({}, "verified"), access_token: "odd" };
    expect(needsCode(odd)).toBe(true);
  });
});

describe("passCode", () => {
  const client = (answers: ({ code: string } | null)[]) => {
    const challengeAndVerify = vi.fn(async () => ({ error: answers.shift() }));
    return {
      auth: { mfa: { challengeAndVerify } },
      challengeAndVerify,
    } as unknown as SupabaseClient & { challengeAndVerify: typeof vi.fn };
  };
  const wrong = { code: "mfa_verification_failed" };

  it("accepts a code typed with a space", () =>
    expect(cleanCode(" 123 456")).toBe("123456"));
  it("asks for all 6 digits before calling the server", async () => {
    const c = client([]);
    expect(await passCode(c, ["a"], "123")).toMatch(/6 digits/);
    expect(c.challengeAndVerify).not.toHaveBeenCalled();
  });
  it("tries the second phone when the first does not match", async () =>
    expect(await passCode(client([wrong, null]), ["a", "b"], "123456")).toBe(
      null,
    ));
  it("says so when no phone matches", async () =>
    expect(await passCode(client([wrong]), ["a"], "123456")).toMatch(
      /isn't right/,
    ));
  it("stops after a refusal that is not about the code", async () => {
    const c = client([{ code: "over_request_rate_limit" }, null]);
    expect(await passCode(c, ["a", "b"], "123456")).toMatch(/Too many tries/);
    expect(c.challengeAndVerify).toHaveBeenCalledTimes(1);
  });
});

describe("passedTwoStep (edge functions)", () => {
  const actor = (status?: string) => ({ factors: status ? [{ status }] : [] });
  it("follows the same rule as the page", () => {
    expect(passedTwoStep(actor(), token({ aal: "aal1" }))).toBe(true);
    expect(passedTwoStep(actor("unverified"), token({}))).toBe(true);
    expect(passedTwoStep(actor("verified"), token({ aal: "aal1" }))).toBe(
      false,
    );
    expect(passedTwoStep(actor("verified"), token({ aal: "aal2" }))).toBe(true);
    expect(passedTwoStep(actor("verified"), "odd")).toBe(false);
  });
});
