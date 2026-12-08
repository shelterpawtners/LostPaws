import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import {
  Badge,
  BrandLockup,
  Button,
  EmptyState,
  Field,
  LoadingSpinner,
} from ".";
import { businessInitials } from "../../components/marketplace/BusinessIdentity";

describe("design primitives", () => {
  it("wires a field's label, help and error to its control", () => {
    const markup = renderToStaticMarkup(
      <Field label="Email" help="We never share it." error="Enter an email.">
        <input id="email" type="email" />
      </Field>,
    );
    expect(markup).toContain('for="email"');
    expect(markup).toContain('aria-describedby="email-help email-error"');
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain('class="sp-field__control"');
  });

  it("renders a router link, an anchor or a button from one Button API", () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <Button to="/marketplace">Browse</Button>
        <Button href="https://example.org" variant="secondary">
          Site
        </Button>
        <Button>Save</Button>
      </MemoryRouter>,
    );
    expect(markup).toContain('href="/marketplace"');
    expect(markup).toContain(
      'class="sp-btn sp-btn--secondary" href="https://example.org"',
    );
    expect(markup).toContain(
      '<button class="sp-btn sp-btn--primary" type="button">Save</button>',
    );
  });

  it("gives the header lockup one accessible name and no tagline", () => {
    const markup = renderToStaticMarkup(<BrandLockup />);
    expect(markup).toContain('role="img" aria-label="ShelterPawtners"');
    expect(markup).not.toMatch(/Everyone Saves|<text/);
  });

  it("keeps a status region but delays the spinner", () => {
    const markup = renderToStaticMarkup(
      <LoadingSpinner label="Loading offers" />,
    );
    expect(markup).toContain('role="status"');
    expect(markup).not.toContain("sp-anim-07-loader.svg");
  });

  it("renders badges and empty states with words, not colour alone", () => {
    expect(
      renderToStaticMarkup(<Badge tone="success">Verified</Badge>),
    ).toContain("sp-badge sp-badge--success");
    const empty = renderToStaticMarkup(
      <EmptyState title="Nothing here" headingLevel={1}>
        Check back later.
      </EmptyState>,
    );
    expect(empty).toContain('<h1 class="sp-empty__title">Nothing here</h1>');
  });

  it("derives at most two initials for the business logo fallback", () => {
    expect(businessInitials("Offer test business")).toBe("OT");
    expect(businessInitials("Paws & Claws, LLC")).toBe("PC");
    expect(businessInitials("  ")).toBe("?");
  });
});
