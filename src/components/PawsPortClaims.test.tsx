import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { PawsPortClaims } from "./PawsPortClaims";
import { useLifecycleRead } from "./passport-lifecycle/useLifecycleRead";

vi.mock("../lib/supabase", () => ({ supabase: null }));
vi.mock("./passport-lifecycle/useLifecycleRead", () => ({
  useLifecycleRead: vi.fn(),
}));

const read = vi.mocked(useLifecycleRead);
const ready = { loading: false, failed: false, reload: vi.fn() };
const summary = { ...ready, data: { pet: 1, household: 0 } };
const emptyHistory = { ...ready, data: [] };
const claimedAt = "2026-12-01T12:00:00Z";

beforeEach(() => read.mockReset());

it("shows the pet's redeemed offer with its claim-time terms", () => {
  read
    .mockReturnValueOnce(summary)
    .mockReturnValueOnce({
      ...ready,
      data: [
        {
          claim_id: "redeemed-pet-offer",
          display_state: "redeemed",
          offer_title: "Wellness exam",
          business_name: "Neighborhood Vet",
          benefit: { kind: "percent_off", percent_bps: 1500 },
          tier_applied: "certified",
          claimed_at: claimedAt,
          redeemed_at: "2026-12-03T12:00:00Z",
          marked_by_business: true,
          pet_name: "Maple",
          scope_item_names: ["Annual exam"],
          claimed_item_name: "Annual exam",
          offer_open_ended: true,
          offer_terms: "One exam per pet.",
          redemption_instructions: "Show the claim at check-in.",
        },
      ],
    })
    .mockReturnValueOnce(emptyHistory);

  const markup = renderToStaticMarkup(
    <PawsPortClaims petId="maple" petName="Maple" />,
  );

  expect(markup).toContain(
    "1 redeemed for Maple · 0 redeemed for your household",
  );
  expect(markup).toMatch(/<h4>Redeemed offers<\/h4>.*Wellness exam/);
  expect(markup).toContain("Neighborhood Vet");
  expect(markup).toContain("15% off · Certified tier");
  expect(markup).toContain("<summary>As claimed</summary>");
  expect(markup).toContain("<dt>Claimed item</dt><dd>Annual exam</dd>");
  expect(markup).toContain("<dt>Offer ends</dt><dd>No expiration</dd>");
  expect(markup).toContain("<dt>Merchant terms</dt><dd>One exam per pet.</dd>");
  expect(markup).toContain("Show the claim at check-in.");
  expect(markup).toContain("marked this used without your code.");
  expect(markup).toContain('href="/support?topic=offer-use"');
});

it("shows an active household claim separately from redeemed offers", () => {
  read
    .mockReturnValueOnce({ ...ready, data: { pet: 0, household: 0 } })
    .mockReturnValueOnce(emptyHistory)
    .mockReturnValueOnce({
      ...ready,
      data: [
        {
          claim_id: "active-household-offer",
          display_state: "claimed",
          offer_title: "Coffee reward",
          business_name: "Neighborhood Cafe",
          tier_applied: "standard",
          claimed_at: claimedAt,
          available_until: "2026-12-20T12:00:00Z",
        },
      ],
    });

  const markup = renderToStaticMarkup(
    <PawsPortClaims petId="maple" petName="Maple" />,
  );
  const [petOffers, householdOffers] = markup.split(
    'aria-label="Household offers"',
  );

  expect(petOffers).toContain("No other claims yet.");
  expect(petOffers).not.toContain("Coffee reward");
  expect(householdOffers).toMatch(/<h4>Claim history<\/h4>.*Coffee reward/);
  expect(householdOffers).toContain("Standard tier");
  expect(householdOffers).toContain("Available until");
  expect(householdOffers).toContain("Show my code</button>");
  expect(petOffers).not.toContain("Show my code");
  expect(householdOffers).toContain("No redemptions yet.");
});

it("keeps pet history available when household history fails to load", () => {
  read
    .mockReturnValueOnce(summary)
    .mockReturnValueOnce(emptyHistory)
    .mockReturnValueOnce({ ...ready, failed: true, data: undefined });

  const markup = renderToStaticMarkup(
    <PawsPortClaims petId="maple" petName="Maple" />,
  );

  expect(markup).toContain("No other claims yet.");
  expect(markup).toContain(
    '<p role="status">Could not load household offers.</p>',
  );
  expect(markup).toContain("Retry household offers</button>");
});
