import { describe, expect, it } from "vitest";
import {
  currentStep,
  petStays,
  shelterPetErrorMessage,
  type ShelterPet,
} from "./shelter-pets";

const pet = (over: Partial<ShelterPet>) =>
  ({
    pet_status: "draft",
    report_card: {},
    certified_at: null,
    needs_recertify: false,
    ...over,
  }) as ShelterPet;

describe("shelter pet steps", () => {
  it("moves through the five steps in order", () => {
    const card = { personality: "Calm" };
    const certified_at = "2026-12-01T00:00:00Z";
    expect(currentStep(pet({}))).toBe("report");
    expect(currentStep(pet({ report_card: card }))).toBe("certify");
    expect(currentStep(pet({ report_card: card, certified_at }))).toBe(
      "advertise",
    );
    expect(
      currentStep(
        pet({ report_card: card, certified_at, pet_status: "adoptable" }),
      ),
    ).toBe("adopted");
    expect(
      currentStep(
        pet({ report_card: card, certified_at, needs_recertify: true }),
      ),
    ).toBe("certify");
    expect(currentStep(pet({ pet_status: "waiting_for_guardian" }))).toBe(
      "adopted",
    );
    expect(currentStep(pet({ pet_status: "adopted" }))).toBeNull();
    expect(currentStep(pet({ pet_status: "withdrawn" }))).toBeNull();
  });

  it("explains the database's refusals", () => {
    expect(
      shelterPetErrorMessage({ code: "23514", hint: "certify_first" }),
    ).toBe("Certify the pet’s current details first.");
    expect(shelterPetErrorMessage({ code: "42501" })).toContain("verified");
  });
});

describe("a returned pet", () => {
  it("is one pet: the newest stay, with the earlier one as history", () => {
    const adopted = pet({
      pet_id: "a",
      pet_status: "adopted",
      created_at: "2026-01-01T00:00:00Z",
    });
    const back = pet({ pet_id: "a", created_at: "2026-02-01T00:00:00Z" });
    const other = pet({ pet_id: "b", created_at: "2026-01-15T00:00:00Z" });
    expect(petStays([adopted, other, back])).toEqual([
      { current: back, earlier: [adopted] },
      { current: other, earlier: [] },
    ]);
  });
});
