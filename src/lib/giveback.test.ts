import { describe, expect, it } from "vitest";
import {
  formatUsdMinor,
  giveBackCopyProblems,
  giveBackCostLine,
  giveBackDateRange,
  giveBackDisclosure,
  givingCommitmentsEnabled,
  parseGiveBack,
} from "./giveback";

const facts = {
  partnerName: "Main Street Pet Supply",
  amountMinor: 100,
  monthlyCapMinor: 10_000,
  startsOn: "2026-12-01",
  endsOn: "2026-12-31",
  recipientName: "Royal Oak Civic Foundation",
  recipientDesignation: "for the Royal Oak Animal Shelter",
  givingPartnerName: "Every.org",
};

describe("give-back flag", () => {
  it("is off unless explicitly enabled", () => {
    expect(givingCommitmentsEnabled).toBe(false);
  });
});

describe("give-back money formatting", () => {
  it("formats integer cents without floating point", () => {
    expect(formatUsdMinor(100)).toBe("$1");
    expect(formatUsdMinor(150)).toBe("$1.50");
    expect(formatUsdMinor(5)).toBe("$0.05");
    expect(formatUsdMinor(123_456)).toBe("$1,234.56");
    expect(() => formatUsdMinor(1.5)).toThrow();
  });
  it("states the Pawtner's worst case", () => {
    expect(giveBackCostLine(10_000)).toBe("At most $100 this month.");
  });
});

describe("5A disclosure", () => {
  it("reproduces the approved text exactly", () => {
    expect(giveBackDisclosure(facts).text).toBe(
      "Main Street Pet Supply gives $1 for each ShelterCARD reward used, up to $100 a month, from Dec 1 to Dec 31, 2026. " +
        "The gift is paid monthly to Every.org, recommended for the shelter on the pet’s ShelterCARD, or for the Royal Oak Civic Foundation for the Royal Oak Animal Shelter, which has agreed to take part, when the card has none. " +
        "If a shelter receives donations through another organization, such as a foundation, the pledge is paid to that organization for the shelter. " +
        "Your purchase and your discount are not donations. ShelterPawtners does not handle or keep any of this money. " +
        "Status: Pledged · Paid to Every.org · Granted · Confirmed by the recipient.",
    );
  });
  it("names no shelter when the Guardian picks", () => {
    const text = giveBackDisclosure({
      ...facts,
      recipientName: null,
      recipientDesignation: null,
    }).text;
    expect(text).toContain(
      "recommended for the shelter on the pet’s ShelterCARD, or for the shelter the Guardian picks from our list when the card has none.",
    );
    expect(text).not.toContain("null");
  });
  it("puts the business, amount, cap and dates in the bold lead", () => {
    expect(giveBackDisclosure(facts).lead).toBe(
      "Main Street Pet Supply gives $1 for each ShelterCARD reward used, up to $100 a month, from Dec 1 to Dec 31, 2026.",
    );
  });
  it("names both years across a year end", () => {
    expect(giveBackDateRange("2026-12-01", "2027-01-31")).toBe(
      "Dec 1, 2026 to Jan 31, 2027",
    );
  });
  it("never overstates", () => {
    expect(giveBackCopyProblems(giveBackDisclosure(facts).text)).toEqual([]);
    expect(giveBackCopyProblems("100% goes to the shelter")).toHaveLength(2);
    expect(giveBackCopyProblems("Your gift is tax-deductible")).toHaveLength(1);
  });
});

describe("builder step parsing", () => {
  const base = {
    amount: "1",
    cap: "100",
    recipientId: "r1",
    startsOn: "2026-12-01",
    endsOn: "2026-12-31",
  };
  it("refuses an empty step: every offer needs a pledge", () => {
    expect(
      parseGiveBack({
        amount: "",
        cap: "",
        recipientId: "",
        startsOn: "",
        endsOn: "",
      }).ok,
    ).toBe(false);
  });
  it("returns whole cents", () => {
    expect(parseGiveBack({ ...base, amount: "$1.25", cap: "25" })).toEqual({
      ok: true,
      terms: {
        donation_recipient_id: "r1",
        amount_minor: 125,
        monthly_cap_minor: 2500,
        starts_on: "2026-12-01",
        ends_on: "2026-12-31",
      },
    });
  });
  it("refuses less than $1 for each reward", () => {
    expect(parseGiveBack({ ...base, amount: "0.99" })).toEqual({
      ok: false,
      problem: "The smallest pledge is $1 for each reward. Enter $1 or more.",
    });
  });
  it("rejects fractions of a cent, and a cap below the amount", () => {
    expect(parseGiveBack({ ...base, amount: "1.005" }).ok).toBe(false);
    expect(parseGiveBack({ ...base, amount: "5", cap: "4" }).ok).toBe(false);
  });
  it("rejects reversed dates and runs longer than a year", () => {
    expect(parseGiveBack({ ...base, endsOn: "2026-11-30" }).ok).toBe(false);
    expect(parseGiveBack({ ...base, endsOn: "2028-01-01" }).ok).toBe(false);
    expect(
      parseGiveBack({ ...base, startsOn: "2026-01-01", endsOn: "2027-01-02" })
        .ok,
    ).toBe(true);
  });
});
