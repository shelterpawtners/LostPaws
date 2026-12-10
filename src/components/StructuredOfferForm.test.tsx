import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CatalogItem } from "../lib/business-catalog";
import {
  StructuredOfferForm,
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
  it("offers market selection and draft saving before publishing is available", () => {
    const markup = renderForm();

    expect(markup).toContain("Choose a market side");
    expect(markup).toContain('<option value="pets">Pets</option>');
    expect(markup).toContain('<option value="people">People</option>');
    expect(markup).toMatch(/<button[^>]*>Save draft<\/button>/);
    expect(markup).toMatch(
      /<button[^>]*\bdisabled=""[^>]*>Publish offer<\/button>/,
    );
  });

  it("restores the selected active items within the saved market side", () => {
    const markup = renderForm({
      offer_version_id: "version-1",
      draft_revision: 2,
      side: "pets",
      data: { scope: { kind: "items", item_ids: ["bath", "trim"] } },
    });

    expect(markup).toContain("Market side <strong>Pets</strong>");
    expect(markup).not.toContain("Choose a market side");
    expect(markup).toMatch(
      /<input(?=[^>]*\bchecked="")(?=[^>]*\bvalue="bath")[^>]*\/>Dog bath/,
    );
    expect(markup).toMatch(
      /<input(?![^>]*\bchecked="")(?=[^>]*\bvalue="brush")[^>]*\/>Dog brushing/,
    );
    expect(markup).not.toContain("Archived dog trim");
    expect(markup).not.toContain("Salon haircut");
  });
});
