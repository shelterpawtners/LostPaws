import { describe, expect, it } from "vitest";
import {
  certifyPet,
  evaluateMembership,
  refundOutcome,
  type MembershipInput,
  type MembershipOutcome,
  type PetFacts,
} from "./membership";

const pet = (petId: string, over: Partial<PetFacts> = {}): PetFacts => ({
  petId,
  shelterAdoption: "verified",
  recordStatus: "active",
  lifeStatus: "living",
  linkStatus: "active",
  linkKind: "own",
  ...over,
});
const standard = (petId: string) => pet(petId, { shelterAdoption: "none" });

const outputs: unknown[] = [refundOutcome()];
function run(over: Partial<MembershipInput> = {}): MembershipOutcome {
  const out = evaluateMembership({
    asOf: "2027-06-01",
    freePeriodStart: "2027-01-01",
    pets: [],
    plan: null,
    ...over,
  });
  outputs.push(out);
  return out;
}
/** Past the free days of the default anchor. */
const AFTER = "2028-06-01";
const annual = { startsOn: "2028-03-01", endsOn: "2029-02-28" };

describe("free period", () => {
  it.each([
    ["2027-01-01", "2027-12-31", "2028-01-01"],
    // spans 29 February 2028
    ["2027-03-01", "2028-02-28", "2028-02-29"],
    ["2028-01-01", "2028-12-30", "2028-12-31"],
  ])("anchor %s: day 365 free, day 366 is not", (start, day365, day366) => {
    expect(run({ freePeriodStart: start, asOf: day365 })).toMatchObject({
      status: "free_period",
      freeThrough: day365,
    });
    expect(run({ freePeriodStart: start, asOf: day366 })).toMatchObject({
      status: "choice_required",
      reason: "free_period_ended",
      freeThrough: day365,
    });
  });

  it("counts the anchor date as day 1", () => {
    expect(run({ asOf: "2027-01-01" }).status).toBe("free_period");
  });
});

describe("paid fixtures", () => {
  it("is active through the annual end date and not the day after", () => {
    const plan = { annual };
    expect(run({ asOf: "2029-02-28", plan })).toMatchObject({
      status: "active_annual",
      endsOn: "2029-02-28",
    });
    expect(run({ asOf: "2029-03-01", plan })).toMatchObject({
      status: "choice_required",
      reason: "annual_term_ended",
      annualEndedOn: "2029-02-28",
      openDecision: {
        status: "needs_owner_decision",
        code: "renewal_or_lapse_grace",
      },
    });
  });

  it("stays in the free period when a term ended inside it", () => {
    const plan = {
      annual: { startsOn: "2027-01-01", endsOn: "2027-02-01" },
    };
    expect(run({ plan }).status).toBe("free_period");
  });

  it("keeps lifetime active with no end date", () => {
    const out = run({
      asOf: "2090-01-01",
      plan: { lifetime: { startsOn: "2028-01-01" } },
    });
    expect(out.status).toBe("active_lifetime");
    expect(out).not.toHaveProperty("endsOn");
  });

  it("allows lifetime after an annual term has ended", () => {
    const plan = { annual, lifetime: { startsOn: "2029-03-01" } };
    expect(run({ asOf: "2029-06-01", plan }).status).toBe("active_lifetime");
  });
});

describe("shelter-pet waiver", () => {
  it("waives the whole mixed household once one verified pet is added", () => {
    const pets = [standard("a"), standard("b")];
    expect(run({ asOf: AFTER, pets }).status).toBe("choice_required");
    expect(run({ asOf: AFTER, pets: [...pets, pet("c")] })).toMatchObject({
      status: "waived",
      waivingPetIds: ["c"],
    });
  });

  it("is waived during the free period too", () => {
    expect(run({ pets: [pet("a")] }).status).toBe("waived");
  });

  it("flags the open question about an unused paid annual term", () => {
    expect(
      run({ asOf: "2028-06-01", pets: [pet("a")], plan: { annual } }),
    ).toMatchObject({
      status: "waived",
      openDecision: {
        status: "needs_owner_decision",
        code: "waiver_effect_on_paid_term",
      },
    });
    expect(run({ pets: [pet("a")] })).not.toHaveProperty("openDecision");
  });

  const lost: [string, Partial<PetFacts>][] = [
    ["revoked", { shelterAdoption: "revoked" }],
    ["expired", { shelterAdoption: "expired" }],
    ["rehomed", { linkStatus: "ended" }],
    ["deceased", { lifeStatus: "deceased" }],
    ["archived", { recordStatus: "archived" }],
    ["withdrawn", { recordStatus: "withdrawn" }],
  ];

  it.each(lost)("asks the owner when the last pet is %s", (_, over) => {
    const pets = [pet("a", over), standard("b")];
    expect(run({ asOf: AFTER, pets })).toMatchObject({
      status: "needs_owner_decision",
      code: "last_verified_pet_left",
      shelterPathFree: true,
    });
    // free days left, or an active plan: nothing to decide
    expect(run({ pets }).status).toBe("free_period");
    expect(run({ asOf: AFTER, pets, plan: { annual } }).status).toBe(
      "active_annual",
    );
  });

  it.each(lost)("keeps the waiver when one of two is %s", (_, over) => {
    const pets = [pet("a", over), pet("b")];
    expect(run({ asOf: AFTER, pets })).toMatchObject({
      status: "waived",
      waivingPetIds: ["b"],
    });
  });

  it.each(["pending", "none"] as const)("%s does not waive", (status) => {
    const pets = [pet("a", { shelterAdoption: status })];
    expect(run({ asOf: AFTER, pets }).status).toBe("choice_required");
  });

  it.each(["revoked", "expired"] as const)("%s does not waive", (status) => {
    const pets = [pet("a", { shelterAdoption: status })];
    expect(run({ asOf: AFTER, pets }).status).not.toBe("waived");
  });
});

describe("co-guardian links", () => {
  const shared = pet("a", { linkKind: "co_guardian" });

  it("does not assume a waiver or a charge choice", () => {
    for (const p of [shared, { ...shared, linkStatus: "ended" as const }])
      expect(run({ asOf: AFTER, pets: [p] })).toMatchObject({
        status: "needs_owner_decision",
        code: "co_guardian_waiver",
        shelterPathFree: true,
      });
  });

  it("is irrelevant while free, paid, or waived by an own link", () => {
    expect(run({ pets: [shared] }).status).toBe("free_period");
    expect(run({ asOf: AFTER, pets: [shared], plan: { annual } }).status).toBe(
      "active_annual",
    );
    expect(run({ asOf: AFTER, pets: [shared, pet("b")] })).toMatchObject({
      status: "waived",
      waivingPetIds: ["b"],
    });
  });
});

describe("per-pet certification", () => {
  it("takes only one pet's verification facts", () => {
    expect(certifyPet).toHaveLength(1);
  });

  it("gives a paid account's non-shelter pet no certification", () => {
    const pets = [standard("a")];
    expect(run({ asOf: AFTER, pets, plan: { annual } }).status).toBe(
      "active_annual",
    );
    expect(certifyPet(pets[0])).toEqual({ petId: "a", certified: false });
  });

  it("does not certify a sibling when a verified pet is linked", () => {
    const pets = [pet("a"), standard("b")];
    expect(run({ pets }).status).toBe("waived");
    expect(pets.map((p) => certifyPet(p).certified)).toEqual([true, false]);
  });

  it.each([
    { shelterAdoption: "pending" },
    { shelterAdoption: "revoked" },
    { shelterAdoption: "expired" },
    { lifeStatus: "deceased" },
    { recordStatus: "archived" },
  ] as Partial<PetFacts>[])("is not certified with %o", (over) => {
    expect(certifyPet(pet("a", over)).certified).toBe(false);
  });
});

describe("invalid input", () => {
  const cases: [string, Partial<MembershipInput>][] = [
    ["invalid_date", { asOf: "2027-02-29" }],
    ["invalid_date", { asOf: "2027-13-01" }],
    ["invalid_date", { asOf: "2027-6-1" }],
    ["invalid_date", { freePeriodStart: "2027-01-01T00:00:00Z" }],
    ["invalid_date", { freePeriodStart: "" }],
    [
      "invalid_date",
      { plan: { annual: { startsOn: "2027-01-01", endsOn: "2027-04-31" } } },
    ],
    ["future_dated", { freePeriodStart: "2027-06-02" }],
    [
      "future_dated",
      { plan: { annual: { startsOn: "2027-06-02", endsOn: "2028-06-01" } } },
    ],
    ["future_dated", { plan: { lifetime: { startsOn: "2027-06-02" } } }],
    [
      "plan_ends_before_start",
      { plan: { annual: { startsOn: "2027-05-02", endsOn: "2027-05-01" } } },
    ],
    [
      "annual_lifetime_overlap",
      {
        plan: {
          annual: { startsOn: "2027-01-01", endsOn: "2027-05-01" },
          lifetime: { startsOn: "2027-05-01" },
        },
      },
    ],
  ];

  it.each(cases)("returns %s for %o", (error, over) => {
    expect(run(over)).toEqual({
      status: "invalid_input",
      error,
      shelterPathFree: true,
      historyRetained: true,
    });
  });

  it("accepts a real leap day", () => {
    expect(run({ asOf: "2028-02-29" }).status).not.toBe("invalid_input");
  });
});

describe("billing stays out", () => {
  it("leaves refunds to the owner", () => {
    expect(refundOutcome()).toMatchObject({
      status: "needs_owner_decision",
      code: "refund_terms",
      shelterPathFree: true,
    });
  });

  // Runs last: checks every outcome produced above.
  it("never returns a charge or a preselected plan", () => {
    expect(outputs.length).toBeGreaterThan(40);
    for (const out of outputs) {
      expect(out).toMatchObject({
        shelterPathFree: true,
        historyRetained: true,
      });
      expect(JSON.stringify(out)).not.toMatch(
        /"[^"]*(charge|price|amount|fee|selected|default|recommend)[^"]*":/i,
      );
    }
  });
});
