import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

/**
 * Store is a first-party catalog. Public reads must remain usable without a
 * signed-in persona, whether the database-backed catalog has loaded or the
 * committed rollout fallback is in use.
 */
test.describe("Store", () => {
  test("lists first-party products with brand, price, and category filters", async ({
    page,
  }) => {
    await page.goto("/store");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Shelter Pawtners and LostPaws products/,
      }),
    ).toBeVisible();

    const sticker = page.locator(".stCard", {
      hasText: "Shelter Pawtners Logo Sticker",
    });
    await expect(sticker).toBeVisible();
    await expect(sticker).toContainText("$5.00");

    await page.getByRole("button", { name: "Apparel" }).click();
    await expect(sticker).toHaveCount(0);
    await expect(
      page.locator(".stCard", { hasText: "Shelter Pawtners Classic Tee" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "All products" }).click();
    await expect(sticker).toBeVisible();
  });

  test("makes every in-stock catalog item requestable without implying checkout", async ({
    page,
  }) => {
    await page.goto("/store");
    for (const name of [
      "Shelter Pawtners Logo Sticker",
      "LostPaws Sticker Pack",
      "RAVE Shelter Sticker",
      "Shelter Pawtners Classic Tee",
      "Shelter Pawtners Tote Bag",
      "LostPaws Enamel Pin",
    ]) {
      const product = page.locator(".stCard", { hasText: name });
      await expect(product.getByText("Request available")).toBeVisible();
      await expect(product.getByText("Available to request")).toBeVisible();
    }

    await expect(
      page.locator(".stCard", { hasText: "LostPaws Festival Tee" }),
    ).toContainText("Coming soon");
  });

  test("does not pretend checkout is live", async ({ page }) => {
    await page.goto("/store");
    await expect(page.getByText(/Checkout is not available yet/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /add to cart|buy now|checkout/i }),
    ).toHaveCount(0);
  });

  test("product cards link to a stable product detail URL", async ({
    page,
  }) => {
    await page.goto("/store");
    await page
      .getByRole("link", { name: /Shelter Pawtners Logo Sticker/ })
      .click();
    await expect(page).toHaveURL(/\/store\/shelterpawtners-logo-sticker$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Shelter Pawtners Logo Sticker",
      }),
    ).toBeVisible();
    await expect(page.getByText(/Checkout is not available yet/)).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Request this item" }),
    ).toBeVisible();
    await expect(page.getByLabel("Name")).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
  });

  test("an unknown product slug shows a truthful not-found state", async ({
    page,
  }) => {
    await page.goto("/store/does-not-exist");
    await expect(
      page.getByRole("heading", { level: 1, name: "Product not found" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /Back to Store/ }).click();
    await expect(page).toHaveURL(/\/store$/);
  });

  for (const width of [390, 768, 1280]) {
    // #551 moved Swag from the header to the footer's Community column.
    test(`Swag is reachable from the footer at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await page
        .getByRole("navigation", { name: "Footer" })
        .getByRole("link", { name: "Swag", exact: true })
        .click();
      await expect(page).toHaveURL(/\/store$/);
    });
  }

  test("existing Marketplace behavior is unchanged", async ({ page }) => {
    await page.goto("/marketplace");
    await expect(page.locator("#main")).toBeVisible();
    await expect(page).toHaveURL(/\/marketplace$/);
  });
});

for (const width of [390, 768, 1280]) {
  test(`Store sends and clears one request at ${width}px`, async ({ page }) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await blockEverythingElse(page);

    const response = Promise.withResolvers<void>();
    const requests: unknown[] = [];
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await mockBackend(
      page,
      async (route, path, method) => {
        if (path === "/rest/v1/store_products" && method === "GET") {
          await json(route, []);
          return true;
        }
        if (path !== "/rest/v1/rpc/create_store_request" || method !== "POST")
          return false;
        requests.push(route.request().postDataJSON());
        await response.promise;
        await json(route, { id: "mock-request" });
        return true;
      },
      { mockPasswordSignIn: true },
    );

    await page.goto("/store/shelterpawtners-classic-tee");
    const form = page.locator("form.stRequestForm");
    const fields = [
      { label: "Name", value: "Test Requester", reset: "" },
      { label: "Email", value: "store-test@example.invalid", reset: "" },
      { label: "Phone (optional)", value: "5550100", reset: "" },
      { label: "Quantity", value: "2", reset: "1" },
      { label: "Size (optional)", value: "M", reset: "" },
      { label: "Notes (optional)", value: "Test request", reset: "" },
    ];
    await form.getByLabel("Name", { exact: true }).focus();
    for (const { label, value } of fields) {
      const field = form.getByLabel(label, { exact: true });
      await expect(field).toBeFocused();
      await field.fill(value);
      await page.keyboard.press("Tab");
    }
    const submit = form.getByRole("button");
    await expect(submit).toBeFocused();

    try {
      await page.keyboard.press("Enter");
      await expect.poll(() => requests.length).toBe(1);
      await expect(submit).toBeDisabled();
      // Enter in a form field must also respect the pending submission guard.
      await form.getByLabel("Email").press("Enter");
    } finally {
      response.resolve();
    }

    const status = form.getByRole("status");
    await expect(status).toContainText(
      "Request received for Shelter Pawtners Classic Tee.",
    );
    await expect(status).toHaveAttribute("aria-live", "polite");
    await expect(submit).toBeEnabled();
    for (const { label, reset } of fields) {
      await expect(form.getByLabel(label, { exact: true })).toHaveValue(reset);
    }
    expect(requests).toEqual([
      expect.objectContaining({
        p_requester_name: "Test Requester",
        p_requester_email: "store-test@example.invalid",
        p_requester_phone: "5550100",
        p_quantity: 2,
        p_requested_size: "M",
        p_notes: "Test request",
      }),
    ]);
    expect(pageErrors).toEqual([]);
    expect(blocked).toEqual([]);

    const audit = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
  });
}
