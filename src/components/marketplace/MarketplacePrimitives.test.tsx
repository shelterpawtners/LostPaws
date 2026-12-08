import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { StepProgress } from "./MarketplacePrimitives";

it("exposes an accessible name and native value for step progress", () => {
  const markup = renderToStaticMarkup(
    <StepProgress current={2} total={4} label="Your business" />,
  );
  expect(markup).toContain('aria-label="Step 2 of 4: Your business"');
  expect(markup).toContain('value="2"');
  expect(markup).toContain('max="4"');
});
