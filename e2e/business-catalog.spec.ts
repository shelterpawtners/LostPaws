import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type {
  CatalogGroup,
  CatalogItem,
  CatalogReorderArgs,
  CatalogRpcArgs,
  OrganizationMarketSide,
} from "../src/lib/business-catalog";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

const catalogPath = "/business/catalog";
const business = {
  id: "11000000-0000-4000-8000-000000000311",
  public_name: "Fern Pet Care",
  organization_type: "pet_business",
  status: "active",
};
const groupId = "12000000-0000-4000-8000-000000000311";
const createdGroupId = "13000000-0000-4000-8000-000000000311";
const itemId = "14000000-0000-4000-8000-000000000311";
const categoryId = "15000000-0000-4000-8000-000000000311";
const orderedItems = {
  draft: "14000000-0000-4000-8000-000000000312",
  active: "14000000-0000-4000-8000-000000000313",
  retired: "14000000-0000-4000-8000-000000000314",
  ungroupedFirst: "14000000-0000-4000-8000-000000000315",
  ungroupedSecond: "14000000-0000-4000-8000-000000000316",
};

function savedItem(
  id: string,
  name: string,
  sort_order: number,
  status: CatalogItem["status"],
  group: string | null,
): CatalogItem {
  return {
    id,
    display_name: name,
    sort_order,
    status,
    item_group_id: group,
    market_side: "pets",
    kind: "product",
    revision: 7,
    taxonomy_category_id: null,
  };
}

async function installCatalog(
  page: Page,
  {
    role = "owner",
    active = false,
    refuseEdit = false,
    refuseActivation = false,
    orderFixture = false,
    paused = false,
    staleOrder = false,
    refuseOrder = false,
    incompleteOrder = false,
  } = {},
) {
  const sides: OrganizationMarketSide[] =
    active || paused
      ? [{ market_side: "pets", status: paused ? "paused" : "active" }]
      : [];
  const groups: CatalogGroup[] = [
    {
      id: groupId,
      market_side: "pets",
      name: "Walking",
      sort_order: 10,
      status: "active",
      revision: 3,
      taxonomy_category_id: categoryId,
    },
  ];
  const items: CatalogItem[] = orderFixture
    ? [
        savedItem(orderedItems.draft, "Zebra leash", 0, "draft", groupId),
        savedItem(orderedItems.active, "Amber harness", 1, "active", groupId),
        savedItem(
          orderedItems.retired,
          "Archived collar",
          2,
          "retired",
          groupId,
        ),
        savedItem(
          orderedItems.ungroupedFirst,
          "Snack pouch",
          0,
          "active",
          null,
        ),
        savedItem(
          orderedItems.ungroupedSecond,
          "Travel bowl",
          1,
          "draft",
          null,
        ),
      ]
    : [];
  const orderRequests: CatalogReorderArgs[] = [];
  await mockBackend(page, async (route, path, method) => {
    const resource = path.split("/").at(-1);
    if (method === "GET") {
      const params = new URL(route.request().url()).searchParams;
      switch (resource) {
        case "organization_memberships":
          await json(route, [{ role, organizations: business }]);
          return true;
        case "organization_market_sides":
        case "catalog_item_groups":
        case "catalog_items":
          expect(params.get("organization_id")).toBe(`eq.${business.id}`);
          await json(
            route,
            resource === "organization_market_sides"
              ? sides
              : resource === "catalog_item_groups"
                ? groups
                : items,
          );
          return true;
        default:
          return false;
      }
    }
    if (method !== "POST" || !path.startsWith("/rest/v1/rpc/")) return false;
    const args = route.request().postDataJSON();
    switch (resource) {
      case "set_organization_market_side": {
        const side = args.p_market_side;
        expect(args).toEqual({
          p_organization_id: business.id,
          p_market_side: side,
          p_action: "activate",
        });
        expect(["pets", "people"]).toContain(side);
        if (refuseActivation) {
          await json(
            route,
            { code: "42501", message: "Internal details" },
            403,
          );
          return true;
        }
        sides.push({ market_side: side, status: "active" });
        await json(route, [
          { result_status: "active", result_revision: 1, changed: true },
        ]);
        return true;
      }
      case "reorder_catalog_items": {
        const request: CatalogReorderArgs = args;
        orderRequests.push(request);
        const list = items.filter(
          (item) => item.item_group_id === request.p_item_group_id,
        );
        expect(request.p_organization_id).toBe(business.id);
        expect(request.p_market_side).toBe("pets");
        expect([...request.p_item_ids].sort()).toEqual(
          list
            .filter((item) => item.status !== "retired")
            .map((item) => item.id)
            .sort(),
        );
        if (refuseOrder) {
          await json(
            route,
            { code: "42501", message: "Internal scope details" },
            403,
          );
          return true;
        }
        if (incompleteOrder) {
          await json(route, [
            { item_id: request.p_item_ids[0], sort_order: 0 },
          ]);
          return true;
        }
        if (staleOrder) {
          staleOrder = false;
          items.push(
            savedItem(
              "14000000-0000-4000-8000-000000000317",
              "New teammate item",
              3,
              "draft",
              groupId,
            ),
          );
          await json(route, { code: "40001", message: "List changed" }, 400);
          return true;
        }
        const retired = list
          .filter((item) => item.status === "retired")
          .map(({ id }) => id);
        const ids = [...request.p_item_ids, ...retired];
        const rows = ids.map((id, sort_order) => {
          const item = items.find((entry) => entry.id === id)!;
          item.sort_order = sort_order;
          return { item_id: id, sort_order };
        });
        await json(route, rows);
        return true;
      }
      case "create_catalog_item_group": {
        const fields: CatalogRpcArgs<"create_catalog_item_group"> = args;
        expect(fields).toEqual({
          p_organization_id: business.id,
          p_market_side: "pets",
          p_name: "Grooming",
          p_sort_order: 20,
          p_taxonomy_category_id: null,
          p_request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        });
        groups.push({
          id: createdGroupId,
          name: fields.p_name,
          market_side: "pets",
          sort_order: 20,
          status: "active",
          revision: 1,
          taxonomy_category_id: null,
        });
        await json(route, [
          { group_id: createdGroupId, group_revision: 1, changed: true },
        ]);
        return true;
      }
      case "update_catalog_item_group": {
        const fields: CatalogRpcArgs<"update_catalog_item_group"> = args;
        if (refuseEdit) {
          expect(fields).toEqual({
            p_group_id: groupId,
            p_expected_revision: 3,
            p_name: "My unsaved name",
            p_sort_order: 10,
            p_taxonomy_category_id: categoryId,
          });
          groups[0] = {
            ...groups[0],
            revision: 4,
            name: "Changed by teammate",
          };
          await json(
            route,
            { code: "40001", message: "Internal details" },
            500,
          );
          return true;
        }
        expect(fields).toEqual({
          p_group_id: groupId,
          p_expected_revision: 3,
          p_name: "Dog walking",
          p_sort_order: 30,
          p_taxonomy_category_id: categoryId,
        });
        groups[0] = {
          ...groups[0],
          revision: 4,
          name: fields.p_name,
          sort_order: fields.p_sort_order,
        };
        await json(route, [
          { group_id: groupId, group_revision: 4, changed: true },
        ]);
        return true;
      }
      case "set_catalog_item_group_status":
        expect(args).toEqual({
          p_group_id: createdGroupId,
          p_action: "retire",
        });
        groups[1] = { ...groups[1], revision: 2, status: "retired" };
        await json(route, [
          {
            group_status: "retired",
            group_revision: 2,
            changed: true,
            active_item_count: 0,
          },
        ]);
        return true;
      case "create_catalog_item": {
        const fields: CatalogRpcArgs<"create_catalog_item"> = args;
        expect(fields).toEqual({
          p_organization_id: business.id,
          p_market_side: "pets",
          p_display_name: "Nail trim",
          p_kind: "service",
          p_item_group_id: createdGroupId,
          p_taxonomy_category_id: null,
          p_initial_status: "draft",
          p_request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        });
        items.push({
          id: itemId,
          display_name: fields.p_display_name,
          kind: "service",
          sort_order: 0,
          market_side: "pets",
          item_group_id: createdGroupId,
          status: "draft",
          revision: 1,
          taxonomy_category_id: null,
        });
        await json(route, [
          {
            item_id: itemId,
            item_revision: 1,
            item_status: "draft",
            changed: true,
          },
        ]);
        return true;
      }
      case "update_catalog_item":
        expect(args).toEqual({
          p_item_id: itemId,
          p_expected_revision: 1,
          p_display_name: "Paw balm",
          p_kind: "product",
          p_item_group_id: null,
          p_taxonomy_category_id: null,
        });
        items[0] = {
          ...items[0],
          revision: 2,
          display_name: "Paw balm",
          kind: "product",
          item_group_id: null,
        };
        await json(route, [
          {
            item_id: itemId,
            item_revision: 2,
            item_status: "draft",
            changed: true,
          },
        ]);
        return true;
      case "set_catalog_item_status": {
        const status = args.p_action === "activate" ? "active" : "retired";
        expect(args).toEqual({
          p_item_id: itemId,
          p_action: status === "active" ? "activate" : "retire",
        });
        items[0] = { ...items[0], status, revision: items[0].revision + 1 };
        await json(route, [
          {
            item_status: status,
            item_revision: items[0].revision,
            changed: true,
          },
        ]);
        return true;
      }
      default:
        return false;
    }
  });
  return { orderRequests, items };
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});

for (const width of [390, 768, 1280]) {
  test(`orders active and draft items by keyboard at ${width}px`, async ({
    page,
  }, info) => {
    const fixture = await installCatalog(page, {
      orderFixture: true,
      paused: true,
      role: "publisher",
    });
    await page.setViewportSize({ width, height: 950 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(catalogPath);
    const catalog = page.getByRole("region", { name: "Business catalog" });
    const grouped = catalog.getByRole("list", { name: "Walking items" });
    const ungrouped = catalog.getByRole("list", { name: "Ungrouped items" });
    await expect(grouped.getByRole("heading")).toHaveText([
      "Zebra leash",
      "Amber harness",
      "Archived collar",
    ]);
    await expect(ungrouped.getByRole("heading")).toHaveText([
      "Snack pouch",
      "Travel bowl",
    ]);
    await expect(
      grouped.getByRole("button", { name: "Move up: Zebra leash" }),
    ).toBeDisabled();
    await expect(
      grouped.getByRole("button", { name: "Move up: Archived collar" }),
    ).toHaveCount(0);
    await grouped
      .getByRole("button", { name: "Move up: Amber harness" })
      .press("Enter");
    await expect(catalog.getByRole("status")).toHaveText("Item order saved.");
    await expect(grouped.getByRole("heading")).toHaveText([
      "Amber harness",
      "Zebra leash",
      "Archived collar",
    ]);
    await expect(
      grouped.getByRole("heading", { name: "Amber harness" }),
    ).toBeFocused();
    await ungrouped
      .getByRole("button", { name: "Move down: Snack pouch" })
      .press("Enter");
    await expect(ungrouped.getByRole("heading")).toHaveText([
      "Travel bowl",
      "Snack pouch",
    ]);
    expect(fixture.orderRequests).toEqual([
      {
        p_organization_id: business.id,
        p_market_side: "pets",
        p_item_group_id: groupId,
        p_item_ids: [orderedItems.active, orderedItems.draft],
      },
      {
        p_organization_id: business.id,
        p_market_side: "pets",
        p_item_group_id: null,
        p_item_ids: [orderedItems.ungroupedSecond, orderedItems.ungroupedFirst],
      },
    ]);
    expect(fixture.items.every(({ revision }) => revision === 7)).toBe(true);
    expect(
      await catalog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
    ).toBe(true);
    expect(
      (await new AxeBuilder({ page }).include(".businessCatalog").analyze())
        .violations,
    ).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`catalog-item-order-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
  });
}

test("reloads a stale item list before resending the new complete order", async ({
  page,
}) => {
  const fixture = await installCatalog(page, {
    active: true,
    orderFixture: true,
    staleOrder: true,
  });
  await page.goto(catalogPath);
  const move = page.getByRole("button", { name: "Move up: Amber harness" });
  await move.click();
  await expect(page.getByRole("alert")).toContainText("This item list changed");
  await expect(move).toBeDisabled();
  await page
    .getByRole("button", { name: "Reload catalog", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "New teammate item" }),
  ).toBeVisible();
  await move.click();
  await expect(page.getByRole("status")).toHaveText("Item order saved.");
  expect(fixture.orderRequests.at(-1)?.p_item_ids).toEqual([
    orderedItems.active,
    orderedItems.draft,
    "14000000-0000-4000-8000-000000000317",
  ]);
});

test("shows a safe reorder refusal and keeps the stored order", async ({
  page,
}) => {
  await installCatalog(page, {
    active: true,
    orderFixture: true,
    refuseOrder: true,
  });
  await page.goto(catalogPath);
  await page.getByRole("button", { name: "Move up: Amber harness" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "You don’t have permission",
  );
  await expect(page.getByRole("alert")).not.toContainText(
    "Internal scope details",
  );
  await expect(
    page.getByRole("list", { name: "Walking items" }).getByRole("heading"),
  ).toHaveText(["Zebra leash", "Amber harness", "Archived collar"]);
});

test("members can read saved order without reorder controls", async ({
  page,
}) => {
  await installCatalog(page, {
    active: true,
    orderFixture: true,
    role: "member",
  });
  await page.goto(catalogPath);
  await expect(
    page.getByRole("list", { name: "Walking items" }).getByRole("heading"),
  ).toHaveText(["Zebra leash", "Amber harness", "Archived collar"]);
  await expect(page.getByRole("button", { name: /^Move / })).toHaveCount(0);
});

test("keeps the displayed catalog order when the server returns an incomplete reorder", async ({
  page,
}) => {
  await installCatalog(page, {
    active: true,
    orderFixture: true,
    incompleteOrder: true,
  });
  await page.goto(catalogPath);
  await page.getByRole("button", { name: "Move up: Amber harness" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "We couldn’t confirm the change.",
  );
  await expect(
    page.getByRole("list", { name: "Walking items" }).getByRole("heading"),
  ).toHaveText(["Zebra leash", "Amber harness", "Archived collar"]);
});

test.afterEach(() => {
  expect(blocked).toEqual([]);
});

test("activates both sides and creates, edits, reorders and retires catalog records", async ({
  page,
}) => {
  await installCatalog(page);
  await page.goto(catalogPath);
  const catalog = page.getByRole("region", { name: "Business catalog" });
  const groups = catalog.getByRole("region", { name: "Groups" });
  const items = catalog.getByRole("region", { name: "Items" });
  const editor = catalog.getByRole("form");

  await expect(catalog.locator(".sp-btn--primary")).toHaveText("Activate Pets");
  await catalog.getByRole("button", { name: "Activate People" }).click();
  await expect(catalog.getByRole("status")).toHaveText("People is active.");
  await catalog.getByRole("button", { name: "Activate Pets" }).click();
  await expect(catalog.getByRole("status")).toHaveText("Pets is active.");
  await catalog.getByRole("radio", { name: "People" }).check();
  const groupSettings = catalog.getByText("Organize items (optional)", {
    exact: true,
  });
  if (!(await groups.isVisible())) await groupSettings.click();
  await expect(groups.getByText("No groups yet.")).toBeVisible();
  await catalog.getByRole("radio", { name: "Pets" }).check();

  if (!(await groups.isVisible())) await groupSettings.click();
  await groups.getByRole("button", { name: "Add group" }).click();
  await editor.getByLabel("Group name").fill("Grooming");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(groups.getByRole("heading", { name: "Grooming" })).toBeVisible();
  await groups.getByRole("button", { name: "Edit group Walking" }).click();
  await editor.getByLabel("Group name").fill("Dog walking");
  await editor.getByLabel("Group position").fill("30");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(groups.getByRole("heading", { level: 4 })).toHaveText([
    "Grooming",
    "Dog walking",
  ]);

  await items.getByRole("button", { name: "Add item" }).click();
  await editor.getByLabel("Item name").fill("Nail trim");
  await editor
    .getByRole("combobox", { name: "Group", exact: true })
    .selectOption(createdGroupId);
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(items.getByText("Draft · Service · Grooming")).toBeVisible();
  await items.getByRole("button", { name: "Edit item Nail trim" }).click();
  await editor.getByLabel("Item name").fill("Paw balm");
  await editor.getByLabel("Item type").selectOption("product");
  await editor
    .getByRole("combobox", { name: "Group", exact: true })
    .selectOption("");
  await editor.getByRole("button", { name: "Save" }).click();
  await items.getByRole("button", { name: "Activate item Paw balm" }).click();
  await expect(items.getByText("Active · Product · Ungrouped")).toBeVisible();
  await items.getByRole("button", { name: "Retire item Paw balm" }).click();
  await editor.getByRole("button", { name: "Confirm retirement" }).click();
  await expect(items.getByText("Retired · Product · Ungrouped")).toBeVisible();

  await groups.getByRole("button", { name: "Retire group Grooming" }).click();
  await editor.getByRole("button", { name: "Confirm retirement" }).click();
  await expect(groups.getByText("Retired · Position 20")).toBeVisible();
  await page.reload();
  await expect(groups.getByText("Retired · Position 20")).toBeVisible();
  await expect(items.getByText("Retired · Product · Ungrouped")).toBeVisible();
});

test("keeps a stale edit visible until the user reloads the catalog", async ({
  page,
}) => {
  await installCatalog(page, { active: true, refuseEdit: true });
  await page.goto(catalogPath);
  await page.getByRole("button", { name: "Edit group Walking" }).click();
  const editor = page.getByRole("form", { name: "Edit group Walking" });
  await editor.getByLabel("Group name").fill("My unsaved name");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toContainText("This record changed");
  await expect(editor.getByLabel("Group name")).toHaveValue("My unsaved name");
  await expect(editor.getByRole("button", { name: "Save" })).toBeDisabled();
  await page
    .getByRole("button", { name: "Reload catalog and close editor" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Changed by teammate" }),
  ).toBeVisible();
});

test("shows a server activation refusal and leaves the side inactive", async ({
  page,
}) => {
  await installCatalog(page, { refuseActivation: true });
  await page.goto(catalogPath);
  await page.getByRole("button", { name: "Activate Pets" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "You don’t have permission",
  );
  await expect(
    page.getByRole("button", { name: "Activate Pets" }),
  ).toBeEnabled();
  await expect(page.getByRole("button", { name: "Add group" })).toHaveCount(0);
});

for (const role of ["publisher", "member"]) {
  test(`${role} only sees permitted controls`, async ({ page }) => {
    await installCatalog(page, { active: true, role });
    await page.goto(catalogPath);
    await expect(page.getByRole("heading", { name: "Walking" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Activate People" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add group" })).toHaveCount(
      role === "publisher" ? 1 : 0,
    );
  });
}

for (const width of [390, 768, 1280]) {
  test(`catalog and editor support keyboard, accessibility and reduced motion at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installCatalog(page, { active: true });
    await page.goto(catalogPath);
    const region = page.getByRole("region", { name: "Business catalog" });
    const primary = region.locator(".sp-btn--primary");
    await expect(primary).toHaveText("Add item");
    await expect(region.getByText("No items for pets yet.")).toBeVisible();
    await expect(
      region.getByRole("link", { name: "Reward Builder" }),
    ).toHaveAttribute("href", "/partner/offers");
    const open = region.getByRole("button", { name: "Add group" });
    await open.focus();
    await page.keyboard.press("Enter");
    const editor = region.getByRole("form", { name: "Add group" });
    await expect(primary).toHaveText("Save");
    await expect(
      editor.getByRole("heading", { name: "Add group" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(editor.getByLabel("Group name")).toBeFocused();
    expect(await editor.ariaSnapshot()).toContain('textbox "Group name"');
    expect(await editor.ariaSnapshot()).toContain(
      'spinbutton "Group position"',
    );
    expect(
      await page.evaluate(
        () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
    ).toBe(true);
    expect(
      await region.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    const audit = await new AxeBuilder({ page })
      .include(".businessCatalog")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`catalog-${width}.png`),
      fullPage: true,
    });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(editor.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(open).toBeFocused();
    await expect(primary).toHaveText("Add item");
  });
}
