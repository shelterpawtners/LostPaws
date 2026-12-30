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

  test("matching appears only while there is a candidate to review", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockBackend(page, async (route, path, method) => {
      if (path.endsWith("/organization_onboarding_drafts")) {
        if (method === "GET") await json(route, []);
        else await json(route, { id: offerId }, 201);
      } else if (path.endsWith("/organizations") && method === "GET") {
        await json(route, []);
      } else if (path.endsWith("/rpc/partner_organization_candidates")) {
        const { input_public_name } = route.request().postDataJSON();
        await json(
          route,
          input_public_name === "Fern Pet Care"
            ? [
                {
                  organization_id: firstOrg,
                  public_name: "Fern Pet Care",
                  city: "Royal Oak",
                  state_province: "MI",
                  match_score: 100,
                  match_reasons: ["same name"],
                },
              ]
            : [],
        );
      } else if (path.endsWith("/organization_candidate_dismissals")) {
        expect(method).toBe("POST");
        expect(route.request().postDataJSON()).toMatchObject({
          draft_id: offerId,
          organization_id: firstOrg,
        });
        await json(route, null, 201);
      } else return false;
      return true;
    });

    await page.goto("/onboarding/petbiz");
    const matches = page.getByRole("region", {
      name: "Possible organization matches",
    });
    const create = page.getByRole("button", {
      name: "Create my business",
      exact: true,
    });
    const name = page.getByLabel("Public business name");
    await expect(name).toBeVisible();
    await expect(create).toBeInViewport();
    await expect(matches).toHaveCount(0);

    await name.fill("Fern Pet Care");
    await expect(
      matches.getByRole("heading", { name: "Fern Pet Care" }),
    ).toBeVisible();
    await expect(
      matches.getByRole("button", { name: "Request access" }),
    ).toBeVisible();
    await expect(
      matches.getByRole("button", { name: "Claim review" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create a separate business" }),
    ).toBeVisible();

    page.once("dialog", (dialog) => dialog.accept());
    await matches.getByRole("button", { name: "Not my business" }).click();
    await expect(page.getByText("Marked as not my business.")).toBeVisible();
    await expect(matches).toHaveCount(0);
    await expect(create).toBeVisible();
    await expect(name).toHaveValue("Fern Pet Care");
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
          "organization_categories",
          "partner_categories",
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
