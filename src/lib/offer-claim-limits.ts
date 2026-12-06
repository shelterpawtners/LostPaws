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
