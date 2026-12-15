import { describe, expect, it } from "vitest";
import {
  listingState,
  nameKey,
  sameNameQuery,
  registrationProblem,
  registrationRow,
  sameNameListings,
  type ShelterRegistration,
} from "./shelter-onboarding";
import type { ShelterMatch } from "./shelter-lookup";

const listing = (name: string) =>
  ({ listing_id: name, display_name: name, kind: "shelter" }) as ShelterMatch;

const form: ShelterRegistration = {
  name: "  Birch Lane Cat Rescue ",
  kind: "rescue",
  email: " team@birchlane.example ",
  phone: "",
  website: "birchlane.example",
  instagram: " ",
};

describe("shelter sign-up helpers (issue 596)", () => {
  it("offers a claim only for an unclaimed listing", () => {
    expect(listingState("unclaimed")).toMatchObject({
      claimable: true,
      badge: "Ready to claim",
    });
    expect(listingState("claim_pending")).toMatchObject({
      claimable: false,
      badge: "Claim in review",
    });
    expect(listingState("claimed")).toMatchObject({
      claimable: false,
      badge: "Managed",
    });
    expect(listingState("something_new").claimable).toBe(false);
  });

  it("never uses words that imply a listed organization joined", () => {
    const banned =
      /\b(partner|member|joined|participating|certified|verified|approved|endorsed)\b/i;
    for (const status of ["unclaimed", "claim_pending", "claimed"]) {
      const { badge, next } = listingState(status);
      expect(`${badge} ${next}`).not.toMatch(banned);
    }
  });

  it("treats names that differ only by case and punctuation as one", () => {
    expect(nameKey("Maple St. Animal Shelter!")).toBe(
      nameKey("maple st animal shelter"),
    );
    const found = [listing("Fern Animal Shelter"), listing("Fern Shelter")];
    expect(sameNameListings("fern animal shelter.", found)).toEqual([found[0]]);
    expect(sameNameListings("  ", found)).toEqual([]);
  });

  it("builds a submitted organization of the chosen type", () => {
    expect(registrationRow(form, "user-1")).toEqual({
      created_by: "user-1",
      organization_type: "rescue",
      organization_type_code: "rescue",
      public_name: "Birch Lane Cat Rescue",
      public_email: "team@birchlane.example",
      public_phone: null,
      website_url: "https://birchlane.example",
      instagram_handle: null,
      status: "submitted",
    });
  });

  it("names the first problem that stops a registration", () => {
    expect(registrationProblem(form)).toBe("");
    expect(registrationProblem({ ...form, name: " " })).toMatch(/public name/);
    expect(registrationProblem({ ...form, email: "team@" })).toMatch(
      /contact email/,
    );
    expect(registrationProblem({ ...form, email: "" })).toBe("");
    expect(registrationProblem({ ...form, website: "not a site" })).toMatch(
      /website/,
    );
  });

  it("searches without marks at the ends of the name", () => {
    expect(sameNameQuery("  Fern Animal Shelter. ")).toBe(
      "Fern Animal Shelter",
    );
    expect(sameNameQuery("St. Clair Rescue!")).toBe("St. Clair Rescue");
  });
});
