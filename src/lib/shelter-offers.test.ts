import { describe, expect, it } from "vitest";
import { offerBlocked, shelterClaimError } from "./shelter-offers";

describe("shelter offers", () => {
  it("says why an offer cannot be used, and nothing when it can", () => {
    const offer = { claimable: true, reason: "certified", limit_reached: null };
    expect(offerBlocked(offer)).toBe("");
    expect(
      offerBlocked({ ...offer, claimable: false, limit_reached: "per_pet" }),
    ).toMatch(/as often as it allows/);
    expect(
      offerBlocked({ ...offer, claimable: false, reason: "card_not_active" }),
    ).toMatch(/not active/);
  });

  it("words the database refusals", () => {
    expect(shelterClaimError({ code: "42501" })).toMatch(/active staff/);
    expect(shelterClaimError({ code: "23514", hint: "adopted" })).toMatch(
      /no longer in your shelter’s care/,
    );
    expect(shelterClaimError({ code: "23514" })).toMatch(/may have ended/);
    expect(shelterClaimError(null)).toMatch(/try again/);
  });
});
