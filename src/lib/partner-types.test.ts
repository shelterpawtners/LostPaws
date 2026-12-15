import { describe, expect, it } from "vitest";
import {
  findPartnerType,
  partnerSignupPath,
  partnerTypes,
} from "./partner-types";

describe("partner types (DEC-7)", () => {
  it("offers the seven founder-approved types", () => {
    expect(partnerTypes.map((type) => type.id)).toEqual([
      "pet_business",
      "local_business",
      "veterinary",
      "sponsor",
      "welfare_network",
      "technology",
      "volunteer",
    ]);
  });

  it("routes each type to an existing onboarding kind", () => {
    expect(partnerSignupPath(findPartnerType("volunteer")!)).toBe(
      "/register?type=rave_vendor&partner=volunteer",
    );
    expect(findPartnerType("nope")).toBeUndefined();
  });
});
