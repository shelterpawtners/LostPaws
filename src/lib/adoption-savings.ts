import { projectSavingsBand } from "./passport-savings-projection";

export const horizons = [1, 12, 180] as const;
export type Horizon = (typeof horizons)[number];

type Assumptions = {
  monthlyEligibleCents: readonly number[];
  utilizationPercent: number;
  standardPercent: number;
  certifiedPercent: number;
  monthlyGivingCents: number;
  months: Horizon;
};

export function adoptionSavings({
  monthlyEligibleCents,
  utilizationPercent,
  standardPercent,
  certifiedPercent,
  monthlyGivingCents,
  months,
}: Assumptions) {
  const monthlySpend = monthlyEligibleCents.reduce(
    (total, cents) => total + cents,
    0,
  );
  const project = (percent: number) =>
    projectSavingsBand({
      monthlySpend,
      discountRate: percent / 100,
      utilization: utilizationPercent / 100,
      years: 15,
    });
  const standard = project(standardPercent);
  const certified = project(certifiedPercent);
  const giving = monthlyGivingCents * months;
  const spending = monthlySpend * months;

  return (["low", "base", "high"] as const).map((scenario) => {
    const standardCents = Math.round(standard[scenario].perMonth * months);
    const certifiedCents = Math.round(certified[scenario].perMonth * months);
    return {
      scenario,
      standardCents,
      certifiedCents,
      differenceCents: certifiedCents - standardCents,
      givingCents: giving,
      standardOutlayCents: spending - standardCents + giving,
      certifiedOutlayCents: spending - certifiedCents + giving,
    };
  });
}
