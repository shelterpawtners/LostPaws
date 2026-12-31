import { describe, expect, it } from "vitest";
import {
  passwordRule,
  secondsUntilNextEmail,
  signupProblem,
} from "./signup-messages";

const wait = {
  code: "over_email_send_rate_limit",
  status: 429,
  message: "For security purposes, you can only request this after 22 seconds.",
};

describe("sign-up messages", () => {
  it("reads the wait, and only from the one-address limit", () => {
    expect(secondsUntilNextEmail(wait)).toBe(22);
    expect(
      secondsUntilNextEmail({ ...wait, message: "email rate limit exceeded" }),
    ).toBeUndefined();
    expect(secondsUntilNextEmail(null)).toBeUndefined();
  });

  it("explains the password rule instead of listing the alphabet", () => {
    expect(
      signupProblem({
        code: "weak_password",
        message:
          "Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz",
      }),
    ).toBe(passwordRule);
    expect(
      signupProblem({
        code: "weak_password",
        message: "Password is known to be weak and easy to guess",
      }),
    ).toMatch(/too easy to guess/);
  });

  it("never shows the raw server text", () => {
    for (const error of [
      { ...wait, message: "email rate limit exceeded" },
      { code: "captcha_failed", message: "raw text" },
      { code: "unexpected_failure", status: 500, message: "raw text" },
    ])
      expect(signupProblem(error)).not.toContain(error.message);
  });
});
