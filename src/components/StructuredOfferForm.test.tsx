import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CatalogItem } from "../lib/business-catalog";
import {
  StructuredOfferForm,
  problemField,
  type ExistingOfferDraft,
} from "./StructuredOfferForm";

const selectedItem: CatalogItem = {
  id: "bath",
  market_side: "pets",
  display_name: "Dog bath",
  item_group_id: null,
  kind: "service",
  revision: 1,
  sort_order: 0,
  status: "active",
  taxonomy_category_id: null,
};

function renderForm(initial?: ExistingOfferDraft) {
  return renderToStaticMarkup(
    <StructuredOfferForm
      organizationId="business-1"
      catalog={{
        sides: [],
        groups: [],
        items: [
          selectedItem,
          { ...selectedItem, id: "brush", display_name: "Dog brushing" },
          {
            ...selectedItem,
            id: "trim",
            display_name: "Archived dog trim",
            status: "archived",
          },
          {
            ...selectedItem,
            id: "haircut",
            display_name: "Salon haircut",
            market_side: "people",
          },
        ],
      }}
      sides={["pets", "people"]}
      initial={initial}
      run={vi.fn()}
      reloadDraft={vi.fn()}
      finish={vi.fn()}
    />,
  );
}

describe("StructuredOfferForm", () => {
  it("starts at step 1 of 6 with side choices, Continue and draft saving", () => {
    const markup = renderForm();

    expect(markup).toContain("Step 1 of 6");
    expect(markup).toMatch(/<input[^>]*type="radio"[^>]*value="pets"/);
    expect(markup).toContain("Pet care and products");
    expect(markup).toContain("Something for the person");
    expect(markup).toMatch(/<button[^>]*>Save draft<\/button>/);
    expect(markup).toMatch(/<button[^>]*type="submit"[^>]*>Continue<\/button>/);
    // Publishing belongs to step 6 only.
    expect(markup).not.toContain("Publish offer");
    expect(markup).not.toMatch(/<button[^>]*>Back<\/button>/);
  });

  it("makes each step a real step: only the current one is shown", () => {
    const markup = renderForm();
    const shown = [
      ...markup.matchAll(
        /<section class="formStep" data-form-step="(\w+)"(?! hidden)/g,
      ),
    ].map((match) => match[1]);
    expect(shown).toEqual(["who"]);
    for (const id of ["reward", "when", "use", "give", "review"])
      expect(markup).toContain(`data-form-step="${id}" hidden=""`);
  });

  it("defaults the claim limit to once per Guardian for a new reward", () => {
    const markup = renderForm();

    expect(markup).toContain("Each Guardian can use it once. Is that right?");
    expect(markup).toMatch(
      /<input(?=[^>]*\bchecked="")(?=[^>]*\bvalue="once")[^>]*\/>/,
    );
    expect(markup).toMatch(
      /<input type="hidden" name="per_guardian_limit" value="1"\/>/,
    );
  });

  it("restores the selected active items within the saved market side", () => {
    const markup = renderForm({
      offer_version_id: "version-1",
      draft_revision: 2,
      side: "pets",
      data: { scope: { kind: "items", item_ids: ["bath", "trim"] } },
    });

    expect(markup).toContain(
      "This reward is for <strong>Pet care and products</strong>",
    );
    expect(markup).not.toMatch(/<input[^>]*type="radio"[^>]*value="people"/);
    expect(markup).toMatch(
      /<input(?=[^>]*\bchecked="")(?=[^>]*\bvalue="bath")[^>]*\/>Dog bath/,
    );
    expect(markup).toMatch(
      /<input(?![^>]*\bchecked="")(?=[^>]*\bvalue="brush")[^>]*\/>Dog brushing/,
    );
    expect(markup).not.toContain("Archived dog trim");
    expect(markup).not.toContain("Salon haircut");
    // A saved draft with no limits was saved as unlimited.
    expect(markup).toMatch(
      /<input(?=[^>]*\bchecked="")(?=[^>]*\bvalue="unlimited")[^>]*\/>/,
    );
  });

  it("names the field a validation message is about", () => {
    expect(problemField("Enter an offer title.")).toBe("title");
    expect(problemField("Enter the merchant terms.")).toBe("terms");
    expect(problemField("The end date must be after the start date.")).toBe(
      "end",
    );
    expect(problemField("Choose what people get.")).toBeUndefined();
    expect(problemField(undefined)).toBeUndefined();
  });
});
