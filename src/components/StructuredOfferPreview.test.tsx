import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DraftPreview } from "../lib/structured-offer";
import { StructuredOfferPreview } from "./StructuredOfferPreview";

const draft: DraftPreview = {
  ready: false,
  issues: ["merchant_terms_not_acknowledged"],
  offer: {
    offer_id: "offer-1",
    offer_version_id: "version-1",
    version_number: 1,
    organization_id: "business-1",
    business_name: "Example Grooming",
    market_side: "pets",
    title: "Bath and brush discount",
    summary: null,
    details: null,
    terms: "Appointment required",
    redemption_instructions: "Show the offer at checkout",
    disclosure: null,
    destination_url: null,
    event_title: null,
    image_path: null,
    applicability: ["all_organization_locations"],
    starts_at: null,
    ends_at: null,
    open_ended: true,
    published_at: null,
    scope_kind: "items",
    scope_group_name: null,
    scope_item_names: ["Bath and brush"],
    reward_form: "certified_only",
    standard_benefit: null,
    certified_benefit: {
      kind: "percent_off",
      percent_bps: 1500,
      amount_minor: null,
      currency_code: null,
      buy_quantity: null,
      reward_quantity: null,
      get_discount_bps: null,
      free_item_label: null,
    },
    per_guardian_limit: null,
    per_pet_limit: 1,
    availability_limit: null,
  },
};

describe("StructuredOfferPreview", () => {
  it("shows the Certified benefit, item scope and configured claim limit", () => {
    const markup = renderToStaticMarkup(
      <StructuredOfferPreview preview={draft} />,
    );

    expect(markup).toContain("15% off");
    expect(markup).toContain("For Guardians with a verified shelter adoption");
    expect(markup).not.toContain("General eligibility");
    expect(markup).toContain("<dd>Bath and brush</dd>");
    expect(markup).toContain("<dd>No expiration</dd>");
    expect(markup).toContain("<li>Claims per pet 1</li>");
    expect(markup).not.toContain("Claims per Guardian");
    expect(markup).not.toContain("Total claims available");
  });

  it("leaves merchant acknowledgement to the publish control", () => {
    const markup = renderToStaticMarkup(
      <StructuredOfferPreview preview={draft} />,
    );

    expect(markup).toContain("Appointment required");
    expect(markup).not.toContain("Before you can publish");
    expect(markup).not.toContain("Confirm the merchant terms");
  });

  it("shows actionable blockers only when issue display is enabled", () => {
    const incomplete = {
      ...draft,
      issues: [...draft.issues, "end_choice_missing"],
      offer: { ...draft.offer, open_ended: false },
    };

    const editor = renderToStaticMarkup(
      <StructuredOfferPreview preview={incomplete} />,
    );
    const review = renderToStaticMarkup(
      <StructuredOfferPreview preview={incomplete} showIssues={false} />,
    );

    expect(editor).toContain("Before you can publish");
    expect(editor).toContain("<li>Choose an end date or No expiration.</li>");
    expect(editor).not.toContain("Confirm the merchant terms");
    expect(review).not.toContain("Before you can publish");
    expect(review).toContain("<dd>Choose an end date or No expiration</dd>");
  });
});
