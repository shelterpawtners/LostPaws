import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { json, requireInterceptedConfig } from "./helpers/intercepted-harness";
import { MOCK_ORIGIN } from "./helpers/intercepted-backend";
import {
  DEMO_PASSWORD,
  installPersonaDemo,
  PERSONA_DEMOS,
  type PersonaDemo,
} from "./helpers/persona-demo";

// Every signed-in account can change its password from the account menu
// (issue 607). Runs only under e2e/intercepted.config.ts.

test.beforeEach(() => requireInterceptedConfig());

const nextPassword = "a-brand-new-password";

async function signIn(page: Page, persona: PersonaDemo) {
  const demo = await installPersonaDemo(page, persona);
  demo.seed();
  await page.goto("/login");
  await page.getByLabel("Email", { exact: false }).first().fill(persona.email);
  await page.getByLabel("Password", { exact: true }).fill(DEMO_PASSWORD);
  await page.locator("form button[type=submit]").click();
  // The redirect after sign-in replaces the header, which closes its menu.
  await expect(page).not.toHaveURL(/\/login/);
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Open account menu")).toBeVisible();
}

/** Answers the password check and records what the page saves. */
async function mockPasswordCalls(page: Page, currentIsRight: boolean) {
  const calls = { saved: [] as string[], logoutScopes: [] as string[] };
  await page.context().route(`${MOCK_ORIGIN}/auth/v1/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fallback();
    if (url.pathname.endsWith("/token") && !currentIsRight)
      return json(
        route,
        { code: 400, error_code: "invalid_credentials", msg: "Invalid" },
        400,
      );
    if (url.pathname.endsWith("/user") && request.method() === "PUT") {
      calls.saved.push(request.postDataJSON().password);
      return json(route, { id: "saved", app_metadata: {}, user_metadata: {} });
    }
    if (url.pathname.endsWith("/logout"))
      calls.logoutScopes.push(url.searchParams.get("scope") ?? "");
    return route.fallback();
  });
  return calls;
}

async function fillForm(page: Page) {
  await page
    .getByLabel("Current password", { exact: true })
    .fill(DEMO_PASSWORD);
  await page.getByLabel(/^New password/).fill(nextPassword);
  await page
    .locator("main")
    .getByRole("button", { name: "Change password" })
    .click();
}

for (const persona of PERSONA_DEMOS) {
  test(`${persona.label} changes the password from the account menu`, async ({
    page,
  }) => {
    await signIn(page, persona);
    await page.getByLabel("Open account menu").click();
    await page.getByRole("link", { name: "Change password" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Change your password" }),
    ).toBeVisible();
    const calls = await mockPasswordCalls(page, true);
    await fillForm(page);
    await expect(page.locator("main").getByRole("status")).toHaveText(
      "Password changed. Your other devices are signed out.",
    );
    expect(calls.saved).toEqual([nextPassword]);
    expect(calls.logoutScopes).toEqual(["others"]);
    await expect(page.getByLabel("Open account menu")).toBeVisible();
    await expect(
      page.getByLabel("Current password", { exact: true }),
    ).toHaveValue("");
  });
}

test("a wrong current password saves nothing", async ({ page }) => {
  await signIn(page, PERSONA_DEMOS[0]);
  await page.goto("/account/password");
  const calls = await mockPasswordCalls(page, false);
  await fillForm(page);
  await expect(page.getByRole("alert")).toContainText(
    "That current password isn't right.",
  );
  expect(calls.saved).toEqual([]);
  expect(calls.logoutScopes).toEqual([]);
});

test("the page fits a phone, passes axe and needs a sign-in", async ({
  page,
}) => {
  await signIn(page, PERSONA_DEMOS[0]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/password");
  await expect(
    page.getByRole("heading", { level: 1, name: "Change your password" }),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  const { violations } = await new AxeBuilder({ page })
    .include("main")
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  if (process.env.PASSWORD_SHOTS)
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: `${process.env.PASSWORD_SHOTS}/password-${width}.png`,
      });
    }

  await page.evaluate(() => window.localStorage.clear());
  await page.goto("/account/password");
  await expect(page).toHaveURL(/\/login$/);
});
