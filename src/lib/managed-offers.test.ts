import { expect, it } from "vitest";
import { currentOfferVersion, type ManagedOffer } from "./managed-offers";
import { structuredClaimError } from "./structured-claim";

it("reads the current published version while a replacement is a draft", () => {
  const published: ManagedOffer["versions"][number] = {
    id: "published-version",
    title: "Live offer",
    status: "published",
    version_number: 1,
    ends_at: null,
  };
  const replacement = {
    ...published,
    id: "replacement",
    version_number: 2,
    status: "draft" as const,
  };
  const offer: ManagedOffer = {
    id: "offer-id",
    title: published.title,
    status: "active",
    image_path: null,
    current_version_id: published.id,
    side: "pets",
    versions: [replacement, published],
  };
  expect(currentOfferVersion(offer)).toEqual(published);
  expect(
    currentOfferVersion({ ...offer, current_version_id: null }),
  ).toBeUndefined();
});

it("keeps certified, per-pet and inventory claim refusals distinct", () => {
  expect(
    structuredClaimError(
      "This offer is for adopted shelter pets",
      "certified_only",
    ),
  ).toMatch(/verified shelter adoption/);
  expect(
    structuredClaimError(
      "Choose your adopted pet to claim this offer",
      "pet_required",
    ),
  ).toMatch(/verified shelter adoption/);
  expect(structuredClaimError("Per-pet claim limit reached")).toMatch(
    /This pet/,
  );
  expect(
    structuredClaimError("Offer inventory is no longer available"),
  ).toMatch(/availability limit/);
});
