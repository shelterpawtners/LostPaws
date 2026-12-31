import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRecordOfferOpen } from "../../../lib/offer-opened";
import {
  ARRIVED_LABEL,
  MEASURE_LABEL,
  MEASURES,
  measureTotal,
  reasonsText,
  type Signup,
} from "./signups";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/supabase", () => ({ supabase: { rpc } }));
// Run the hook's effect straight away; there is no DOM here.
vi.mock("react", () => ({ useEffect: (effect: () => void) => effect() }));

describe("sign-up helpers", () => {
  it("has a total and a label for each step asked for", () => {
    expect(MEASURES).toEqual([
      "signups",
      "email_confirmed",
      "profile_completed",
      "added_pet",
      "opened_offer",
      "claimed_offer",
      "needs_look",
    ]);
    for (const measure of MEASURES) expect(MEASURE_LABEL[measure]).toBeTruthy();
  });

  it("reads the total for one period and step", () => {
    const totals = [
      { window_days: 1, measure: "signups", total: 2 },
      { window_days: 7, measure: "signups", total: 5 },
    ];
    expect(measureTotal(totals, 7, "signups")).toBe(5);
    expect(measureTotal(totals, 30, "signups")).toBe(0);
  });

  it("shows the reasons for a look in words, not codes", () => {
    const text = reasonsText({
      review_reasons: ["email_unconfirmed", "signup_burst", "no_activity"],
    } as Signup);
    expect(text).not.toContain("_");
    expect(text.split("; ")).toHaveLength(3);
    expect(reasonsText({ review_reasons: [] } as unknown as Signup)).toBe("");
  });

  it("names every way of arriving", () => {
    for (const code of [
      "adoption_invitation",
      "guardian_invitation",
      "guardian",
      "shelter",
      "petbiz",
      "rave_vendor",
    ])
      expect(ARRIVED_LABEL[code]).toBeTruthy();
  });
});

describe("useRecordOfferOpen", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ error: null });
  });

  it("sends the offer and nothing else", () => {
    useRecordOfferOpen("offer-1", "member-1");
    expect(rpc.mock.calls).toEqual([
      ["record_offer_open", { p_offer_id: "offer-1" }],
    ]);
  });

  it("records nothing for a visitor or before the offer is known", () => {
    useRecordOfferOpen("offer-1", undefined);
    useRecordOfferOpen(undefined, "member-1");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never breaks the page when the record fails", async () => {
    rpc.mockRejectedValue(new Error("offline"));
    expect(() => useRecordOfferOpen("offer-1", "member-1")).not.toThrow();
    await Promise.resolve();
  });
});
