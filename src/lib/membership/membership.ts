/**
 * Membership entitlement rules (issue 582, issue 607). Synthetic pure logic: nothing
 * imports it, billing is disabled and it authorizes nothing. Plans are
 * caller-supplied fixtures. Rules and open owner decisions:
 * docs/data/MEMBERSHIP-ENTITLEMENT-CONTRACT.md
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

export type PetFacts = PetVerificationFacts & {
  linkStatus: "active" | "ended";
  /** `own` is the account's own link; a co-guardian waiver is undecided. */
  linkKind: "own" | "co_guardian";
};

export type PetCertification = { petId: string; certified: boolean };

export type AnnualTerm = {
  startsOn: IsoDate;
  /** Last covered day. */
  endsOn: IsoDate;
};
export type LifetimePlan = { startsOn: IsoDate };
export type PlanFixture = { annual?: AnnualTerm; lifetime?: LifetimePlan };

export type MembershipInput = {
  asOf: IsoDate;
  /** Day 1 of the free period. Which event sets it is undecided. */
  freePeriodStart: IsoDate;
  pets: readonly PetFacts[];
  plan: PlanFixture | null;
};

export type OwnerDecisionCode =
  | "last_verified_pet_left"
  | "co_guardian_waiver"
  | "waiver_effect_on_paid_term"
  | "renewal_or_lapse_grace"
  | "refund_terms";

export type OwnerDecision = {
  status: "needs_owner_decision";
  code: OwnerDecisionCode;
};

export type MembershipError =
  | "invalid_date"
  | "future_dated"
  | "plan_ends_before_start"
  | "annual_lifetime_overlap";

/** Present on every outcome: no result can take these away. */
type FreeRights = { shelterPathFree: true; historyRetained: true };

export type MembershipOutcome = FreeRights &
  (
    | {
        status: "waived";
        reason: "verified_shelter_pet";
        waivingPetIds: string[];
        freeThrough: IsoDate;
        openDecision?: OwnerDecision;
      }
    | { status: "free_period"; reason: "free_days"; freeThrough: IsoDate }
    | {
        status: "active_annual";
        reason: "annual_term";
        startsOn: IsoDate;
        endsOn: IsoDate;
      }
    | { status: "active_lifetime"; reason: "lifetime"; startsOn: IsoDate }
    | {
        status: "choice_required";
        reason: "free_period_ended";
        freeThrough: IsoDate;
      }
    | {
        status: "choice_required";
        reason: "annual_term_ended";
        freeThrough: IsoDate;
        annualEndedOn: IsoDate;
        openDecision: OwnerDecision;
      }
    | (OwnerDecision & { freeThrough: IsoDate })
    | { status: "invalid_input"; error: MembershipError }
  );

const FREE_DAYS = 365;
const DAY_MS = 86_400_000;
const FREE_RIGHTS: FreeRights = {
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

/** ISO dates compare correctly as strings once validated. */
function validate(input: MembershipInput): MembershipError | null {
  const { asOf, freePeriodStart } = input;
  const { annual, lifetime } = input.plan ?? {};
  const starts = [
    freePeriodStart,
    ...(annual ? [annual.startsOn] : []),
    ...(lifetime ? [lifetime.startsOn] : []),
  ];
  const dates = [asOf, ...starts, ...(annual ? [annual.endsOn] : [])];
  if (dates.some((d) => toUtc(d) === null)) return "invalid_date";
  if (annual && annual.endsOn < annual.startsOn)
    return "plan_ends_before_start";
  if (starts.some((d) => d > asOf)) return "future_dated";
  if (annual && lifetime && annual.endsOn >= lifetime.startsOn)
    return "annual_lifetime_overlap";
  return null;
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

const waives = (pet: PetFacts) =>
  pet.linkStatus === "active" && certifyPet(pet).certified;

/** Verified now or before: `revoked` and `expired` were once verified. */
const onceVerified = (pet: PetFacts) =>
  ["verified", "revoked", "expired"].includes(pet.shelterAdoption);

export function evaluateMembership(input: MembershipInput): MembershipOutcome {
  const error = validate(input);
  if (error) return { ...FREE_RIGHTS, status: "invalid_input", error };

  const { asOf, pets } = input;
  const { annual, lifetime } = input.plan ?? {};
  const freeThrough = toIso(
    toUtc(input.freePeriodStart)! + (FREE_DAYS - 1) * DAY_MS,
  );
  const annualCurrent = annual && asOf <= annual.endsOn ? annual : undefined;

  const own = pets.filter((p) => p.linkKind === "own");
  const waivingPetIds = own.filter(waives).map((p) => p.petId);
  if (waivingPetIds.length > 0)
    return {
      ...FREE_RIGHTS,
      status: "waived",
      reason: "verified_shelter_pet",
      waivingPetIds,
      freeThrough,
      ...(annualCurrent && {
        openDecision: decision("waiver_effect_on_paid_term"),
      }),
    };

  if (lifetime)
    return {
      ...FREE_RIGHTS,
      status: "active_lifetime",
      reason: "lifetime",
      startsOn: lifetime.startsOn,
    };
  if (annualCurrent)
    return {
      ...FREE_RIGHTS,
      status: "active_annual",
      reason: "annual_term",
      startsOn: annualCurrent.startsOn,
      endsOn: annualCurrent.endsOn,
    };
  if (asOf <= freeThrough)
    return {
      ...FREE_RIGHTS,
      status: "free_period",
      reason: "free_days",
      freeThrough,
    };

  // Free days are over and no plan is active.
  if (own.some(onceVerified))
    return {
      ...FREE_RIGHTS,
      ...decision("last_verified_pet_left"),
      freeThrough,
    };
  if (pets.some((p) => p.linkKind === "co_guardian" && onceVerified(p)))
    return { ...FREE_RIGHTS, ...decision("co_guardian_waiver"), freeThrough };
  if (annual)
    return {
      ...FREE_RIGHTS,
      status: "choice_required",
      reason: "annual_term_ended",
      freeThrough,
      annualEndedOn: annual.endsOn,
      openDecision: decision("renewal_or_lapse_grace"),
    };
  return {
    ...FREE_RIGHTS,
    status: "choice_required",
    reason: "free_period_ended",
    freeThrough,
  };
}

function decision(code: OwnerDecisionCode): OwnerDecision {
  return { status: "needs_owner_decision", code };
}

/** No refund rule exists yet. */
export function refundOutcome(): OwnerDecision & FreeRights {
  return { ...FREE_RIGHTS, ...decision("refund_terms") };
}
