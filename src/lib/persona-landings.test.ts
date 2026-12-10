import { describe, expect, it } from "vitest";
import { participationPages } from "./participation-pages";
import {
  landingSlugForAccount,
  personaLandings,
  savingsExample,
} from "./persona-landings";

describe("persona landings", () => {
  it("computes the Guardian example in whole cents", () => {
    const guardian = personaLandings.find((p) => p.slug === "guardians")!;
    expect(guardian.example.kind).toBe("savings");
    if (guardian.example.kind !== "savings") return;
    expect(savingsExample(guardian.example)).toEqual({
      usedCents: 5000,
      everydayCents: 500,
      certifiedCents: 1000,
      everydayYearCents: 6000,
      certifiedYearCents: 12000,
    });
  });

  it("gives every landing a participation route, photo alt text and account link", () => {
    const slugs = new Set(participationPages.map((page) => page.slug));
    for (const landing of personaLandings) {
      expect(slugs.has(landing.slug)).toBe(true);
      expect(landing.photo.alt.length).toBeGreaterThan(10);
    }
    for (const slug of Object.values(landingSlugForAccount)) {
      expect(personaLandings.some((landing) => landing.slug === slug)).toBe(
        true,
      );
    }
  });

  it("labels examples and samples so they are never read as real results", () => {
    for (const { example } of personaLandings) {
      expect(example.note).toMatch(
        /^(Example only|Sample for illustration|Offers are set)/,
      );
    }
  });
});
