import { describe, expect, it } from "vitest";
import type { PublicStructuredOffer } from "./marketplace-offers";
import { matchesOfferFilters, sortClaims, sortOffers } from "./offer-sort";
import type { SaverClaim } from "./saver-home";

const offer = (
  title: string,
  standard: unknown,
  extra: Partial<PublicStructuredOffer> = {},
) =>
  ({
    title,
    business_name: title,
    standard_benefit: standard,
    certified_benefit: null,
    applicability: ["in_store"],
    ends_at: null,
    published_at: null,
    ...extra,
  }) as PublicStructuredOffer;

const percent = (percent_bps: number) => ({ kind: "percent_off", percent_bps });
const money = (amount_minor: number) => ({
  kind: "amount_off",
  amount_minor,
  currency_code: "USD",
});
const titles = (offers: { title: string }[]) => offers.map((o) => o.title);

describe("offer sort and filters", () => {
  const offers = [
    offer("B", money(5000)),
    offer("C", percent(1000)),
    offer("A", percent(2000)),
    offer("D", null),
  ];

  it("ranks stated rewards by kind, then size, never across kinds", () => {
    expect(titles(sortOffers(offers, "value"))).toEqual(["A", "C", "B", "D"]);
  });

  it("sorts names both ways", () => {
    expect(titles(sortOffers(offers, "title"))).toEqual(["A", "B", "C", "D"]);
    expect(titles(sortOffers(offers, "providerDesc"))).toEqual([
      "D",
      "C",
      "B",
      "A",
    ]);
  });

  it("filters by reward type and place", () => {
    const online = offer("O", percent(500), { applicability: ["online"] });
    expect(matchesOfferFilters(online, "percent_off", "online")).toBe(true);
    expect(matchesOfferFilters(online, "any", "in_store")).toBe(false);
    expect(matchesOfferFilters(online, "amount_off", "any")).toBe(false);
  });

  it("keeps the suggested order for claims until a name sort is chosen", () => {
    const claims = [
      { offer_title: "B", business_name: "X" },
      { offer_title: "A", business_name: "Y" },
    ] as SaverClaim[];
    expect(sortClaims(claims, "default")).toBe(claims);
    expect(sortClaims(claims, "title")[0].offer_title).toBe("A");
    expect(sortClaims(claims, "businessDesc")[0].business_name).toBe("Y");
  });
});
