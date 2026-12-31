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

const offer = {
  offer_id: "30000000-0000-4000-8000-000000000592",
  offer_version_id: "30000000-0000-4000-8000-000000000592",
  organization_id: partnerId,
  business_name: program.steward_credit,
  market_side: "pets",
  title: "Weekend pet wash",
  summary: "A self-service wash at Fern Pet Care.",
  terms: "Show your code before paying.",
  applicability: ["all_organization_locations"],
  scope_kind: "all",
  reward_form: "greater_value",
  standard_benefit: { kind: "percent_off", percent_bps: 1000 },
  certified_benefit: { kind: "percent_off", percent_bps: 2000 },
  ends_at: "2098-06-30T12:00:00Z",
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
        } else if (rpc === "public_city_offer_ids") {
          await json(route, []);
        } else if (rpc === "public_structured_offers") {
          expect(route.request().postDataJSON()).toEqual({
            p_community_id: programId,
          });
          await json(route, [offer]);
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
      page.getByRole("heading", { level: 1, name: program.name }),
    ).toBeVisible();
    const offers = page.getByRole("region", { name: "Local offers" });
    const card = offers.getByRole("article");
    await expect(card.getByRole("link", { name: offer.title })).toHaveAttribute(
      "href",
      "/offers/structured/" + offer.offer_id,
    );
    await expect(
      card.getByText(offer.business_name, { exact: true }),
    ).toBeVisible();
    await expect(
      card.getByText("Standard benefit", { exact: true }),
    ).toBeVisible();
    await expect(card.getByText("10% off", { exact: true })).toBeVisible();
    await expect(
      card.getByText("Certified shelter pet benefit", { exact: true }),
    ).toBeVisible();
    await expect(card.getByText("20% off", { exact: true })).toBeVisible();
    await expect(card.locator("time")).toHaveAttribute(
      "datetime",
      offer.ends_at,
    );
    await expect(card.getByText(offer.terms)).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Publish business offers" }),
    ).toHaveAttribute("href", "/participate/pet-businesses");
    await expect(
      page.getByRole("link", { name: "Find your shelter listing" }),
    ).toHaveAttribute("href", "/shelters");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: info.outputPath("royal-oak-hub.png"),
      fullPage: true,
    });

    const browse = page.getByRole("link", { name: "Browse local offers" });
    for (let i = 0; i < 40; i++) {
      if (await browse.evaluate((link) => link === document.activeElement))
        break;
      await page.keyboard.press("Tab");
    }
    await expect(browse).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#community-offers$/);
    // The steward credit in the hero facts links to its public profile.
    await expect(
      page.locator("dl").getByRole("link", { name: program.steward_credit }),
    ).toHaveAttribute("href", `/partners/${partnerId}`);
    const link = page.getByRole("link", { name: "See supporting businesses" });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", {
        name: "Royal Oak businesses supporting the mission",
      }),
    ).toBeVisible();
    if (width === 390) {
      await page.reload();
      await expect(page).toHaveURL(/\?view=businesses$/);
    }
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
  await mockBackend(
    page,
    async (route, path) => {
      if (!path.endsWith("/public_city_offer_ids")) return false;
      await json(route, []);
      return true;
    },
    { mockPasswordSignIn: true },
  );
  const read = page.waitForResponse((response) =>
    response.url().endsWith("/public_community_programs"),
  );
  await page.goto("/royal-oak?view=businesses");
  await read;
  await expect(
    page.getByRole("heading", { level: 1, name: "Royal Oak Locals" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Explore Royal Oak Animal Shelter" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "See supporting businesses" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: "No local program" }),
  ).toContainText("No local program is listed right now.");
  await expect(
    page.getByRole("link", { name: "Browse Marketplace offers" }),
  ).toHaveAttribute("href", "/marketplace");
  await page
    .getByRole("link", { name: "Explore Royal Oak Animal Shelter" })
    .click();
  await expect(page).toHaveURL(/\/royal-oak\/animal-shelter$/);
  await expect(
    page.getByRole("heading", { name: "Royal Oak Animal Shelter" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Official city shelter page" }),
  ).toHaveAttribute("href", "https://romi.gov/362/Animal-Shelter");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(blocked).toEqual([]);
});

test("retries failed program and offer reads, then shows the real empty state", async ({
  page,
}) => {
  let programAvailable = false;
  let offersAvailable = false;
  await mockBackend(
    page,
    async (route, path) => {
      if (path.endsWith("/public_community_programs")) {
        if (!programAvailable) {
          await json(route, { message: "Fixture program failure" }, 403);
        } else {
          await json(route, [program]);
        }
      } else if (path.endsWith("/public_community_participants")) {
        await json(route, []);
      } else if (path.endsWith("/public_city_offer_ids")) {
        await json(route, []);
      } else if (path.endsWith("/public_structured_offers")) {
        if (!offersAvailable) {
          await json(route, { message: "Fixture offer failure" }, 403);
        } else {
          await json(route, []);
        }
      } else return false;
      return true;
    },
    { mockPasswordSignIn: true },
  );

  await page.goto("/royal-oak");
  await expect(
    page.getByText("Local program information could not load", { exact: true }),
  ).toBeVisible();
  programAvailable = true;
  await page.getByRole("button", { name: "Retry" }).click();
  const offers = page.getByRole("region", { name: "Local offers" });
  await expect(
    offers.getByText("The offers could not load", { exact: true }),
  ).toBeVisible();
  offersAvailable = true;
  await offers.getByRole("button", { name: "Retry" }).click();
  await expect(
    offers.getByText("No local offers are available right now."),
  ).toBeVisible();
  expect(blocked).toEqual([]);
});
