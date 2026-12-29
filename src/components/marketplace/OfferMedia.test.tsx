import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/offer-media", () => ({
  mediaPublicUrl: (path: string | null) =>
    path ? "https://media.invalid/" + path : "",
}));

const { OfferMedia } = await import("./OfferMedia");

describe("OfferMedia", () => {
  it("shows the uploaded photo, described by the business name, with a logo plate", () => {
    const markup = renderToStaticMarkup(
      <OfferMedia
        name="Juniper Wash Co"
        photoPath="org/offer/cover.jpg"
        side="pets"
      />,
    );
    expect(markup).toContain('src="https://media.invalid/org/offer/cover.jpg"');
    expect(markup).toContain('alt="Offer photo from Juniper Wash Co"');
    expect(markup).toContain("offerMediaPhoto");
    expect(markup).toContain('aria-hidden="true">JW</span>');
  });

  it("falls back to the initials on the market side when there is no photo", () => {
    const markup = renderToStaticMarkup(
      <OfferMedia name="Juniper Wash Co" side="people" />,
    );
    expect(markup).toContain("offerMediaFallback");
    expect(markup).toContain('data-side="people"');
    expect(markup).not.toContain("<img");
    expect(markup).toContain(">JW</span>");
  });
});
