import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import type { BookOffer } from "../../lib/sheltercard-book";
import { OfferCoupon } from "./OfferCoupon";

const offer: BookOffer = {
  offer_id: "offer-1",
  market_side: "pets",
  organization_id: "business-1",
  business_name: "Example Grooming",
  title: "Bath discount",
  summary: null,
  scope_item_names: [],
  standard_benefit: null,
  certified_benefit: { kind: "percent_off", percent_bps: 1500 },
  ends_at: null,
  published_at: null,
  per_guardian_limit: null,
  per_pet_limit: null,
  reward_form: "certified_only",
};

const render = (next: BookOffer) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <OfferCoupon offer={next} />
    </MemoryRouter>,
  );

it("reads a certified-only discount as for verified shelter pets only", () => {
  const markup = render(offer);
  expect(markup).toContain("15% off");
  expect(markup).toContain("Certified shelter pets only");
  expect(markup).not.toContain("Everyone else");
});

it("keeps the everyone-else line on a smaller-reward offer", () => {
  const markup = render({
    ...offer,
    reward_form: "greater_value",
    standard_benefit: { kind: "percent_off", percent_bps: 500 },
  });
  expect(markup).toContain("Everyone else: 5% off");
  expect(markup).not.toContain("shelter pets only");
});
