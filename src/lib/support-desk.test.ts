import site from "../../vercel.json";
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

describe("the site's forwarding rule for the help desk", () => {
  // The desk's screens ask for paths ending in a slash. ":path*" does not match
  // those, and they fell through to the site's own page with a 200.
  it("covers paths with and without a trailing slash", () => {
    const rule = site.rewrites.find((r) =>
      r.source.startsWith("/api/helpdesk"),
    )!;
    const matches = new RegExp(`^${rule.source}$`);
    for (const path of ["health", "widget/session/", "agent/conversations/"])
      expect(matches.test(`/api/helpdesk/${path}`)).toBe(true);
    expect(rule.destination).toMatch(/\/functions\/v1\/helpdesk\/\$1$/);
  });
});
