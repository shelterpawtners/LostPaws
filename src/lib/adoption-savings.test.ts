import { describe, expect, it } from "vitest";
import { adoptionSavings } from "./adoption-savings";

const data = {
  monthlyEligibleCents: [6000, 4000],
  utilizationPercent: 50,
  standardPercent: 10,
  certifiedPercent: 20,
  monthlyGivingCents: 200,
} as const;

describe("illustrative adoption savings", () => {
  it("applies scenario utilization and keeps giving separate from savings", () => {
    const [low, base, high] = adoptionSavings({ ...data, months: 1 });
    expect([low.standardCents, base.standardCents, high.standardCents]).toEqual(
      [250, 500, 750],
    );
    expect(base).toMatchObject({
      certifiedCents: 1000,
      differenceCents: 500,
      givingCents: 200,
      standardOutlayCents: 9700,
      certifiedOutlayCents: 9200,
    });
  });

  it("scales the selected horizon and caps high offer use at the full spend", () => {
    const results = adoptionSavings({
      ...data,
      utilizationPercent: 90,
      months: 180,
    });
    expect(results[2]).toMatchObject({
      certifiedCents: 360000,
      givingCents: 36000,
    });
  });
});
