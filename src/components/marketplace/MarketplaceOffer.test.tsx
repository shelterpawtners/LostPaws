import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { PublicStructuredOffer } from "../../lib/marketplace-offers";
import { MarketplaceOfferCard } from "./MarketplaceOffer";

const offer: PublicStructuredOffer = {
  offer_id: "offer-1",
  offer_version_id: "version-1",
  version_number: 1,
  organization_id: "business-1",
  business_name: "Example Grooming",
  business_logo_path: null,
  market_side: "pets",
  title: "Grooming discount",
  summary: "Save on a bath and brush.",
  details: null,
  terms: "Appointment required.",
  redemption_instructions: null,
  disclosure: null,
  destination_url: null,
  event_id: null,
  event_title: null,
  image_path: null,
  applicability: ["all_organization_locations"],
  starts_at: null,
  ends_at: null,
  open_ended: true,
  published_at: "2026-12-01T12:00:00Z",
  scope_kind: "items",
  scope_group_name: null,
  scope_item_names: ["Bath and brush"],
  reward_form: "greater_value",
  standard_benefit: { kind: "percent_off", percent_bps: 1000 },
  certified_benefit: { kind: "percent_off", percent_bps: 2000 },
  per_guardian_limit: null,
  per_pet_limit: null,
  availability_limit: null,
  remaining_quantity: null,
};

function renderCard(overrides: Partial<PublicStructuredOffer> = {}) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <MarketplaceOfferCard offer={{ ...offer, ...overrides }} />
    </MemoryRouter>,
  );
}

describe("MarketplaceOfferCard", () => {
  it("pairs each benefit with its eligibility and shows the offer scope and terms", () => {
    const markup = renderCard();

    expect(markup).toContain('href="/offers/structured/offer-1"');
    expect(markup).toContain("<dt>Standard benefit</dt><dd>10% off</dd>");
    expect(markup).toContain(
      "<dt>Certified shelter pet benefit</dt><dd>20% off</dd>",
    );
    expect(markup).toContain("Applies to Bath and brush");
    expect(markup).toContain("No expiration");
    expect(markup).toContain("All business locations");
    expect(markup).toContain("View offer");
    expect(markup).toContain("Appointment required.");
  });

  it("shows only the Certified benefit for an exclusive offer", () => {
    const markup = renderCard({
      applicability: ["online"],
      reward_form: "certified_only",
      standard_benefit: null,
    });

    expect(markup).toContain(
      "<dt>Certified shelter pets only</dt><dd>20% off</dd>",
    );
    expect(markup).not.toContain("Standard benefit");
    expect(markup).toContain("Online");
    expect(markup).not.toContain("All business locations");
    expect(markup).not.toContain("Value unavailable");
  });

  it("links a named event and shows the offer window with machine-readable dates", () => {
    const startsAt = "2026-12-12T12:00:00Z";
    const endsAt = "2026-12-20T12:00:00Z";
    const markup = renderCard({
      event_id: "event-1",
      event_title: "Winter pet fair",
      starts_at: startsAt,
      ends_at: endsAt,
      open_ended: false,
    });

    expect(markup).toMatch(
      /<a\b[^>]*href="\/events\/event-1"[^>]*>Winter pet fair<\/a>/,
    );
    expect(markup).toContain(`Starts <time dateTime="${startsAt}">`);
    expect(markup).toContain(`Ends <time dateTime="${endsAt}">`);
    expect(markup).not.toContain("No expiration");
  });
});
