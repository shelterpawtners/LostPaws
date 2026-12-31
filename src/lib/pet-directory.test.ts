import { describe, expect, it } from "vitest";
import { isCityName, placeLabel } from "./pet-directory";

describe("pet directory", () => {
  it("accepts a city name and refuses a street or ZIP", () => {
    expect(isCityName("Royal Oak")).toBe(true);
    expect(isCityName(" St.  Clair Shores ")).toBe(true);
    expect(isCityName("48067")).toBe(false);
    expect(isCityName("215 S Main St")).toBe(false);
  });

  it("says when a city is where the pet was adopted", () => {
    expect(placeLabel("Royal Oak", "adopted")).toBe("Adopted in Royal Oak");
    expect(placeLabel("Royal Oak", "home")).toBe("Royal Oak");
    expect(placeLabel(null, null)).toBe("");
  });
});
