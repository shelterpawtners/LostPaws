import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessIdentity } from "./BusinessIdentity";

vi.mock("../../lib/business-logo", () => ({
  businessLogoUrl: (path?: string | null) =>
    path ? `https://assets.example.test/${path}` : "",
}));

describe("BusinessIdentity", () => {
  it("links the business name to its public profile and keeps the logo decorative", () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <BusinessIdentity
          name="Oak Trail Grooming"
          organizationId="business-1"
          logoPath="business-1/logo.png"
        />
      </MemoryRouter>,
    );

    expect(markup).toMatch(
      /<a\b[^>]*href="\/partners\/business-1"[^>]*>Oak Trail Grooming<\/a>/,
    );
    const decorativeLogo = markup.match(
      /<span\b[^>]*aria-hidden="true"[^>]*>(<img\b[^>]*>)<\/span>/,
    )?.[1];
    expect(decorativeLogo).toContain('alt=""');
    expect(decorativeLogo).toContain(
      'src="https://assets.example.test/business-1/logo.png"',
    );
  });

  it("renders the profile heading and detail alongside fallback initials", () => {
    const markup = renderToStaticMarkup(
      <BusinessIdentity
        as="h1"
        name="Oak Trail Grooming"
        detail="Royal Oak, Michigan"
        logoPath={null}
      />,
    );

    expect(markup).toMatch(/<h1\b[^>]*>.*Oak Trail Grooming.*<\/h1>/);
    expect(markup).toContain("Royal Oak, Michigan");
    expect(markup).toMatch(/<span\b[^>]*aria-hidden="true"[^>]*>OT<\/span>/);
    expect(markup).not.toMatch(/<(a|img)\b/);
  });
});
