import { describe, expect, it } from "vitest";
import {
  certifyPet,
  evaluateMembership,
  graceThrough,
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
const rehomed = (petId: string, on: string, over: Partial<PetFacts> = {}) =>
  pet(petId, {
    linkStatus: "ended",
    departure: { reason: "rehomed", on },
    ...over,
  });
const died = (petId: string, on: string, over: Partial<PetFacts> = {}) =>
  pet(petId, {
    lifeStatus: "deceased",
    departure: { reason: "died", on },
    ...over,
  });

const outputs: unknown[] = [];
function run(over: Partial<MembershipInput> = {}): MembershipOutcome {
  const out = evaluateMembership({ asOf: "2027-06-01", pets: [], ...over });
  outputs.push(out);
  return out;
}

describe("every account is free", () => {
  it("gives a new account with no pets standard benefits at no cost", () => {
    expect(run()).toEqual({
      status: "standard",
      accountFree: true,
      shelterPathFree: true,
      historyRetained: true,
    });
  });

  it("stays standard years later with only standard pets", () => {
    expect(run({ asOf: "2031-01-01", pets: [standard("a")] }).status).toBe(
      "standard",
    );
  });
});

describe("shelter-pet benefits", () => {
  it("covers the whole household once one verified pet is linked", () => {
    expect(run({ pets: [standard("a"), pet("b")] })).toMatchObject({
      status: "shelter",
      reason: "verified_shelter_pet",
      petIds: ["b"],
    });
  });

  it("counts a co-Guardian while the link is active", () => {
    const co = pet("a", { linkKind: "co_guardian" });
    expect(run({ pets: [co] }).status).toBe("shelter");
    expect(run({ pets: [{ ...co, linkStatus: "ended" }] }).status).toBe(
      "standard",
    );
  });

  it("prefers a current verified pet over a grace window", () => {
    const out = run({ pets: [rehomed("a", "2027-05-01"), pet("b")] });
    expect(out).toMatchObject({ status: "shelter", petIds: ["b"] });
  });
});

describe("after the last verified shelter pet leaves", () => {
  it("keeps benefits for 90 days from the rehoming date", () => {
    const pets = [rehomed("a", "2027-03-01")];
    expect(run({ asOf: "2027-05-29", pets })).toMatchObject({
      status: "shelter_grace",
      reason: "rehomed",
      petId: "a",
      graceThrough: "2027-05-29",
    });
    expect(run({ asOf: "2027-05-30", pets }).status).toBe("standard");
  });

  it("keeps benefits for 12 months from the date of death", () => {
    const pets = [died("a", "2027-03-01")];
    // The window spans 29 February 2028.
    expect(run({ asOf: "2028-02-29", pets })).toMatchObject({
      status: "shelter_grace",
      reason: "died",
      graceThrough: "2028-02-29",
    });
    expect(run({ asOf: "2028-03-01", pets }).status).toBe("standard");
  });

  it("ends the window the day before the anniversary of a 29 February death", () => {
    expect(graceThrough({ reason: "died", on: "2028-02-29" })).toBe(
      "2029-02-28",
    );
    const pets = [died("a", "2028-02-29")];
    expect(run({ asOf: "2029-02-28", pets }).status).toBe("shelter_grace");
    expect(run({ asOf: "2029-03-01", pets }).status).toBe("standard");
  });

  it("counts from the event date, so a late record does not extend it", () => {
    // Rehomed 1 March, recorded in April: the window still ends 29 May.
    const pets = [rehomed("a", "2027-03-01")];
    expect(run({ asOf: "2027-04-15", pets })).toMatchObject({
      graceThrough: "2027-05-29",
    });
    expect(run({ asOf: "2027-06-15", pets }).status).toBe("standard");
  });

  it("uses the window that ends last", () => {
    const out = run({
      asOf: "2027-05-01",
      pets: [rehomed("a", "2027-04-01"), died("b", "2027-02-01")],
    });
    expect(out).toMatchObject({
      status: "shelter_grace",
      petId: "b",
      graceThrough: "2028-01-31",
    });
  });

  it("gives a co-Guardian the same window", () => {
    const co = rehomed("a", "2027-05-01", { linkKind: "co_guardian" });
    expect(run({ pets: [co] }).status).toBe("shelter_grace");
  });

  it("gives no window for a pet that was never verified", () => {
    const pets = [rehomed("a", "2027-05-01", { shelterAdoption: "none" })];
    expect(run({ pets }).status).toBe("standard");
  });
});

describe("revoked or expired verification (D-057)", () => {
  it("gives no window for a revoked verification", () => {
    expect(
      run({ pets: [pet("a", { shelterAdoption: "revoked" })] }).status,
    ).toBe("standard");
  });

  it("gives 90 days from the expiry date", () => {
    const pets = [
      pet("a", {
        shelterAdoption: "expired",
        departure: { reason: "verification_expired", on: "2027-03-01" },
      }),
    ];
    expect(run({ asOf: "2027-05-29", pets })).toMatchObject({
      status: "shelter_grace",
      reason: "verification_expired",
      graceThrough: "2027-05-29",
    });
    expect(run({ asOf: "2027-05-30", pets }).status).toBe("standard");
  });

  it("asks for the expiry date rather than guessing", () => {
    expect(
      run({ pets: [pet("a", { shelterAdoption: "expired" })] }),
    ).toMatchObject({ status: "invalid_input", error: "departure_missing" });
  });

  it("refuses an expiry on a pet that is still verified", () => {
    const pets = [
      pet("a", {
        departure: { reason: "verification_expired", on: "2027-05-01" },
      }),
    ];
    expect(run({ pets })).toMatchObject({
      status: "invalid_input",
      error: "departure_mismatch",
    });
  });

  it("is outranked by another verified pet", () => {
    const pets = [pet("a", { shelterAdoption: "revoked" }), pet("b")];
    expect(run({ pets }).status).toBe("shelter");
  });
});

describe("per-pet certification", () => {
  it("takes only one pet's verification facts", () => {
    expect(certifyPet).toHaveLength(1);
  });

  it("does not certify a sibling when a verified pet is linked", () => {
    const pets = [pet("a"), standard("b")];
    expect(run({ pets }).status).toBe("shelter");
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
    ["invalid_date", { pets: [rehomed("a", "2027-04-31")] }],
    ["future_dated", { pets: [rehomed("a", "2027-06-02")] }],
    [
      "departure_mismatch",
      { pets: [pet("a", { departure: { reason: "died", on: "2027-05-01" } })] },
    ],
    [
      "departure_mismatch",
      {
        pets: [
          pet("a", { departure: { reason: "rehomed", on: "2027-05-01" } }),
        ],
      },
    ],
    ["departure_missing", { pets: [pet("a", { lifeStatus: "deceased" })] }],
  ];

  it.each(cases)("returns %s for %o", (error, over) => {
    expect(run(over)).toEqual({
      status: "invalid_input",
      error,
      accountFree: true,
      shelterPathFree: true,
      historyRetained: true,
    });
  });

  it("accepts a real leap day", () => {
    expect(run({ asOf: "2028-02-29" }).status).not.toBe("invalid_input");
  });
});

describe("no charge anywhere", () => {
  // Runs last: checks every outcome produced above.
  it("never returns a charge, a plan or a price", () => {
    expect(outputs.length).toBeGreaterThan(25);
    for (const out of outputs) {
      expect(out).toMatchObject({
        accountFree: true,
        shelterPathFree: true,
        historyRetained: true,
      });
      expect(JSON.stringify(out)).not.toMatch(
        /"[^"]*(charge|price|amount|fee|plan|annual|lifetime|selected|default|recommend)[^"]*":/i,
      );
    }
  });
});
