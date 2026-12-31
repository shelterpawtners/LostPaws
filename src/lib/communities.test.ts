import { describe, expect, it, vi } from "vitest";
import {
  communityCardModel,
  communityPath,
  howWeHelp,
  ilikeContains,
  isCommunitySlug,
  offerCountLabel,
  pickCommunityShelter,
  shelterHasJoined,
  upcomingCommunityEvents,
  whyCommunity,
  type ShelterListing,
} from "./communities";
import { bannedUnclaimedWords } from "./directory-listings";

const listing = (over: Partial<ShelterListing>): ShelterListing => ({
  listing_id: "l-1",
  display_name: "Royal Oak Animal Shelter",
  city: "Royal Oak",
  state_province: "MI",
  listing_status: "unclaimed",
  is_participating: false,
  organization_id: null,
  organization_type_code: "shelter",
  ...over,
});

describe("communityPath", () => {
  it("keeps Royal Oak's short URL and nests the rest", () => {
    expect(communityPath("royal-oak")).toBe("/royal-oak");
    expect(communityPath("sample-town")).toBe("/communities/sample-town");
  });

  it("accepts only database-shaped slugs", () => {
    expect(isCommunitySlug("sample-town")).toBe(true);
    expect(isCommunitySlug("Sample Town")).toBe(false);
    expect(isCommunitySlug("../admin")).toBe(false);
    expect(isCommunitySlug(undefined)).toBe(false);
  });
});

describe("pickCommunityShelter", () => {
  it("prefers the named city shelter", () => {
    const rows = [
      listing({ listing_id: "a", display_name: "Oak Paws Shelter" }),
      listing({ listing_id: "b" }),
    ];
    expect(
      pickCommunityShelter(rows, {
        city: "Royal Oak",
        shelterName: "royal oak animal shelter",
      })?.listing_id,
    ).toBe("b");
  });

  it("then a shelter that has joined, then the first in the city", () => {
    const rows = [
      listing({ listing_id: "a", display_name: "First" }),
      listing({
        listing_id: "b",
        display_name: "Joined",
        is_participating: true,
        organization_id: "o-1",
      }),
    ];
    expect(pickCommunityShelter(rows, { city: "Royal Oak" })?.listing_id).toBe(
      "b",
    );
    expect(
      pickCommunityShelter([rows[0]], { city: "Royal Oak" })?.listing_id,
    ).toBe("a");
  });

  it("never picks a rescue, another city or a merged listing", () => {
    expect(
      pickCommunityShelter(
        [
          listing({ organization_type_code: "rescue" }),
          listing({ city: "Ferndale" }),
          listing({ listing_status: "merged" }),
          listing({ listing_status: "suppressed" }),
        ],
        { city: "Royal Oak" },
      ),
    ).toBeNull();
  });
});

describe("communityCardModel", () => {
  it("shows initials and no logo for a shelter that has not joined", () => {
    const model = communityCardModel({
      name: "Royal Oak Locals",
      city: "Royal Oak",
      state: "MI",
      shelter: listing({}),
      shelterLogoSrc: "https://example.invalid/logo.png",
      offerCount: 0,
      givesBackCount: null,
    });
    expect(model.shelterJoined).toBe(false);
    expect(model.shelterLogoSrc).toBeUndefined();
    expect(model.shelterInitials).toBeTruthy();
    expect(model.shelterName).toBe("Royal Oak Animal Shelter");
  });

  it("shows the logo once the shelter has joined and supplied one", () => {
    const joined = listing({ is_participating: true, organization_id: "o-1" });
    expect(shelterHasJoined(joined)).toBe(true);
    expect(
      communityCardModel({
        name: "Royal Oak Locals",
        city: "Royal Oak",
        state: "MI",
        shelter: joined,
        shelterLogoSrc: "https://example.invalid/logo.png",
        offerCount: 3,
        givesBackCount: 1,
      }).shelterLogoSrc,
    ).toBe("https://example.invalid/logo.png");
  });
});

it("labels offer counts", () => {
  expect(offerCountLabel(0)).toBe("No local offers yet");
  expect(offerCountLabel(1)).toBe("1 local offer");
  expect(offerCountLabel(4)).toBe("4 local offers");
});

it("escapes PostgREST pattern characters", () => {
  expect(ilikeContains("Royal Oak")).toBe("%Royal Oak%");
  expect(ilikeContains("50%_off,(x)*")).toBe("%50\\%\\_off\\,\\(x\\)\\*%");
});

it("keeps upcoming events in the city, soonest first, undated last", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  const row = (
    id: string,
    starts_at: string | null,
    service_area = "Royal Oak, MI",
  ) => ({ id, starts_at, ends_at: null, service_area, is_online: false });
  const events = upcomingCommunityEvents(
    [
      row("later", "2027-01-10T15:00:00Z"),
      row("undated", null),
      row("past", "2026-12-01T15:00:00Z"),
      row("elsewhere", "2026-12-20T15:00:00Z", "Ferndale, MI"),
      row("soon", "2026-12-20T15:00:00Z"),
    ],
    "Royal Oak",
    now,
  );
  expect(events.map((event) => event.id)).toEqual(["soon", "later", "undated"]);
});

it("community copy makes no figure claims and no unclaimed-shelter claims", () => {
  const copy = [
    ...howWeHelp("Royal Oak").flatMap((item) => [item.title, item.body]),
    ...whyCommunity("Royal Oak"),
  ].join(" ");
  expect(copy).not.toMatch(/\d+\s*%|\$\s*\d/);
  expect(copy).not.toMatch(/—/);
  expect(copy).toContain("Donations are coming soon");
  // The shelter is named on the card; the copy never says it joined.
  const shelterLines = howWeHelp("Royal Oak")[2].body;
  expect(shelterLines).not.toMatch(bannedUnclaimedWords);
});

it("states the pledge once pledges are on", async () => {
  vi.stubEnv("VITE_GIVING_COMMITMENTS_ENABLED", "true");
  vi.resetModules();
  const { howWeHelp: on } = await import("./communities");
  const { pledgeTagline } = await import("./giveback");
  const copy = on("Royal Oak")
    .map((item) => item.body)
    .join(" ");
  expect(copy).not.toContain("coming soon");
  expect(copy).toContain("the business also pledges a gift to a shelter");
  expect(pledgeTagline).toBe("Every offer carries a shelter pledge");
  vi.unstubAllEnvs();
  vi.resetModules();
});
