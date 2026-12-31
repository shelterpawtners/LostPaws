import { describe, expect, it } from "vitest";
import { toAdoptable, type AdoptableRow } from "./adoptable-pet";

const row: AdoptableRow = {
  shelter_name: "Synthetic Shelter",
  pet_name: "Biscuit",
  species: "dog",
  breed: "Weimaraner mix",
  sex: "male",
  birth_year: 2023,
  photo_path: null,
};

describe("toAdoptable", () => {
  it("lists only the facts the shelter gave", () => {
    expect(toAdoptable(row)?.facts).toEqual([
      ["Species", "Dog"],
      ["Breed", "Weimaraner mix"],
      ["Sex", "Male"],
      ["Born", "About 2023"],
      ["Shelter", "Synthetic Shelter"],
    ]);
    expect(
      toAdoptable({ ...row, breed: null, sex: "unknown", birth_year: null })
        ?.facts,
    ).toEqual([
      ["Species", "Dog"],
      ["Shelter", "Synthetic Shelter"],
    ]);
  });

  it("is nothing without a pet name and a shelter", () => {
    expect(toAdoptable(undefined)).toBeUndefined();
    expect(toAdoptable({ ...row, pet_name: " " })).toBeUndefined();
    expect(toAdoptable({ ...row, shelter_name: null })).toBeUndefined();
  });
});
