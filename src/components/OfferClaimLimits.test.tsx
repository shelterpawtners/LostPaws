import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OfferClaimLimits } from "./OfferClaimLimits";

it("omits the claim limits section when an offer has no configured limits", () => {
  const markup = renderToStaticMarkup(
    <OfferClaimLimits
      headingLevel={2}
      limits={{
        per_guardian_limit: null,
        per_pet_limit: null,
        availability_limit: null,
      }}
    />,
  );

  expect(markup).toBe("");
});

it.each([2, 4] as const)(
  "shows only configured claim limits under an h%i heading",
  (headingLevel) => {
    const markup = renderToStaticMarkup(
      <OfferClaimLimits
        headingLevel={headingLevel}
        limits={{
          per_guardian_limit: 2,
          per_pet_limit: null,
          availability_limit: 8,
        }}
      />,
    );

    expect(markup).toContain('aria-label="Claim limits"');
    expect(markup).toContain(
      `<h${headingLevel}>Claim limits</h${headingLevel}>`,
    );
    expect(markup).toContain("<li>Claims per Guardian 2</li>");
    expect(markup).toContain("<li>Total claims available 8</li>");
    expect(markup).not.toContain("Claims per pet");
  },
);

it("shows a one-claim limit for each pet", () => {
  const markup = renderToStaticMarkup(
    <OfferClaimLimits
      headingLevel={2}
      limits={{
        per_guardian_limit: null,
        per_pet_limit: 1,
        availability_limit: null,
      }}
    />,
  );

  expect(markup).toContain("<li>Claims per pet 1</li>");
  expect(markup).not.toContain("Claims per Guardian");
  expect(markup).not.toContain("Total claims available");
});
