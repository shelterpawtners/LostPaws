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
import { ActionButton } from "../../components/ActionButton";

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

  it("keeps the control labelled when a field has a trailing toggle", () => {
    const markup = renderToStaticMarkup(
      <Field
        label="Password"
        trailing={<button type="button" aria-label="Show password" />}
      >
        <input id="pw" type="password" />
      </Field>,
    );
    expect(markup).toContain('for="pw"');
    expect(markup).toContain(
      '<span class="sp-field__group"><input id="pw" type="password" class="sp-field__control"/><button type="button" aria-label="Show password"></button></span>',
    );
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

  it("carries the R4 button meaning in semantic variants", () => {
    const markup = renderToStaticMarkup(
      <>
        <Button variant="save">Save</Button>
        <Button variant="cancel">Cancel</Button>
        <Button variant="publish">Publish</Button>
        <Button variant="neutral">Back</Button>
      </>,
    );
    // ✓ and ✕ icons make save and cancel readable without colour.
    expect(markup).toMatch(
      /class="sp-btn sp-btn--save" type="button"><svg[^>]*lucide-check[^>]*aria-hidden="true"/,
    );
    expect(markup).toMatch(
      /class="sp-btn sp-btn--cancel" type="button"><svg[^>]*lucide-x[^>]*aria-hidden="true"/,
    );
    expect(markup).toContain(
      '<button class="sp-btn sp-btn--publish" type="button">Publish</button>',
    );
    expect(markup).toContain(
      '<button class="sp-btn sp-btn--secondary" type="button">Back</button>',
    );
  });

  it("keeps the retiring ActionButton on the one Button", () => {
    const markup = renderToStaticMarkup(
      <ActionButton type="submit">Calculate</ActionButton>,
    );
    expect(markup).toContain(
      '<button class="sp-btn sp-btn--secondary" type="submit" data-action-variant="neutral">Calculate</button>',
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
    expect(
      renderToStaticMarkup(<Badge tone="special">Adoption anniversary</Badge>),
    ).toContain("sp-badge sp-badge--special");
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
