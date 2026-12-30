import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OfferClaimLimits } from "./OfferClaimLimits";
import { remainingLabel } from "../lib/offer-claim-limits";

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
    expect(markup).toContain("<li>Uses per Guardian 2</li>");
    expect(markup).toContain("<li>Total uses available 8</li>");
    expect(markup).toContain("A claim does not reserve one.");
    expect(markup).not.toContain("Uses per pet");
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

  expect(markup).toContain("<li>Uses per pet 1</li>");
  expect(markup).not.toContain("Uses per Guardian");
  expect(markup).not.toContain("Total uses available");
});

it("shows a per-pet limit on a Human offer as a limit per Guardian", () => {
  const markup = renderToStaticMarkup(
    <OfferClaimLimits
      headingLevel={2}
      side="people"
      limits={{
        per_guardian_limit: 3,
        per_pet_limit: 1,
        availability_limit: null,
      }}
    />,
  );

  expect(markup).toContain("<li>Uses per Guardian 1</li>");
  expect(markup).not.toContain("Uses per pet");
});

it.each([
  [{ remaining_quantity: 3, availability_limit: 20 }, "3 of 20 left"],
  [{ remaining_quantity: 0, availability_limit: 20 }, "All used"],
  [{ remaining_quantity: null, availability_limit: null }, undefined],
  // A server without the count yet shows nothing rather than a guess.
  [{ availability_limit: 20 }, undefined],
])("labels what is left: %j", (offer, label) => {
  expect(remainingLabel(offer)).toBe(label);
});
