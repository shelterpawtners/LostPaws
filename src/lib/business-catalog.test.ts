import { describe, expect, it } from "vitest";
import {
  catalogFailure,
  catalogPermissions,
  moveCatalogItem,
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

  it("orders items by saved position, then name and id", () => {
    const item = (
      id: string,
      sort_order = 1,
      display_name = "Grooming",
    ): CatalogItem => ({
      id,
      display_name,
      sort_order,
      market_side: "pets",
      item_group_id: null,
      kind: "service",
      revision: 1,
      status: "draft",
      taxonomy_category_id: null,
    });
    expect(
      sortCatalogItems([
        item("b"),
        item("a"),
        item("first", 0, "Zoo"),
        item("second", 1, "Bath"),
      ]).map(({ id }) => id),
    ).toEqual(["first", "second", "a", "b"]);
  });

  it("moves one item within the supplied list and preserves its input", () => {
    const ids = ["one", "two", "three"];
    expect(moveCatalogItem(ids, "two", -1)).toEqual(["two", "one", "three"]);
    expect(moveCatalogItem(ids, "two", 1)).toEqual(["one", "three", "two"]);
    expect(moveCatalogItem(ids, "one", -1)).toBeNull();
    expect(moveCatalogItem(ids, "other", 1)).toBeNull();
    expect(
      moveCatalogItem(
        Array.from({ length: 1001 }, (_, index) => String(index)),
        "1",
        1,
      ),
    ).toBeNull();
    expect(ids).toEqual(["one", "two", "three"]);
    expect(catalogFailure({ code: "40001" }, true)).toEqual({
      stale: true,
      message: expect.stringContaining("item list changed"),
    });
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
