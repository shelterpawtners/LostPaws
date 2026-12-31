import { describe, expect, it, vi } from "vitest";
import { claimColumns, claimViews, type ClaimedOffer } from "./ClaimedOffers";
import { matchRows } from "./workspace/grid";

vi.mock("../lib/supabase", () => ({ supabase: null }));

const claim: ClaimedOffer = {
  claim_id: "claim-1",
  offer_id: "offer-1",
  offer_title: "Bath and brush",
  guardian_name: "Jamie R.",
  pet_name: "Juniper",
  claimed_at: "2026-12-10T15:00:00Z",
  expires_at: "2027-01-10T15:00:00Z",
  display_state: "claimed",
  redeemed_at: null as unknown as string,
  redeem_code: null as unknown as string,
  certified: true,
  pet_species: "dog",
};
const used: ClaimedOffer = {
  ...claim,
  claim_id: "claim-2",
  guardian_name: "Ana D.",
  pet_name: null as unknown as string,
  display_state: "redeemed",
  redeem_code: "K7QF-9M2X",
  certified: false,
};
const found = (query: string, filters: Record<string, string> = {}) =>
  matchRows([claim, used], claimColumns, query, filters).map(
    (row) => row.claim_id,
  );

describe("claims list", () => {
  it("is searched by customer, pet, offer or used code", () => {
    expect(found("jamie")).toEqual(["claim-1"]);
    expect(found("juniper")).toEqual(["claim-1"]);
    expect(found("bath")).toEqual(["claim-1", "claim-2"]);
    expect(found("k7qf")).toEqual(["claim-2"]);
  });

  it("is filtered by pet type, however it was typed", () => {
    expect(found("", { petType: "Dog" })).toEqual(["claim-1", "claim-2"]);
  });

  it("is filtered by certified", () => {
    expect(found("", { certified: "No" })).toEqual(["claim-2"]);
  });

  it("arrives on the open claims, with used and all a tap away", () => {
    expect(claimViews.map((v) => [claim, used].filter(v.match).length)).toEqual(
      [1, 1, 2],
    );
    expect(claimViews[0].id).toBe("open");
  });

  it("has no column for contact details", () => {
    expect(claimColumns.map((c) => c.label).join()).not.toMatch(
      /email|phone|address/i,
    );
  });
});
