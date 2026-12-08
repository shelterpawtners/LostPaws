import { describe, expect, it } from "vitest";
import { signInReturnPath } from "./sign-in-return";

describe("sign-in return path", () => {
  it("accepts the internal offer detail", () => {
    expect(signInReturnPath("/offers/fixture-123")).toBe("/offers/fixture-123");
    expect(signInReturnPath("/offers/structured/fixture-123")).toBe(
      "/offers/structured/fixture-123",
    );
  });

  it.each([
    null,
    "",
    "https://example.invalid/offer",
    "//example.invalid/offers/a",
    "/\\example.invalid/offers/a",
    "javascript:alert(1)",
    "/%2Fexample.invalid",
    "/offers/../admin",
    "/offers/%2e%2e",
    "/offers/a#b",
    "/offers/a\n",
    "/offers/a?next=//example.invalid",
    "/dashboard",
  ])("falls back for an unsupported or unsafe path %s", (next) => {
    expect(signInReturnPath(next)).toBe("/dashboard");
  });
});
