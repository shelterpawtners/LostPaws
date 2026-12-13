import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("./supabase", () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a) },
}));

import {
  applyShelterContact,
  emptyShelterFields,
  shelterFieldsFrom,
  type Verification,
} from "../components/GuardianAdoptionVerification";
import {
  filledSummary,
  loadShelterContact,
  searchShelters,
  shelterMatchLabel,
  shelterSearchShown,
  type ShelterContact,
  type ShelterMatch,
} from "./shelter-lookup";

const row = (n: number, type = "shelter") => ({
  listing_id: `20000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`,
  display_name: `Fern Animal Shelter ${n}`,
  category: "Animal welfare",
  city: "Royal Oak",
  state_province: "MI",
  postal_code: "48067",
  public_phone: "248-555-0100",
  website_url: "https://shelter.example.invalid/",
  listing_status: "unclaimed",
  organization_id: "",
  is_participating: false,
  organization_type_code: type,
  total_count: 12,
  shelter_count: 11,
  rescue_count: 1,
});

const match: ShelterMatch = { ...row(1), kind: "shelter" };

beforeEach(() => rpc.mockReset());

describe("shelter search", () => {
  it("waits for two characters before asking the directory", async () => {
    expect(await searchShelters(" f ")).toEqual({
      failed: false,
      matches: [],
      more: false,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("asks for shelters and rescues only and shows a short list", async () => {
    rpc.mockResolvedValueOnce({
      data: [
        row(1),
        row(2, "rescue"),
        row(3, "pet_business"),
        ...Array.from({ length: shelterSearchShown - 3 }, (_, i) =>
          row(10 + i),
        ),
      ],
      error: null,
    });
    const result = await searchShelters("fern");
    expect(rpc).toHaveBeenCalledWith("public_directory_listings", {
      p_query: "fern",
      p_city: undefined,
      p_organization_types: ["shelter", "rescue"],
      p_offset: 0,
      p_limit: shelterSearchShown,
    });
    expect(result.failed).toBe(false);
    expect(result.matches.map((m) => m.kind)).not.toContain("pet_business");
    expect(result.matches[1].kind).toBe("rescue");
    expect(result.more).toBe(true);
  });

  it("says there are no more when every match is shown", async () => {
    rpc.mockResolvedValueOnce({
      data: [{ ...row(1), total_count: 1 }],
      error: null,
    });
    expect((await searchShelters("fern")).more).toBe(false);
  });

  it("reports a failed read so the form can stay typed by hand", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    expect((await searchShelters("fern")).failed).toBe(true);
  });

  it("names the kind and place of each match", () => {
    expect(shelterMatchLabel(match)).toBe(
      "Fern Animal Shelter 1, Shelter in Royal Oak, MI",
    );
    expect(shelterMatchLabel({ ...match, city: "", state_province: "" })).toBe(
      "Fern Animal Shelter 1, Shelter",
    );
  });
});

describe("shelter contact details", () => {
  it("adds the public email from the single-listing read", async () => {
    rpc.mockResolvedValueOnce({
      data: [{ ...row(1), public_email: "adopt@shelter.example.invalid" }],
      error: null,
    });
    const contact = await loadShelterContact(match);
    expect(rpc).toHaveBeenCalledWith("public_directory_listing", {
      p_listing_id: match.listing_id,
    });
    expect(contact).toEqual({
      listingId: match.listing_id,
      name: "Fern Animal Shelter 1",
      kind: "shelter",
      city: "Royal Oak",
      stateProvince: "MI",
      email: "adopt@shelter.example.invalid",
      phone: "248-555-0100",
      website: "https://shelter.example.invalid/",
    });
  });

  it("falls back to the search row when the detail read fails", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    const contact = await loadShelterContact(match);
    expect(contact.email).toBeNull();
    expect(contact.phone).toBe("248-555-0100");
    expect(contact.website).toBe("https://shelter.example.invalid/");
  });

  it("says which details came from the listing", () => {
    const contact: ShelterContact = {
      listingId: "x",
      name: "Fern Shelter",
      kind: "shelter",
      city: null,
      stateProvince: null,
      email: "a@b.invalid",
      phone: "1",
      website: null,
    };
    expect(filledSummary(contact)).toBe(
      "Filled in the name, email and phone that Fern Shelter lists publicly. Change anything that looks out of date.",
    );
    expect(
      filledSummary({ ...contact, email: null, phone: null, website: null }),
    ).toContain("lists no public email, phone or website");
  });
});

describe("verification form fields", () => {
  const contact: ShelterContact = {
    listingId: "x",
    name: "Royal Oak Animal Shelter",
    kind: "shelter",
    city: "Royal Oak",
    stateProvince: "MI",
    email: "adopt@shelter.example.invalid",
    phone: null,
    website: "https://shelter.example.invalid/",
  };

  it("fills the shelter's own details and clears what it does not list", () => {
    expect(
      applyShelterContact(
        { ...emptyShelterFields, phone: "typed earlier" },
        contact,
      ),
    ).toEqual({
      name: "Royal Oak Animal Shelter",
      contactName: "",
      email: "adopt@shelter.example.invalid",
      phone: "",
      website: "https://shelter.example.invalid/",
    });
  });

  it("keeps a typed contact person for the same shelter only", () => {
    const typed = {
      ...emptyShelterFields,
      name: "royal oak animal shelter",
      contactName: "Pat",
    };
    expect(applyShelterContact(typed, contact).contactName).toBe("Pat");
    expect(
      applyShelterContact({ ...typed, name: "Other Shelter" }, contact)
        .contactName,
    ).toBe("");
  });

  it("starts a new request from the previous one", () => {
    const previous = {
      shelter_name: "Royal Oak Animal Shelter",
      shelter_contact_name: null,
      shelter_email: "adopt@shelter.example.invalid",
      shelter_phone: "248-555-0100",
      shelter_website_or_social: null,
    } as Verification;
    expect(shelterFieldsFrom(previous)).toEqual({
      name: "Royal Oak Animal Shelter",
      contactName: "",
      email: "adopt@shelter.example.invalid",
      phone: "248-555-0100",
      website: "",
    });
    expect(shelterFieldsFrom(null)).toEqual(emptyShelterFields);
  });
});
