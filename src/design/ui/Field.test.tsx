import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Field } from "./Field";

it("puts the help toggle in the label row with aria wiring", () => {
  const markup = renderToStaticMarkup(
    <Field label="Terms" helpToggle={{ field: "terms", children: "Why" }}>
      <textarea />
    </Field>,
  );
  const row = /<div class="sp-field__labelRow">(.*?)<\/div>/.exec(markup)?.[1];
  expect(row).toContain("<label");
  expect(row).toContain('aria-label="Help with terms"');
  expect(row).toContain('aria-expanded="false"');
  const id = /aria-controls="([^"]+)"/.exec(markup)?.[1];
  expect(markup).toContain(`id="${id}" hidden=""`);
});
