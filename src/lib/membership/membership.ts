/**
 * ShelterCARD benefit rules (D-054; issues 582, 607, 766). Synthetic pure logic:
 * nothing imports it and it authorizes nothing. Every account is free; the only
 * question is whether the account gets shelter-pet benefits or standard ones.
 * Rules: docs/data/MEMBERSHIP-ENTITLEMENT-CONTRACT.md
 */

/** A calendar date, YYYY-MM-DD. */
export type IsoDate = string;

/** One pet's own verification facts. Certification reads nothing else. */
export type PetVerificationFacts = {
  petId: string;
  shelterAdoption: "verified" | "pending" | "revoked" | "expired" | "none";
  recordStatus: "active" | "archived" | "withdrawn";
  lifeStatus: "living" | "deceased";
};

/** Why a verified shelter pet left the account, and on which day it happened. */
export type Departure = { reason: "rehomed" | "died"; on: IsoDate };

export type PetFacts = PetVerificationFacts & {
  linkStatus: "active" | "ended";
  /** Both count while the link is active (D-054). */
  linkKind: "own" | "co_guardian";
  /** The event date, not the day it was recorded. */
  departure?: Departure;
};

export type PetCertification = { petId: string; certified: boolean };

export type MembershipInput = {
  asOf: IsoDate;
  pets: readonly PetFacts[];
};

/** Rules the owner has not decided. The code never guesses them. */
export type OwnerDecisionCode = "verification_ended";

export type MembershipError =
  "invalid_date" | "future_dated" | "departure_mismatch" | "departure_missing";

/** Present on every outcome: no result can take these away. */
type FreeRights = {
  accountFree: true;
  shelterPathFree: true;
  historyRetained: true;
};

export type MembershipOutcome = FreeRights &
  (
    | { status: "shelter"; reason: "verified_shelter_pet"; petIds: string[] }
    | {
        status: "shelter_grace";
        reason: "rehomed" | "died";
        petId: string;
        /** Last day of shelter-pet benefits. */
        graceThrough: IsoDate;
      }
    | { status: "standard" }
    | {
        status: "needs_owner_decision";
        code: OwnerDecisionCode;
        petIds: string[];
      }
    | { status: "invalid_input"; error: MembershipError }
  );

/** The rehoming day is day 1 of 90. */
export const REHOMED_GRACE_DAYS = 90;
/** Benefits run until the day before the first anniversary of the death. */
export const DIED_GRACE_MONTHS = 12;

const DAY_MS = 86_400_000;
const FREE_RIGHTS: FreeRights = {
  accountFree: true,
  shelterPathFree: true,
  historyRetained: true,
};

/** UTC midnight for a real calendar date, otherwise null. */
function toUtc(date: IsoDate): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00Z`);
  // Round-trip rejects dates a parser would roll over, such as 30 February.
  return !Number.isNaN(ms) && toIso(ms) === date ? ms : null;
}

function toIso(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The anniversary `months` later. A day the target month lacks (29 February in
 * a common year) rolls to the first day of the next month.
 */
function anniversary(date: IsoDate, months: number): number {
  const [y, m, d] = date.split("-").map(Number);
  const target = Date.UTC(y, m - 1 + months, 1);
  const days = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return d <= days ? target + (d - 1) * DAY_MS : target + days * DAY_MS;
}

/** Last day of shelter-pet benefits after a departure. */
export function graceThrough(departure: Departure): IsoDate {
  const start = toUtc(departure.on)!;
  return departure.reason === "rehomed"
    ? toIso(start + (REHOMED_GRACE_DAYS - 1) * DAY_MS)
    : toIso(anniversary(departure.on, DIED_GRACE_MONTHS) - DAY_MS);
}

/** ISO dates compare correctly as strings once validated. */
function validate(input: MembershipInput): MembershipError | null {
  const dates = [
    input.asOf,
    ...input.pets.flatMap((p) => (p.departure ? [p.departure.on] : [])),
  ];
  if (dates.some((d) => toUtc(d) === null)) return "invalid_date";
  if (dates.some((d) => d > input.asOf)) return "future_dated";
  // A death is recorded on the pet; a rehoming ends the link.
  const mismatch = input.pets.some(
    (p) =>
      (p.departure?.reason === "died" && p.lifeStatus !== "deceased") ||
      (p.departure?.reason === "rehomed" && p.linkStatus !== "ended"),
  );
  if (mismatch) return "departure_mismatch";
  // Without the date of death the window cannot be counted, so ask for it.
  const missing = input.pets.some(
    (p) =>
      p.lifeStatus === "deceased" &&
      p.shelterAdoption === "verified" &&
      !p.departure,
  );
  return missing ? "departure_missing" : null;
}

/** Current certification of one pet. Payment and links cannot reach this. */
export function certifyPet(facts: PetVerificationFacts): PetCertification {
  return {
    petId: facts.petId,
    certified:
      facts.shelterAdoption === "verified" &&
      facts.recordStatus === "active" &&
      facts.lifeStatus === "living",
  };
}

const qualifies = (pet: PetFacts) =>
  pet.linkStatus === "active" && certifyPet(pet).certified;

export function evaluateMembership(input: MembershipInput): MembershipOutcome {
  const error = validate(input);
  if (error) return { ...FREE_RIGHTS, status: "invalid_input", error };
  const { asOf, pets } = input;

  const petIds = pets.filter(qualifies).map((p) => p.petId);
  if (petIds.length > 0)
    return {
      ...FREE_RIGHTS,
      status: "shelter",
      reason: "verified_shelter_pet",
      petIds,
    };

  // A verified pet that was rehomed or died keeps benefits for its window; the
  // latest-ending window wins.
  const windows = pets
    .filter((p) => p.departure && p.shelterAdoption === "verified")
    .map((p) => ({ pet: p, through: graceThrough(p.departure!) }))
    .filter((w) => asOf <= w.through)
    .sort((a, b) => b.through.localeCompare(a.through));
  if (windows.length > 0) {
    const { pet, through } = windows[0];
    return {
      ...FREE_RIGHTS,
      status: "shelter_grace",
      reason: pet.departure!.reason,
      petId: pet.petId,
      graceThrough: through,
    };
  }

  // Verification revoked or expired on a pet still linked: not decided (issue 766).
  const ended = pets.filter(
    (p) =>
      p.linkStatus === "active" &&
      !p.departure &&
      (p.shelterAdoption === "revoked" || p.shelterAdoption === "expired"),
  );
  if (ended.length > 0)
    return {
      ...FREE_RIGHTS,
      status: "needs_owner_decision",
      code: "verification_ended",
      petIds: ended.map((p) => p.petId),
    };

  return { ...FREE_RIGHTS, status: "standard" };
}
