import { expect, test, type Page } from "@playwright/test";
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
  organizations: { id, public_name: name },
});

async function fillQuickOffer(page: Page) {
  await page.goto("/partner/offers");
  await page.getByLabel("Title").fill("Mock offer");
  await page.getByLabel("Deal / description").fill("Ten percent off.");
}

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
      } else return false;
      return true;
    });

    await page.goto("/onboarding/rave_vendor");
    await page.getByLabel("Public business name").fill("New Business");
    await page.getByRole("button", { name: "Create my business" }).click();
    await page.getByRole("link", { name: "Make your first offer" }).click();

    await expect(page.getByLabel("Organization")).toHaveValue(newOrg);
  });

  test("a failed offer list load can be retried", async ({ page }) => {
    let fail = true;
    await mockBackend(page, async (route, path, method) => {
      if (path.endsWith("/organization_memberships")) {
        await json(route, [membership(firstOrg, "Mock Vendor")]);
      } else if (path.endsWith("/rest/v1/offers") && method === "GET") {
        if (fail) await json(route, { message: "Mock list failure" }, 400);
        else await json(route, []);
      } else return false;
      return true;
    });

    await page.goto("/partner/offers");
    await expect(page.getByRole("alert")).toContainText("Mock list failure");
    await expect(page.getByText("No offers yet.")).toHaveCount(0);

    fail = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("a scheduled offer is not announced as visible", async ({ page }) => {
    await mockBackend(page, async (route, path) => {
      if (path.endsWith("/organization_memberships")) {
        await json(route, [membership(firstOrg, "Mock Vendor")]);
      } else if (path.endsWith("/rpc/create_partner_offer")) {
        await json(route, offerId);
      } else if (path.endsWith("/rpc/set_partner_offer_state")) {
        await json(route, "scheduled");
      } else return false;
      return true;
    });

    await fillQuickOffer(page);
    await page.getByRole("button", { name: "Save & publish" }).click();

    await expect(page.getByRole("status")).toContainText("Scheduled");
    await expect(page.getByText("Now visible in Marketplace.")).toHaveCount(0);
  });

  test("pausing removes the published banner", async ({ page }) => {
    await mockBackend(page, async (route, path) => {
      if (path.endsWith("/organization_memberships")) {
        await json(route, [membership(firstOrg, "Mock Vendor")]);
      } else if (path.endsWith("/rpc/create_partner_offer")) {
        await json(route, offerId);
      } else if (path.endsWith("/rpc/set_partner_offer_state")) {
        const action = route.request().postDataJSON().p_action;
        await json(route, action === "publish" ? "published" : "paused");
      } else return false;
      return true;
    });

    await fillQuickOffer(page);
    await page.getByRole("button", { name: "Save & publish" }).click();
    const banner = page.locator(".offerSuccess");
    await expect(banner).toContainText("Now visible in Marketplace.");

    page.on("dialog", (dialog) => void dialog.accept());
    await page.locator(".offerOverflowToggle").click();
    await page.getByRole("button", { name: "Pause" }).click();

    await expect(page.getByRole("status")).toContainText("pause complete.");
    await expect(banner).toHaveCount(0);
  });
});
