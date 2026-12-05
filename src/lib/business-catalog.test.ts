import { describe, expect, it } from "vitest";
import {
  catalogFailure,
  catalogPermissions,
  sortCatalogGroups,
  sortCatalogItems,
  type CatalogGroup,
  type CatalogItem,
} from "./business-catalog";

describe("business catalog", () => {
  it.each([
    ["owner", false, true, true],
    ["administrator", false, true, true],
    ["publisher", false, false, true],
    ["member", false, false, false],
    ["member", true, true, true],
  ])(
    "shows actions allowed for %s (platform admin %s)",
    (role, admin, canActivateSide, canEditCatalog) => {
      expect(catalogPermissions(role, admin)).toEqual({
        canActivateSide,
        canEditCatalog,
      });
    },
  );

  it("orders groups by saved position, then name, without mutating the source", () => {
    const group = (
      id: string,
      name: string,
      position: number,
    ): CatalogGroup => ({
      id,
      name,
      sort_order: position,
      status: "active",
      market_side: "pets",
      revision: 1,
      taxonomy_category_id: null,
    });
    const groups = [
      group("1", "Walking", 20),
      group("2", "Feeding", 20),
      group("3", "Water", 10),
    ];
    expect(sortCatalogGroups(groups).map(({ id }) => id)).toEqual([
      "3",
      "2",
      "1",
    ]);
    expect(groups[0].id).toBe("1");
  });

  it("orders items deterministically when names match", () => {
    const item = (id: string): CatalogItem => ({
      id,
      display_name: "Grooming",
      market_side: "pets",
      item_group_id: null,
      kind: "service",
      revision: 1,
      status: "draft",
      taxonomy_category_id: null,
    });
    expect(
      sortCatalogItems([item("b"), item("a")]).map(({ id }) => id),
    ).toEqual(["a", "b"]);
  });

  it.each(["40001", "42501", "23503", "23514", "22023"])(
    "handles %s without rendering server internals",
    (code) => {
      const result = catalogFailure({ code, message: "internal details" });
      expect(result.stale).toBe(code === "40001");
      expect(result.message).not.toMatch(/internal details|couldn’t confirm/);
    },
  );
});
