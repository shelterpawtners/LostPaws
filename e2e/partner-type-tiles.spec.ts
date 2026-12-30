import AxeBuilder from "@axe-core/playwright";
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

// DEC-7 (#607): Pawtner type tiles. Every backend call is answered here.

const newOrg = "20000000-0000-4000-8000-000000000607";
const categoryId = "40000000-0000-4000-8000-000000000607";

test.beforeEach(requireInterceptedConfig);
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe(APP_ORIGIN);
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => {
  expect(blocked, "unexpected requests were attempted").toEqual([]);
});

for (const width of [390, 1280]) {
  test(`volunteer signs up as a Pawtner at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const writes: Record<string, unknown> = {};
    await mockBackend(page, async (route, path, method) => {
      if (path.endsWith("/organization_onboarding_drafts")) {
        if (method === "GET") await json(route, []);
        else {
          writes.draft = route.request().postDataJSON();
          await json(route, { id: categoryId }, 201);
        }
      } else if (path.endsWith("/organizations") && method === "GET") {
        await json(route, []);
      } else if (path.endsWith("/rpc/partner_organization_candidates")) {
        await json(route, []);
      } else if (path.endsWith("/rpc/create_partner_organization")) {
        writes.create = route.request().postDataJSON();
        await json(route, newOrg);
      } else if (path.endsWith("/partner_categories")) {
        await json(route, { id: categoryId });
      } else if (path.endsWith("/organization_categories")) {
        await json(route, []);
      } else if (path.endsWith("/rpc/save_partner_profile")) {
        writes.category = route.request().postDataJSON();
        await json(route, []);
      } else return false;
      return true;
    });

    await page.goto("/onboarding/petbiz");
    await page.getByText("Pawtner type:").click();
    const types = page.getByRole("group", {
      name: "What kind of Pawtner are you?",
    });
    await expect(types.getByRole("radio")).toHaveCount(7);
    await expect(
      types.getByRole("radio", { name: /Pet business/ }),
    ).toBeChecked();
    // Keyboard: arrow keys move the choice within the radio group.
    await types.getByRole("radio", { name: /Pet business/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/rave_vendor\?partner=local_business/);
    await types.getByRole("radio", { name: /Volunteer/ }).check();
    await expect(page).toHaveURL(/partner=volunteer/);

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);

    await page.getByLabel("Public business name").fill("Paws Volunteers");
    await page.getByRole("button", { name: "Create my business" }).click();
    await expect(
      page.getByRole("link", { name: "Finish your profile" }),
    ).toBeVisible();
    expect(writes.create).toMatchObject({
      p_partner_kind: "rave_vendor",
      p_form: { name: "Paws Volunteers", partnerType: "volunteer" },
    });
    expect(writes.draft).toMatchObject({ partner_kind: "rave_vendor" });
    expect(writes.category).toMatchObject({
      p_organization_id: newOrg,
      p_profile: { categories: [categoryId] },
    });
  });
}

test("register shows the Pawtner tiles and carries the choice", async ({
  page,
}) => {
  await mockBackend(page, async () => false);
  await page.goto("/register");
  await page.getByRole("link", { name: /^Veterinary/ }).click();
  await expect(page).toHaveURL(/type=petbiz&partner=veterinary/);
  await expect(
    page.getByRole("heading", { name: "Join as a Veterinary Pawtner" }),
  ).toBeVisible();
});
