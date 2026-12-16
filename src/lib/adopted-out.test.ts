import { describe, expect, it } from "vitest";
import {
  adoptionClaimUrl,
  cleanReportCard,
  codeFromHash,
  formatSignupCode,
  normalizeSignupCode,
  pendingSignupCodeCount,
  pendingSignupCodeLabel,
  reportCardRows,
} from "./adopted-out";

describe("sign-up codes", () => {
  it("normalizes what people type", () => {
    expect(normalizeSignupCode(" abcde-fgho1 ")).toBe("ABCDEFGH01");
    expect(normalizeSignupCode("abcde fghil")).toBe("ABCDEFGH11");
    expect(normalizeSignupCode("short")).toBeNull();
    expect(normalizeSignupCode("ABCDEFGHUU")).toBeNull();
  });
  it("formats and links through the hash", () => {
    expect(formatSignupCode("ABCDE12345")).toBe("ABCDE-12345");
    const url = adoptionClaimUrl("https://example.test", "ABCDE12345");
    expect(url).toBe("https://example.test/adopted#code=ABCDE-12345");
    expect(codeFromHash(new URL(url).hash)).toBe("ABCDE-12345");
    expect(codeFromHash("#code=<script>")).toBe("");
  });
});

describe("report card", () => {
  it("drops empty fields and a unit without a weight", () => {
    expect(
      cleanReportCard({
        weight: " ",
        weight_unit: "lb",
        personality: " Sweet ",
      }),
    ).toEqual({ personality: "Sweet" });
  });
  it("lists filled fields in order with plain labels", () => {
    expect(
      reportCardRows({
        energy_level: "high",
        weight: "42.5",
        weight_unit: "lb",
        good_with_cats: "not_tested",
      }),
    ).toEqual([
      ["Weight", "42.5 lb"],
      ["Good with cats", "Not tested"],
      ["Energy", "High"],
    ]);
  });
});

describe("pending sign-up codes", () => {
  it("counts only issued codes that can still be used", () => {
    expect(
      pendingSignupCodeCount([
        { status: "invited", signup_code: "ABCDE23456" },
        { status: "invited", signup_code: null },
        { status: "expired", signup_code: null },
        { status: "accepted", signup_code: null },
        { status: "staged", signup_code: null },
        { status: "invited", signup_code: "FGHJK23456" },
      ]),
    ).toBe(2);
  });
  it("labels the count", () => {
    expect(pendingSignupCodeLabel(0)).toBe(
      "No sign-up codes waiting to be used",
    );
    expect(pendingSignupCodeLabel(1)).toBe("1 sign-up code not used yet");
    expect(pendingSignupCodeLabel(4)).toBe("4 sign-up codes not used yet");
  });
});
