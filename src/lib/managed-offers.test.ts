import { describe, expect, it } from "vitest";
import {
  canConvertOffer,
  isOfferSideColumnMissing,
  type ManagedOffer,
} from "./managed-offers";
import { structuredClaimError } from "./structured-claim";

const legacy: ManagedOffer = {
  id: "offer-id",
  title: "Existing offer",
  status: "active",
  classification: "partner_published",
  image_path: null,
  current_version_id: "version-id",
  side: null,
  versions: [
    {
      id: "version-id",
      title: "Existing offer",
      status: "published",
      version_number: 1,
      ends_at: null,
    },
  ],
};

describe("structured offer migration", () => {
  it("only offers conversion for a surviving legacy business offer with a convertible version", () => {
    expect(canConvertOffer(legacy)).toBe(true);
    expect(canConvertOffer({ ...legacy, side: "pets" })).toBe(false);
    expect(
      canConvertOffer({ ...legacy, classification: "public_program" }),
    ).toBe(false);
    expect(canConvertOffer({ ...legacy, status: "expired" })).toBe(false);
    expect(canConvertOffer({ ...legacy, current_version_id: null })).toBe(
      false,
    );
    expect(
      canConvertOffer(
        {
          ...legacy,
          versions: [
            { ...legacy.versions[0], ends_at: "2026-12-01T00:00:00Z" },
          ],
        },
        Date.parse("2026-12-05T00:00:00Z"),
      ),
    ).toBe(false);
  });

  it("uses the temporary binding only when the new column is absent", () => {
    expect(
      isOfferSideColumnMissing({
        code: "42703",
        message: "column offers.market_side does not exist",
      }),
    ).toBe(true);
    expect(
      isOfferSideColumnMissing({
        code: "42501",
        message: "market_side access refused",
      }),
    ).toBe(false);
    expect(
      isOfferSideColumnMissing({
        code: "42703",
        message: "column offers.title does not exist",
      }),
    ).toBe(false);
  });
});

it("keeps certified, per-pet and inventory claim refusals distinct", () => {
  expect(structuredClaimError("Certified claims open later")).toMatch(
    /Certified shelter pet/,
  );
  expect(structuredClaimError("Per-pet claim limit reached")).toMatch(
    /This pet/,
  );
  expect(
    structuredClaimError("Offer inventory is no longer available"),
  ).toMatch(/availability limit/);
});
