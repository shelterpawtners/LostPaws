import { expect, test } from "@playwright/test";
import { APP_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// Review findings left on PR #310. All are client behaviour, so every backend
// call is answered here. Runs only under e2e/intercepted.config.ts.

const firstOrg = "10000000-0000-4000-8000-000000000310";
const newOrg = "20000000-0000-4000-8000-000000000310";
const offerId = "30000000-0000-4000-8000-000000000310";

const membership = (id: string, name: string) => ({
  organization_id: id,
  role: "owner",
  organizations: {
    id,
    public_name: name,
    organization_type: "rave_vendor",
    status: "active",
  },
});

test.describe("PR #310 vendor follow-ups", () => {
  test.beforeEach(requireInterceptedConfig);

  test.beforeEach(async ({ page, baseURL }) => {
    expect(baseURL).toBe(APP_ORIGIN);
    resetBlocked();
    await blockEverythingElse(page);
  });

  test.afterEach(() => {
    expect(blocked, "unexpected requests were attempted").toEqual([]);
  });

  test("the business just created is the one opened next", async ({ page }) => {
    await mockBackend(page, async (route, path, method) => {
      if (path.endsWith("/organization_memberships")) {
        await json(route, [
          membership(firstOrg, "Existing Business"),
          membership(newOrg, "New Business"),
        ]);
      } else if (path.endsWith("/organization_onboarding_drafts")) {
        if (method === "GET") await json(route, []);
        else await json(route, { id: offerId }, 201);
      } else if (path.endsWith("/organizations") && method === "GET") {
        await json(route, []);
      } else if (path.endsWith("/rpc/partner_organization_candidates")) {
        await json(route, []);
      } else if (path.endsWith("/rpc/create_partner_organization")) {
        await json(route, newOrg);
      } else if (
        [
          "organization_market_sides",
          "catalog_item_groups",
          "catalog_items",
          "offers",
        ].some((table) => path.endsWith("/" + table)) &&
        method === "GET"
      ) {
        await json(route, []);
      } else return false;
      return true;
    });

    await page.goto("/onboarding/rave_vendor");
    await page.getByLabel("Public business name").fill("New Business");
    await page.getByRole("button", { name: "Create my business" }).click();
    await page.getByRole("link", { name: "Make your first offer" }).click();

    await expect(
      page.getByRole("combobox", { name: "Business", exact: true }),
    ).toHaveValue(newOrg);
  });
});
