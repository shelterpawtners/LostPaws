import type { Session } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { sessionCookie } from "./support-desk";

const session = { access_token: "tok", expires_at: 2000 } as Session;

describe("support desk session cookie", () => {
  it("goes only to the desk and lasts as long as the session", () => {
    expect(sessionCookie(session, 1_000_000, true)).toBe(
      "sp_support_session=tok; Path=/api/helpdesk; Max-Age=1000; SameSite=Strict; Secure",
    );
  });

  it("is removed on sign-out", () => {
    expect(sessionCookie(null, 0, false)).toBe(
      "sp_support_session=; Path=/api/helpdesk; Max-Age=0; SameSite=Strict",
    );
  });
});
