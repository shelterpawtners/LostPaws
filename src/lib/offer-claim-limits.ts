export const claimLimitFields = [
  { key: "per_guardian_limit", label: "Claims per Guardian", max: 100_000 },
  { key: "per_pet_limit", label: "Claims per pet", max: 100_000 },
  {
    key: "availability_limit",
    label: "Total claims available",
    max: 1_000_000_000,
  },
] as const;

type ClaimLimitKey = (typeof claimLimitFields)[number]["key"];
export type ClaimLimits = Record<ClaimLimitKey, number | null>;

/**
 * The limits as the server applies them. A Human offer belongs to the Guardian
 * account, so a per-pet limit on one counts per Guardian (RO-09).
 */
export function appliedClaimLimits<
  T extends Partial<Pick<ClaimLimits, "per_guardian_limit" | "per_pet_limit">>,
>(limits: T, side: string | null | undefined): T {
  if (side !== "people" || limits.per_pet_limit == null) return limits;
  return {
    ...limits,
    per_guardian_limit: Math.min(
      limits.per_pet_limit,
      limits.per_guardian_limit ?? limits.per_pet_limit,
    ),
    per_pet_limit: null,
  };
}

/** What is left of a limited offer, or undefined when it has no total limit. */
export function remainingLabel(offer: {
  remaining_quantity?: number | null;
  availability_limit?: number | null;
}) {
  const left = offer.remaining_quantity;
  if (left == null || offer.availability_limit == null) return undefined;
  return left > 0
    ? `${left.toLocaleString("en-US")} of ${offer.availability_limit.toLocaleString("en-US")} left`
    : "All claimed";
}

export function readClaimLimits(form: FormData): ClaimLimits {
  function read({ key, label, max }: (typeof claimLimitFields)[number]) {
    const value = String(form.get(key) ?? "").trim();
    if (!value) return null;
    const amount = Number(value);
    if (
      !/^\d+$/.test(value) ||
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      amount > max
    ) {
      throw new Error(
        `${label} must be a whole number from 1 to ${max.toLocaleString()} or left empty.`,
      );
    }
    return amount;
  }
  const [perGuardian, perPet, availability] = claimLimitFields.map(read);
  return {
    per_guardian_limit: perGuardian,
    per_pet_limit: perPet,
    availability_limit: availability,
  };
}
