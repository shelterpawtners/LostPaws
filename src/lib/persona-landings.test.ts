import { describe, expect, it } from "vitest";
import { participationPages } from "./participation-pages";
import {
  allLandings,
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
    for (const landing of allLandings) {
      expect(slugs.has(landing.slug)).toBe(true);
      if (landing.photo) expect(landing.photo.alt.length).toBeGreaterThan(10);
      else expect(landing.kind).toBe("resource");
    }
    for (const slug of Object.values(landingSlugForAccount)) {
      expect(personaLandings.some((landing) => landing.slug === slug)).toBe(
        true,
      );
    }
  });

  it("labels examples and samples so they are never read as real results", () => {
    for (const { example } of allLandings) {
      expect(example.note).toMatch(
        /^(Example only|Sample for illustration|Offers are set)/,
      );
    }
  });

  it("keeps resource audiences off the signup switcher and away from unsupported claims", () => {
    const resource = allLandings.filter((l) => l.kind === "resource");
    expect(resource.map((l) => l.slug)).toEqual([
      "veterinary-practices",
      "retailers-and-sponsors",
      "technology-providers",
      "animal-welfare-networks",
      "volunteers-and-community",
    ]);
    expect(personaLandings.every((l) => l.kind === "signup")).toBe(true);
    for (const landing of resource) {
      expect(landing.primary.to).not.toMatch(/^\/register/);
      const text = JSON.stringify(landing);
      expect(text).not.toMatch(/\u2014/);
      expect(text).not.toMatch(/\d+% off|save \$|guarantee/i);
    }
  });
});
