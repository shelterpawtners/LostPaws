import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  inviteTokenFromLink,
  keepInviteToken,
  keepSignupCode,
  keptInviteToken,
  keptSignupCode,
} from "./adoption-invite";

const token = "a".repeat(64);

beforeEach(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("adoption invite link", () => {
  it("reads the token from the fragment", () => {
    expect(inviteTokenFromLink(`#token=${token}`)).toBe(token);
  });

  it.each(["", "#token=short", "#token=<script>", "#access_token=x"])(
    "ignores %s",
    (hash) => expect(inviteTokenFromLink(hash)).toBeNull(),
  );

  it("forgets a kept invitation and code after a day", () => {
    vi.useFakeTimers();
    keepInviteToken(token);
    keepSignupCode("#code=ABCDE-12345");
    expect(keptInviteToken()).toBe(token);
    expect(keptSignupCode()).toBe("ABCDE-12345");
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);
    expect(keptInviteToken()).toBeNull();
    expect(keptSignupCode()).toBe("");
  });

  it("does not keep a malformed code", () => {
    keepSignupCode("#code=nope");
    expect(keptSignupCode()).toBe("");
  });
});
