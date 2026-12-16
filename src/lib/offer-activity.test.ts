import { describe, expect, it } from "vitest";
import { summarizeOfferClaims } from "./offer-activity";

describe("summarizeOfferClaims", () => {
  it("counts claims and uses per offer and skips demo or ended claims", () => {
    const result = summarizeOfferClaims([
      { offer_id: "a", status: "claimed", is_demo: false },
      { offer_id: "a", status: "utilized", is_demo: false },
      { offer_id: "a", status: "reserved", is_demo: false },
      { offer_id: "a", status: "cancelled", is_demo: false },
      { offer_id: "a", status: "expired", is_demo: false },
      { offer_id: "a", status: "utilized", is_demo: true },
      { offer_id: "b", status: "utilized", is_demo: false },
    ]);
    expect(result.get("a")).toEqual({ claims: 3, uses: 1 });
    expect(result.get("b")).toEqual({ claims: 1, uses: 1 });
    expect(result.get("c")).toBeUndefined();
  });
});
