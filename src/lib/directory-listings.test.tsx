import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("./supabase", () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a) },
}));

import { WelfareListingCard } from "../components/AnimalWelfareDirectory";
import {
  bannedUnclaimedWords,
  listingCopy,
  loadWelfareListings,
  welfareFilterFromParam,
  welfarePageSize,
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
  organization_type_code: "shelter",
  total_count: 1,
  shelter_count: 1,
  rescue_count: 0,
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
  beforeEach(() => rpc.mockReset());

  it("accepts only the two organization type codes", () => {
    expect(welfareKindFromCode("shelter")).toBe("shelter");
    expect(welfareKindFromCode("rescue")).toBe("rescue");
    expect(welfareKindFromCode("pet_business")).toBeNull();
    expect(welfareKindFromCode(undefined)).toBeNull();
    expect(welfareFilterFromParam("rescue")).toBe("rescue");
    expect(welfareFilterFromParam("bogus")).toBe("all");
  });

  it("asks the database for one page of the chosen type and keeps its totals", async () => {
    rpc.mockResolvedValueOnce({
      data: [
        { ...base, total_count: 131, shelter_count: 131, rescue_count: 59 },
        { ...base, listing_id: "b", organization_type_code: "pet_business" },
      ],
      error: null,
    });
    const page = await loadWelfareListings({
      q: " fern ",
      city: "",
      kind: "shelter",
      offset: 60,
    });
    expect(rpc).toHaveBeenCalledWith("public_directory_listings", {
      p_query: "fern",
      p_city: undefined,
      p_organization_types: ["shelter"],
      p_offset: 60,
      p_limit: welfarePageSize,
    });
    expect(page).toMatchObject({
      failed: false,
      total: 131,
      counts: { shelter: 131, rescue: 59 },
    });
    if (!page.failed)
      expect(page.rows.map((row) => row.kind)).toEqual(["shelter"]);
  });

  it("asks for both types under All and reports a failed read", async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    const empty = await loadWelfareListings({ q: "", city: "Royal Oak" });
    expect(rpc).toHaveBeenLastCalledWith("public_directory_listings", {
      p_query: undefined,
      p_city: "Royal Oak",
      p_organization_types: ["shelter", "rescue"],
      p_offset: 0,
      p_limit: welfarePageSize,
    });
    expect(empty).toEqual({
      failed: false,
      rows: [],
      total: 0,
      counts: { shelter: 0, rescue: 0 },
    });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    expect(await loadWelfareListings({ q: "", city: "" })).toEqual({
      failed: true,
    });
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
