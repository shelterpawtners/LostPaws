// Issue 583, Phase 1: Shelter donation tile maths, cap and end-date rules,
// disclosed giving-first placement and the ending-soon reminder window.
import { describe, expect, it } from "vitest";
import {
  addMonths,
  chosenBps,
  formatPercentBps,
  formatUsdCents,
  givingFirst,
  heroChoice,
  latestPledgeEnd,
  parsePercentBps,
  parseShelterDonation,
  pledgeAmountMinor,
  pledgeImpactLine,
  pledgeProblem,
  pledgesEndingSoon,
  pledgeSummary,
  pledgeTiles,
  type PartnerPledge,
  type ShelterDonationInput,
} from "./giveback";

const base: ShelterDonationInput = {
  typicalSale: "60",
  choice: "500",
  customPercent: "",
  cap: "60",
  recipientId: "rocf",
  startsOn: "2026-12-01",
  endsOn: "2027-05-31",
};

describe("tile maths", () => {
  it("shows each tile's dollars for a $60 typical sale", () => {
    expect(
      pledgeTiles.map((bps) => formatUsdCents(pledgeAmountMinor(6000, bps))),
    ).toEqual(["$1.20", "$3.00", "$6.00"]);
  });

  it("rounds half up to the cent with integer maths", () => {
    expect(pledgeAmountMinor(4250, 500)).toBe(213); // $2.125
    expect(pledgeAmountMinor(4249, 500)).toBe(212); // $2.1245
    expect(pledgeAmountMinor(1999, 200)).toBe(40); // $0.3998
    expect(pledgeAmountMinor(1_000_000, 5000)).toBe(500_000);
    expect(() => pledgeAmountMinor(60.5, 500)).toThrow();
  });

  it("reads custom percentages to two decimals", () => {
    expect(parsePercentBps("7.5")).toBe(750);
    expect(parsePercentBps("7.25%")).toBe(725);
    expect(parsePercentBps("7.125")).toBeNull();
    expect(parsePercentBps("abc")).toBeNull();
    expect(chosenBps({ choice: "custom", customPercent: "3" })).toBe(300);
    expect(chosenBps({ choice: "300", customPercent: "" })).toBeNull();
    expect(formatPercentBps(500)).toBe("5%");
    expect(formatPercentBps(750)).toBe("7.5%");
    expect(formatPercentBps(725)).toBe("7.25%");
  });

  it("saves the pledge as whole cents per reward with its basis", () => {
    expect(parseShelterDonation(base)).toEqual({
      ok: true,
      terms: {
        donation_recipient_id: "rocf",
        amount_minor: 300,
        monthly_cap_minor: 6000,
        starts_on: "2026-12-01",
        ends_on: "2027-05-31",
        pledge_percent_bps: 500,
        typical_sale_minor: 6000,
        pledge_level: "standard",
      },
    });
    expect(
      parseShelterDonation({ ...base, typicalSale: "$1,250.50", cap: "200" }),
    ).toMatchObject({ ok: true, terms: { amount_minor: 6253 } });
  });

  it("asks for nothing only when a running pledge covers the offer", () => {
    expect(parseShelterDonation({ ...base, covered: "on" })).toEqual({
      ok: true,
      terms: null,
    });
  });

  it("rejects bad typical sales and percentages", () => {
    expect(parseShelterDonation({ ...base, typicalSale: "" }).ok).toBe(false);
    expect(parseShelterDonation({ ...base, typicalSale: "0.99" }).ok).toBe(
      false,
    );
    expect(parseShelterDonation({ ...base, typicalSale: "10000.01" }).ok).toBe(
      false,
    );
  });

  it("lets the Guardian pick when the business names no shelter", () => {
    const parsed = parseShelterDonation({ ...base, recipientId: "" });
    expect(parsed).toMatchObject({
      ok: true,
      terms: { recipient_by_guardian: true },
    });
    expect(parsed.ok && parsed.terms).not.toHaveProperty(
      "donation_recipient_id",
    );
  });
});

describe("the 2% to 100% range (owner decision 2026-12-16)", () => {
  const custom = (customPercent: string, cap = "60") =>
    parseShelterDonation({ ...base, choice: "custom", customPercent, cap });
  const outOfRange = {
    ok: false,
    problem: "Enter a percentage from 2% to 100% of the typical sale.",
  };

  it("accepts 2% and a 100% full match", () => {
    expect(custom("2")).toMatchObject({
      ok: true,
      terms: { amount_minor: 120, pledge_percent_bps: 200 },
    });
    expect(custom("100")).toMatchObject({
      ok: true,
      terms: { amount_minor: 6000, pledge_percent_bps: 10_000 },
    });
  });

  it("refuses anything outside 2% to 100% with a plain message", () => {
    expect(custom("1.99")).toEqual(outOfRange);
    expect(custom("0.5")).toEqual(outOfRange);
    expect(custom("100.01")).toEqual(outOfRange);
    expect(custom("150")).toEqual(outOfRange);
    expect(custom("")).toEqual(outOfRange);
  });

  it("keeps the $1,000 most per reward", () => {
    expect(
      parseShelterDonation({
        ...base,
        typicalSale: "2000",
        choice: "custom",
        customPercent: "100",
        cap: "5000",
      }),
    ).toEqual({
      ok: false,
      problem:
        "That is more than $1,000 per reward, the most one pledge can be. Choose a smaller percentage.",
    });
  });
});

describe("cap and end-date rules", () => {
  it("requires a cap of at least the per-reward amount, up to $10,000", () => {
    expect(parseShelterDonation({ ...base, cap: "" }).ok).toBe(false);
    expect(parseShelterDonation({ ...base, cap: "2.99" }).ok).toBe(false);
    expect(parseShelterDonation({ ...base, cap: "3" }).ok).toBe(true);
    expect(parseShelterDonation({ ...base, cap: "10000" }).ok).toBe(true);
    expect(parseShelterDonation({ ...base, cap: "10000.01" }).ok).toBe(false);
  });

  it("ends no more than a year out, and not before it starts", () => {
    expect(latestPledgeEnd("2026-12-01")).toBe("2027-11-30");
    expect(latestPledgeEnd("2027-02-28")).toBe("2028-02-27");
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(
      parseShelterDonation({ ...base, endsOn: latestPledgeEnd(base.startsOn) })
        .ok,
    ).toBe(true);
    expect(parseShelterDonation({ ...base, endsOn: "2027-12-03" })).toEqual({
      ok: false,
      problem: "A pledge runs for at most one year.",
    });
    expect(parseShelterDonation({ ...base, endsOn: "2026-11-30" }).ok).toBe(
      false,
    );
    expect(parseShelterDonation({ ...base, endsOn: "" }).ok).toBe(false);
  });
});

describe("impact line", () => {
  it("multiplies the estimate and says pledged", () => {
    expect(
      pledgeImpactLine({
        rewardsPerMonth: 20,
        amountMinor: 300,
        monthlyCapMinor: 6000,
        recipientName: "Royal Oak Animal Shelter",
      }),
    ).toBe(
      "At 20 rewards a month, about $60 a month pledged. It goes to the shelter on each pet’s ShelterCARD, or to Royal Oak Animal Shelter when a card has none.",
    );
  });

  it("stops at the monthly cap and says so", () => {
    expect(
      pledgeImpactLine({
        rewardsPerMonth: 30,
        amountMinor: 300,
        monthlyCapMinor: 5000,
        recipientName: "Royal Oak Animal Shelter",
      }),
    ).toBe(
      "At 30 rewards a month, about $48 a month pledged. It goes to the shelter on each pet’s ShelterCARD, or to Royal Oak Animal Shelter when a card has none. At your monthly cap, the offer pauses.",
    );
  });
});

describe("when the Guardian picks", () => {
  it("says so in the impact line", () => {
    expect(
      pledgeImpactLine({
        rewardsPerMonth: 1,
        amountMinor: 100,
        monthlyCapMinor: null,
        recipientName: null,
      }),
    ).toBe(
      "At 1 reward a month, about $1 a month pledged. It goes to the shelter on each pet’s ShelterCARD, or to the shelter the Guardian picks when a card has none.",
    );
  });
});

describe("giving-first placement", () => {
  const offers = ["a", "b", "c", "d"].map((offer_id) => ({ offer_id }));

  it("puts giving offers first and keeps each group's order", () => {
    expect(
      givingFirst(offers, new Set(["c", "a"])).map((o) => o.offer_id),
    ).toEqual(["a", "c", "b", "d"]);
  });

  it("leaves the order alone when nothing gives back", () => {
    expect(givingFirst(offers, new Set()).map((o) => o.offer_id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });
});

describe("pledges ending soon", () => {
  const pledge = (
    days_left: number,
    id = String(days_left),
  ): PartnerPledge => ({
    commitment_id: id,
    offer_id: "o",
    offer_title: "20% off grooming",
    amount_minor: 300,
    monthly_cap_minor: 6000,
    pledge_percent_bps: 500,
    typical_sale_minor: 6000,
    starts_on: "2026-12-01",
    ends_on: "2027-05-31",
    days_left,
    recipient_name: "Royal Oak Civic Foundation",
    used_minor: 0,
    remaining_minor: 6000,
    budget_state: "open",
  });

  it("lists pledges within 30 days, soonest first", () => {
    expect(
      pledgesEndingSoon([pledge(31), pledge(30), pledge(0), pledge(12)]).map(
        (p) => p.days_left,
      ),
    ).toEqual([0, 12, 30]);
  });

  it("summarises a pledge without given amounts", () => {
    expect(pledgeSummary(pledge(10))).toBe(
      "5% of a $60 sale: $3.00 for each reward used, up to $60 a month, until May 31, 2027.",
    );
  });
});

describe("the $1 smallest pledge and the Hero pledge (D-061, D-062)", () => {
  const terms = (typicalSale: string, choice: string, customPercent = "") => {
    const parsed = parseShelterDonation({
      ...base,
      typicalSale,
      choice,
      customPercent,
      cap: "500",
    });
    return parsed.ok && parsed.terms
      ? [parsed.terms.amount_minor, parsed.terms.pledge_level]
      : parsed;
  };

  it("raises a small percentage to $1", () => {
    expect(terms("15", "500")).toEqual([100, "standard"]);
    expect(terms("40", "200")).toEqual([100, "standard"]);
    expect(terms("60", "200")).toEqual([120, "standard"]);
  });

  it("pledges $5 or 5% as a Hero, whichever is more", () => {
    expect(terms("15", heroChoice)).toEqual([500, "hero"]);
    expect(terms("100", heroChoice)).toEqual([500, "hero"]);
    expect(terms("150", heroChoice)).toEqual([750, "hero"]);
  });

  it("counts any pledge that meets the Hero rule, and no other", () => {
    expect(terms("60", "1000")).toEqual([600, "hero"]);
    expect(terms("150", "500")).toEqual([750, "hero"]);
    expect(terms("60", "500")).toEqual([300, "standard"]);
    expect(terms("1000", "200")).toEqual([2000, "standard"]);
  });
});

describe("a refused pledge", () => {
  it("is explained in plain words", () => {
    expect(pledgeProblem({ code: "23514", hint: "pledge_required" })).toMatch(
      /can’t see the offer without one/,
    );
    expect(
      pledgeProblem({
        code: "23514",
        message: "Shelter pledges are not open yet",
      }),
    ).toBe("Shelter pledges are not open yet.");
    expect(pledgeProblem({ code: "42501", message: "x" })).toMatch(
      /owner or administrator/,
    );
    expect(pledgeProblem({ message: "secret detail" })).not.toContain("secret");
  });
});
