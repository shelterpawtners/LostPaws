import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FieldHelp } from "./FieldHelp";

it("exposes a named toggle with aria-expanded wired to hidden help text", () => {
  const markup = renderToStaticMarkup(
    <FieldHelp field="business hours">Help text</FieldHelp>,
  );
  expect(markup).toContain('aria-label="Help with business hours"');
  expect(markup).toContain('aria-expanded="false"');
  const controls = /aria-controls="([^"]+)"/.exec(markup)?.[1];
  expect(controls).toBeTruthy();
  expect(markup).toContain(`<p id="${controls}" hidden="">Help text</p>`);
});
