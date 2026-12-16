import { expect, test } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// W-056 (#598): a platform administrator signing in with no other destination
// lands on Administration. Synthetic data only.
async function install(page: import("@playwright/test").Page, roles: string[]) {
  await blockEverythingElse(page);
  await page.context().clearCookies();
  await mockBackend(
    page,
    async (route, path, method) => {
      if (method === "GET" && path === "/rest/v1/user_roles") {
        await json(
          route,
          roles.map((role_code) => ({ role_code })),
        );
        return true;
      }
      // Whatever the landing page reads, answer empty.
      if (path.startsWith("/rest/v1/")) {
        await json(route, []);
        return true;
      }
      return false;
    },
    { mockPasswordSignIn: true },
  );
}

async function signIn(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("admin@example.invalid");
  await page.getByLabel(/^Password/).fill("synthetic-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

test("a platform administrator lands on Administration", async ({ page }) => {
  await install(page, ["platform_admin"]);
  await signIn(page);
  await expect(page).toHaveURL(/\/administration$/);
});

test("everyone else still lands on the dashboard", async ({ page }) => {
  await install(page, ["guardian"]);
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
});
