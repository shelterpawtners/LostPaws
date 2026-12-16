import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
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
    <BusinessOfferActions
      offer={publishedOffer}
      organizationId="business-1"
      activeSides={["pets"]}
      canWrite
      busy={false}
      open={vi.fn()}
      revise={vi.fn()}
      changeStatus={vi.fn()}
      {...overrides}
    />,
  );
}

describe("BusinessOfferActions", () => {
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
    expect(markup).toContain("Unpublished changes");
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
});
