import { describe, expect, it } from "vitest";
import {
  bannedUnclaimedWords,
  groupListingProfile,
  profileItemLabel,
  profileSectionHeading,
  type ListingProfileItem,
} from "./directory-listings";

const item = (overrides: Partial<ListingProfileItem>): ListingProfileItem => ({
  section_code: "adopt",
  item_kind: "hours",
  text_value: "By appointment",
  url: null as unknown as string,
  sort_order: 0,
  source_url: "https://source.example/adopt",
  checked_at: "2026-12-11T00:00:00Z",
  ...overrides,
});

describe("groupListingProfile", () => {
  it("returns sections in page order and drops empty ones", () => {
    const sections = groupListingProfile([
      item({
        section_code: "follow",
        item_kind: "facebook",
        text_value: null as unknown as string,
        url: "https://facebook.com/x",
      }),
      item({ item_kind: "fee", text_value: "Cats $57.50", sort_order: 2 }),
      item({ item_kind: "hours", sort_order: 1 }),
    ]);
    expect(sections.map((s) => s.code)).toEqual(["adopt", "follow"]);
    expect(sections[0].items.map((i) => i.item_kind)).toEqual(["hours", "fee"]);
  });

  it("drops unknown kinds, unsafe links and items left with nothing to show", () => {
    const sections = groupListingProfile([
      item({ item_kind: "surprise" }),
      item({
        item_kind: "apply",
        text_value: null as unknown as string,
        url: "javascript:alert(1)",
      }),
      item({ item_kind: "pets", source_url: "http://insecure.example" }),
    ]);
    expect(sections).toEqual([]);
  });

  it("lists each distinct source once with its latest checked date", () => {
    const [adopt] = groupListingProfile([
      item({ checked_at: "2026-12-09T00:00:00Z" }),
      item({ item_kind: "fee", checked_at: "2026-12-11T00:00:00Z" }),
      item({ item_kind: "apply", source_url: "https://source.example/apply" }),
    ]);
    expect(adopt.sources).toEqual([
      {
        url: "https://source.example/adopt",
        checkedAt: "2026-12-11T00:00:00Z",
      },
      {
        url: "https://source.example/apply",
        checkedAt: "2026-12-11T00:00:00Z",
      },
    ]);
  });

  it("keeps every label and heading free of words that imply the organization joined", () => {
    for (const text of [
      ...Object.values(profileItemLabel),
      ...Object.values(profileSectionHeading),
    ])
      expect(text).not.toMatch(bannedUnclaimedWords);
  });
});
