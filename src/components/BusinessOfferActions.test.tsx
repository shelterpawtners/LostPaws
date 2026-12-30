import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import type { ManagedOffer } from "../lib/managed-offers";
import { BusinessOfferActions } from "./BusinessOfferActions";

vi.mock("../lib/supabase", () => ({ supabase: null }));

const publishedOffer: ManagedOffer = {
  id: "offer-1",
  title: "Grooming offer",
  status: "active",
  image_path: null,
  current_version_id: "version-1",
  side: "pets",
  versions: [
    {
      id: "version-1",
      title: "Bath and brush",
      version_number: 1,
      status: "published",
      ends_at: null,
    },
  ],
};

function renderCard(
  overrides: Partial<ComponentProps<typeof BusinessOfferActions>> = {},
) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <BusinessOfferActions
        offer={publishedOffer}
        organizationId="business-1"
        businessName="Example Grooming"
        activeSides={["pets"]}
        canWrite
        busy={false}
        open={vi.fn()}
        revise={vi.fn()}
        changeStatus={vi.fn()}
        {...overrides}
      />
    </MemoryRouter>,
  );
}

describe("BusinessOfferActions", () => {
  it("keeps a single main action before the disclosure for each live offer", () => {
    const [main, details] = renderCard().split("aria-expanded=");
    expect(main).toContain(">Edit offer</button>");
    expect(main).toContain("No expiration");
    expect(main).not.toContain("Live version");
    expect(details).toContain("Live version 1");
    expect(details).toContain('aria-label="View offer Bath and brush"');
    expect(details).toContain("Duplicate as draft");
    const [readOnly] = renderCard({ canWrite: false }).split("aria-expanded=");
    expect(readOnly).toContain('aria-label="View offer Bath and brush"');
  });

  it("shows what was claimed, used and left, also while paused", () => {
    const markup = renderCard({
      offer: {
        ...publishedOffer,
        status: "suspended",
        counts: { claimed: 12, redeemed: 5, remaining: 15 },
        versions: [{ ...publishedOffer.versions[0]!, availability_limit: 20 }],
      },
    });
    expect(markup).toContain("12 claimed");
    expect(markup).toContain("5 used");
    expect(markup).toContain("15 of 20 left");
    expect(markup).toContain('href="/redeem#claimed-offers"');
    expect(renderCard()).not.toContain("claimed");
  });

  it("provides separate, initially closed confirmation dialogs for pause and end", () => {
    const markup = renderCard();

    expect(markup).toMatch(
      /<button\b[^>]*aria-haspopup="dialog"[^>]*>Pause offer<\/button>/,
    );
    expect(markup).toMatch(
      /<button\b[^>]*aria-haspopup="dialog"[^>]*>End offer<\/button>/,
    );
    expect(markup).toMatch(
      /<dialog\b(?![^>]*\bopen=)[^>]*aria-label="Confirm pausing Bath and brush"[^>]*>/,
    );
    expect(markup).toMatch(
      /<dialog\b(?![^>]*\bopen=)[^>]*aria-label="Confirm ending Bath and brush"[^>]*>/,
    );
  });

  it("keeps a published offer visible alongside its unpublished revision", () => {
    const markup = renderCard({
      offer: {
        ...publishedOffer,
        versions: [
          ...publishedOffer.versions,
          {
            id: "version-2",
            title: "Bath, brush and nail trim",
            version_number: 2,
            status: "draft",
            ends_at: null,
          },
        ],
      },
    });

    expect(markup).toContain("<h3>Bath and brush</h3>");
    expect(markup).toContain("Live version 1");
    // One copy on the offer row for phones, one in Details for wider screens;
    // structured-offer.css shows exactly one of them.
    const [main, details] = markup.split("aria-expanded=");
    expect(main).toContain("managedOfferUnpublishedPhone");
    expect(main).toContain("Unpublished changes");
    expect(details).toContain("managedOfferUnpublishedWide");
    expect(markup.match(/Unpublished changes/g)).toHaveLength(2);
    expect(renderCard()).not.toContain("Unpublished changes");
    expect(markup).toContain(
      'aria-label="Edit draft Bath, brush and nail trim"',
    );
    expect(markup).toContain('aria-label="View offer Bath and brush"');
    expect(markup).not.toContain(">Edit offer</button>");
  });

  it("offers a read-only draft preview without showing write controls", () => {
    const markup = renderCard({
      canWrite: false,
      offer: {
        ...publishedOffer,
        status: "draft",
        current_version_id: "version-2",
        versions: [
          {
            id: "version-2",
            title: "Bath, brush and nail trim",
            version_number: 1,
            status: "draft",
            ends_at: null,
          },
        ],
      },
    });

    expect(markup).toContain(
      'aria-label="Preview draft Bath, brush and nail trim"',
    );
    expect(markup).not.toContain("Edit draft");
    expect(markup).not.toContain("Duplicate as draft");
    expect(markup).not.toContain("End offer");
    expect(markup).not.toContain("Cover photo");
  });

  it("disables resuming a paused offer when its market is inactive", () => {
    const offer: ManagedOffer = { ...publishedOffer, status: "suspended" };

    expect(renderCard({ offer, activeSides: ["pets"] })).toMatch(
      /<button\b(?![^>]*\bdisabled=)[^>]*>Resume offer<\/button>/,
    );
    const markup = renderCard({ offer, activeSides: ["people"] });

    expect(markup).toMatch(
      /<button\b[^>]*\bdisabled=""[^>]*>Resume offer<\/button>/,
    );
    expect(markup).toContain('aria-label="View offer Bath and brush"');
    expect(markup).not.toContain("Duplicate as draft");
  });

  it("says who a certified-only offer is for, its limits and what is left", () => {
    const markup = renderCard({
      offer: {
        ...publishedOffer,
        counts: { claimed: 11, redeemed: 8, remaining: 12 },
        versions: [
          {
            ...publishedOffer.versions[0],
            reward_form: "certified_only",
            per_user_limit: 2,
            per_pet_limit: 1,
            availability_limit: 20,
          },
        ],
      },
    });

    expect(markup).toContain("Certified shelter pets only");
    expect(markup).toContain("Limit per Guardian: 2");
    expect(markup).toContain("Limit per pet: 1");
    expect(markup).toContain("12 of 20 left");
  });

  it("counts a per-pet limit per Guardian on a People offer", () => {
    const markup = renderCard({
      offer: {
        ...publishedOffer,
        side: "people",
        versions: [
          {
            ...publishedOffer.versions[0],
            reward_form: "greater_value",
            per_pet_limit: 1,
            availability_limit: 20,
          },
        ],
      },
    });

    expect(markup).not.toContain("shelter pets only");
    expect(markup).toContain("Limit per Guardian: 1");
    expect(markup).not.toContain("Limit per pet");
    expect(markup).toContain("Total limit: 20");
  });
});
