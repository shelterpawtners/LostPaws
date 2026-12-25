import { describe, expect, it } from "vitest";
import { formatMoneyMinor, parseMoneyMinor } from "./currency";

describe("formatMoneyMinor", () => {
  it("uses US currency formatting from integer minor units", () => {
    expect(formatMoneyMinor(1642)).toBe("$16.42");
    expect(formatMoneyMinor(124600)).toBe("$1,246.00");
    expect(formatMoneyMinor(-2450)).toBe("($24.50)");
  });

  it("rejects fractional minor units", () => {
    expect(() => formatMoneyMinor(16.42)).toThrow(/integer minor units/);
  });
});

describe("parseMoneyMinor", () => {
  it.each([
    ["25", 2500],
    ["$1,250.5", 125050],
    ["18.00", 1800],
    ["0.07", 7],
    [" ", null],
    ["1.234", undefined],
    ["1,2", undefined],
    ["-5", undefined],
    ["abc", undefined],
  ])("reads %s", (text, minor) => {
    expect(parseMoneyMinor(text)).toBe(minor);
  });

  it("follows the currency", () => {
    expect(parseMoneyMinor("500", "jpy")).toBe(500);
    expect(parseMoneyMinor("5.00", "JPY")).toBeUndefined();
    expect(parseMoneyMinor("5", "US")).toBeUndefined();
  });
});
