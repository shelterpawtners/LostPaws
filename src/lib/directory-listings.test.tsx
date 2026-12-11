import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { WelfareListingCard } from "../components/AnimalWelfareDirectory";
import {
  bannedUnclaimedWords,
  listingCopy,
  resolveListingKinds,
  welfareFilterFromParam,
  welfareKindFromCode,
  type DirectoryListingRow,
} from "./directory-listings";

const base: DirectoryListingRow & { kind: "shelter" | "rescue" } = {
  listing_id: "20000000-0000-4000-8000-000000000010",
  display_name: "Fern Animal Shelter",
  category: "Animal welfare",
  city: "Royal Oak",
  state_province: "MI",
  postal_code: "48067",
  public_phone: "",
  website_url: "https://shelter.example.invalid/",
  listing_status: "unclaimed",
  organization_id: "",
  is_participating: false,
  kind: "shelter",
};

const render = (listing: typeof base) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ul>
        <WelfareListingCard listing={listing} />
      </ul>
    </MemoryRouter>,
  );

describe("shelter and rescue listings", () => {
  it("accepts only the two organization type codes", () => {
    expect(welfareKindFromCode("shelter")).toBe("shelter");
    expect(welfareKindFromCode("rescue")).toBe("rescue");
    expect(welfareKindFromCode("pet_business")).toBeNull();
    expect(welfareKindFromCode(undefined)).toBeNull();
    expect(welfareFilterFromParam("rescue")).toBe("rescue");
    expect(welfareFilterFromParam("bogus")).toBe("all");
  });

  it("uses a code the read already carries without another call", async () => {
    const kinds = await resolveListingKinds([
      { ...base, organization_type_code: "rescue" },
      { ...base, listing_id: "b", organization_type_code: "pet_business" },
    ]);
    expect(kinds.get(base.listing_id)).toBe("rescue");
    expect(kinds.get("b")).toBeNull();
  });

  it("keeps the unclaimed copy free of words that imply the organization joined", () => {
    for (const text of [
      listingCopy.sourceBadge,
      listingCopy.claimLabel,
      listingCopy.claimPending,
      listingCopy.notice,
      listingCopy.notClaimed,
      listingCopy.removal,
    ])
      expect(text).not.toMatch(bannedUnclaimedWords);
  });

  it("shows the source state and a claim call to action on an unclaimed card", () => {
    const html = render(base);
    expect(html).toContain("Unregistered · Listed from public sources");
    expect(html).toContain(
      'aria-label="Claim this page for Fern Animal Shelter"',
    );
    expect(html).toContain("claim=" + base.listing_id);
    expect(html).not.toMatch(bannedUnclaimedWords);
  });

  it("offers no claim button once a claim is pending or the page is managed", () => {
    const pending = render({ ...base, listing_status: "claim_pending" });
    expect(pending).toContain("A claim on this page is being reviewed");
    expect(pending).not.toContain("Claim this page for");
    const claimed = render({ ...base, listing_status: "claimed" });
    expect(claimed).toContain("Managed listing");
    expect(claimed).not.toContain("Listed from public sources");
    expect(claimed).not.toContain("Claim this page for");
  });

  it("hides blank fields instead of showing a placeholder", () => {
    const html = render({ ...base, city: "", website_url: "" });
    expect(html).not.toContain("Visit website");
    expect(html).not.toMatch(/not provided/i);
  });
});
