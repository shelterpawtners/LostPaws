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

const programId = "20000000-0000-4000-8000-000000000001";
const partnerId = "20000000-0000-4000-8000-000000000002";
const program = {
  program_id: programId,
  name: "Royal Oak Pet Resources",
  summary: "Find resources for pets and their people.",
  city: "Royal Oak",
  state_province: "MI",
  operated_by: "ShelterPawtners",
  steward_credit: "Fern Pet Care",
  steward_organization_id: partnerId,
  steward_has_public_profile: true,
};

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`program and supporting businesses at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockBackend(
      page,
      async (route, path) => {
        const rpc = path.split("/").at(-1);
        if (rpc === "public_community_programs") {
          expect(route.request().postDataJSON()).toEqual({
            p_slug: "royal-oak",
          });
          await json(route, [program]);
        } else if (rpc === "public_structured_offers") {
          expect(route.request().postDataJSON()).toEqual({
            p_community_id: programId,
          });
          await json(route, []);
        } else if (rpc === "public_community_participants") {
          expect(route.request().postDataJSON()).toEqual({
            p_program_id: programId,
          });
          await json(route, [
            {
              organization_id: partnerId,
              business_name: "Fern Pet Care",
              has_public_profile: true,
            },
            {
              organization_id: programId,
              business_name: "Birch Pet Services",
              has_public_profile: false,
            },
          ]);
        } else return false;
        return true;
      },
      { mockPasswordSignIn: true },
    );
    await page.goto("/royal-oak");
    await expect(
      page.getByRole("heading", { name: program.name }),
    ).toBeVisible();
    await expect(
      page.getByText("No local offers are available right now."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: program.steward_credit }),
    ).toHaveAttribute("href", `/partners/${partnerId}`);
    const link = page.getByRole("link", { name: "See supporting businesses" });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", {
        name: "Royal Oak businesses supporting the mission",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Fern Pet Care" }),
    ).toBeVisible();
    await expect(
      page.getByText("Birch Pet Services", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Birch Pet Services" }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: info.outputPath("royal-oak-businesses.png"),
      fullPage: true,
    });
    expect(blocked).toEqual([]);
  });
}

test("an unprovisioned program keeps the static resources", async ({
  page,
}) => {
  await mockBackend(page, async () => false, { mockPasswordSignIn: true });
  const read = page.waitForResponse((response) =>
    response.url().endsWith("/public_community_programs"),
  );
  await page.goto("/royal-oak?view=businesses");
  await read;
  await expect(
    page.getByRole("heading", { name: "Royal Oak Locals" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Explore Royal Oak Animal Shelter" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "See supporting businesses" }),
  ).toHaveCount(0);
  expect(blocked).toEqual([]);
});
