import { describe, expect, it } from "vitest";
import {
  guardianJoinPath,
  guardianSignupReturn,
  signInNavigationState,
  signInReturnPath,
} from "./sign-in-return";

describe("sign-in return path", () => {
  it("returns to the adoption code page to enter a printed code", () => {
    expect(signInReturnPath("/adopted")).toBe("/adopted");
  });

  it("preserves valid QR codes and rejects malformed adoption fragments", () => {
    expect(signInReturnPath("/adopted", "#code=ABCDE-12345")).toBe(
      "/adopted#code=ABCDE-12345",
    );
    expect(signInReturnPath("/adopted#code=ABCDE-12345")).toBe(
      "/adopted#code=ABCDE-12345",
    );
    expect(signInReturnPath("/adopted", "#code=nope")).toBe("/dashboard");
  });
  it("returns a Guardian to their pet's ShelterCARD page only", () => {
    const card = "/pets/10000000-0000-4000-8000-000000000610/card";
    expect(signInReturnPath(card)).toBe(card);
    expect(signInReturnPath(`${card}?next=//evil.example`)).toBe("/dashboard");
    expect(signInReturnPath("/pets/../admin/card")).toBe("/dashboard");
  });

  it("accepts the internal offer detail", () => {
    expect(signInReturnPath("/offers/fixture-123")).toBe("/offers/fixture-123");
    expect(signInReturnPath("/offers/structured/fixture-123")).toBe(
      "/offers/structured/fixture-123",
    );
  });

  it("preserves a claim on the same public listing", () => {
    const id = "20000000-0000-4000-8000-000000000010";
    const path = `/directory?browse=listings&listing=${id}&claim=${id}`;
    expect(signInReturnPath(path)).toBe(path);
    expect(signInReturnPath(`${path}&redirect=//example.invalid`)).toBe(path);
    expect(signInReturnPath(path.replace("claim=", "other="))).toBe(
      "/dashboard",
    );
    expect(signInReturnPath(`${path}1`)).toBe("/dashboard");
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

describe("signInNavigationState", () => {
  it("marks a sign-in that lands on the dashboard (W-056)", () => {
    expect(signInNavigationState("/dashboard")).toEqual({ fromSignIn: true });
  });
  it("leaves other destinations alone", () => {
    expect(signInNavigationState("/marketplace")).toBeUndefined();
    expect(signInNavigationState("/dashboard?tab=pets")).toBeUndefined();
  });
});

describe("Guardian sign-up return", () => {
  it("keeps the offer a new Guardian came from", () => {
    const offer = "/offers/structured/fixture-123";
    expect(guardianSignupReturn(offer)).toBe(offer);
    expect(guardianJoinPath(offer)).toBe(
      "/register?type=guardian&next=%2Foffers%2Fstructured%2Ffixture-123",
    );
  });

  it.each([
    null,
    "/dashboard",
    "https://example.invalid/offers/a",
    "//example.invalid/offers/a",
    "/offers/../admin",
    "/offers/a?next=//example.invalid",
    "/offers/a#access_token=x",
    "/administration",
  ])("uses normal onboarding for %s", (next) => {
    expect(guardianSignupReturn(next)).toBeNull();
  });
});

describe("adopter sign-up return", () => {
  it("returns to the invitation or the scanned code", () => {
    expect(guardianSignupReturn("/adopted/invite")).toBe("/adopted/invite");
    const code = "/adopted#code=ABCDE-12345";
    expect(guardianSignupReturn("/adopted", "#code=ABCDE-12345")).toBe(code);
    expect(guardianJoinPath(code)).toBe(
      "/register?type=guardian&next=%2Fadopted#code=ABCDE-12345",
    );
  });

  it("rejects anything added to the invitation path", () => {
    expect(guardianSignupReturn("/adopted/invite?token=x")).toBeNull();
    expect(guardianSignupReturn("/adopted/invite/../admin")).toBeNull();
  });
});

it("returns to setup after sign-in, without treating it as a sign-up return", () => {
  expect(signInReturnPath("/onboarding/guardian")).toBe("/onboarding/guardian");
  expect(signInReturnPath("/onboarding/petbiz?partner=groomer")).toBe(
    "/onboarding/petbiz?partner=groomer",
  );
  expect(signInReturnPath("/onboarding/admin")).toBe("/dashboard");
  expect(guardianSignupReturn("/onboarding/shelter")).toBeNull();
});
