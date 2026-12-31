import { describe, expect, it, vi } from "vitest";
import { changePassword, mayHaveNoPassword } from "./change-password";

function setup({
  check = null,
  update = null,
  others = null,
}: { check?: unknown; update?: unknown; others?: unknown } = {}) {
  const signIn = vi.fn().mockResolvedValue({ error: check });
  const checkerSignOut = vi.fn().mockResolvedValue({ error: null });
  const updateUser = vi.fn().mockResolvedValue({ error: update });
  const signOut = vi.fn().mockResolvedValue({ error: others });
  const run = (current = "old-password", next = "new-password") =>
    changePassword({
      client: { auth: { updateUser, signOut } } as never,
      checker: {
        auth: { signInWithPassword: signIn, signOut: checkerSignOut },
      } as never,
      email: "person@example.test",
      current,
      next,
    });
  return { run, signIn, checkerSignOut, updateUser, signOut };
}

describe("changePassword", () => {
  it("saves the new password and ends only the other sessions", async () => {
    const t = setup();
    expect((await t.run()).ok).toBe(true);
    expect(t.signIn).toHaveBeenCalledWith({
      email: "person@example.test",
      password: "old-password",
    });
    expect(t.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("sends the bot check token and explains a refused check", async () => {
    const signIn = vi
      .fn()
      .mockResolvedValue({ error: { code: "captcha_failed", status: 400 } });
    const result = await changePassword({
      client: { auth: {} } as never,
      checker: { auth: { signInWithPassword: signIn } } as never,
      email: "person@example.test",
      current: "old-password",
      next: "new-password",
      captchaToken: "token-1",
    });
    expect(signIn.mock.calls[0][0].options).toEqual({
      captchaToken: "token-1",
    });
    expect(result.message).toContain("a person");
  });

  it("never saves when the current password is wrong", async () => {
    const t = setup({ check: { code: "invalid_credentials", status: 400 } });
    const result = await t.run();
    expect(result.ok).toBe(false);
    expect(result.message).toContain("current password isn't right");
    expect(t.updateUser).not.toHaveBeenCalled();
    expect(t.signOut).not.toHaveBeenCalled();
  });

  it("does not blame the password when the check itself fails", async () => {
    const result = await setup({ check: { status: 500 } }).run();
    expect(result.message).not.toContain("isn't right");
  });

  it("rejects a short or unchanged password before any request", async () => {
    const t = setup();
    expect((await t.run("old-password", "short")).ok).toBe(false);
    expect((await t.run("old-password", "old-password")).ok).toBe(false);
    expect(t.signIn).not.toHaveBeenCalled();
  });

  it("closes the checking session when the save fails", async () => {
    const t = setup({ update: { code: "weak_password" } });
    expect((await t.run()).message).toContain("too easy to guess");
    expect(t.checkerSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(t.signOut).not.toHaveBeenCalled();
  });

  it("says so when other devices stay signed in", async () => {
    const result = await setup({ others: { status: 500 } }).run();
    expect(result.ok).toBe(true);
    expect(result.message).toContain("couldn't sign out your other devices");
  });
});

describe("mayHaveNoPassword", () => {
  it("is true only for accounts without an email sign-in", () => {
    const user = (providers?: string[]) => ({ app_metadata: { providers } });
    expect(mayHaveNoPassword(user(["google"]))).toBe(true);
    expect(mayHaveNoPassword(user(["email", "google"]))).toBe(false);
    expect(mayHaveNoPassword(user())).toBe(false);
  });
});
