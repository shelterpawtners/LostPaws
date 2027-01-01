import { describe, expect, it, vi } from "vitest";
import { nextSteps, parseCents, paymentProblems } from "./pledge-payments";

vi.mock("../../lib/supabase", () => ({ supabase: null }));

describe("pledge payments", () => {
  it.each([
    ["12.50", 1250],
    ["12.5", 1250],
    ["$1,012.05", 101205],
    ["7", 700],
    ["0.29", 29],
    ["", null],
    ["12.505", null],
    ["-5", null],
    ["1,2", null],
    ["five", null],
  ])("reads %j as %j cents", (text, cents) => {
    expect(parseCents(text)).toBe(cents);
  });

  it("refuses zero, more than is owed, a future date and no proof", () => {
    const good = { amount: "12.50", paidOn: "2027-01-05", proof: "T-1" };
    expect(paymentProblems(good, 1250, "2027-01-05")).toEqual({});
    expect(paymentProblems(good, 1249, "2027-01-05").amount).toMatch("more");
    expect(
      paymentProblems({ ...good, amount: "0" }, 1250, "2027-01-05").amount,
    ).toBeTruthy();
    expect(paymentProblems(good, 1250, "2027-01-04").paidOn).toBeTruthy();
    expect(
      paymentProblems({ ...good, proof: " " }, 1250, "2027-01-05").proof,
    ).toBeTruthy();
  });

  it("goes one step at a time, and a confirmed payment is final", () => {
    expect(nextSteps("paid_to_giving_partner")).toEqual(["granted", "voided"]);
    expect(nextSteps("granted")).toEqual(["confirmed_by_recipient", "voided"]);
    expect(nextSteps("confirmed_by_recipient")).toEqual([]);
    expect(nextSteps("voided")).toEqual([]);
  });
});
