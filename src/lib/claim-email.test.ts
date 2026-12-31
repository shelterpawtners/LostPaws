import { describe, expect, it } from "vitest";
import { claimEmailCheck } from "./claim-email";

const site = "https://www.oak-rescue.example/about";

describe("claimEmailCheck", () => {
  it("accepts the exact listed address, a free one included", () => {
    expect(claimEmailCheck("Oak@Gmail.com", "oak@gmail.com", null)).toBe(
      "Matches the listed email.",
    );
  });
  it("accepts the shelter's own provider", () => {
    expect(
      claimEmailCheck("jo@oak-rescue.example", "info@oak-rescue.example", null),
    ).toBe("Same email provider as the listed email.");
    expect(claimEmailCheck("jo@oak-rescue.example", null, site)).toBe(
      "Same domain as the listing’s website.",
    );
  });
  it("refuses another address on a free provider", () => {
    expect(claimEmailCheck("jo@gmail.com", "oak@gmail.com", site)).toBe(
      "Does not match the listing.",
    );
    expect(
      claimEmailCheck("jo@facebook.com", null, "facebook.com/oakrescue"),
    ).toBe("Does not match the listing.");
  });
  it("says when there is nothing to compare", () => {
    expect(claimEmailCheck("jo@gmail.com", null, null)).toContain(
      "Nothing on the listing",
    );
  });
});
