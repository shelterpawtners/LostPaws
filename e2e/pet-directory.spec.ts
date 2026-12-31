// Issue 862: the pet directory screens, off and on. Intercepted backend,
// synthetic data only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

const shots = process.env.PET_DIRECTORY_SHOTS;
const petId = "16000000-0000-4000-8000-000000000862";
const listingId = "16000000-0000-4000-8000-000000000863";

const photo = "public/images/placeholder/guardian-hero.webp";

type Calls = { name: string; args: Record<string, unknown> }[];

const listing = (n: number, extra: Record<string, unknown>) => ({
  listing_id: `16000000-0000-4000-8000-00000000090${n}`,
  pet_type: "dog",
  city: "Royal Oak",
  place: "home",
  photo_bucket: null,
  photo_path: null,
  adoptable: false,
  adopt_code: null,
  total_count: 3,
  ...extra,
});
const listings = [
  listing(1, {
    pet_name: "Biscuit",
    place: "shelter",
    adoptable: true,
    photo_bucket: "shelter-pet-photos",
    photo_path: "synthetic/biscuit.webp",
    adopt_code: "SC-SYNTHETIC",
  }),
  listing(2, { pet_name: "Pepper", place: "adopted" }),
  listing(3, { pet_name: "Juniper", pet_type: "cat", city: "Ferndale" }),
];

const settings = {
  pet_id: petId,
  pet_name: "Pepper",
  show_in_directory: true,
  direct_offers: true,
  offer_email: false,
  hidden_by_admin: false,
  can_turn_on: true,
  listing_id: listingId,
  main_photo_path: null,
  photo_ready: false,
  listed: true,
  listed_name: "Pepper",
  listed_city: "Royal Oak",
  listed_place: "adopted",
};

async function backend(page: Page, open: boolean, signedIn: boolean) {
  const calls: Calls = [];
  const row = { ...settings };
  let due = true;
  await blockEverythingElse(page);
  await mockBackend(
    page,
    async (route, path, method) => {
      if (path.startsWith("/storage/v1/object/shelter-pet-photos/")) {
        await route.fulfill({ path: photo, contentType: "image/webp" });
        return true;
      }
      if (path.startsWith("/rest/v1/rpc/")) {
        const name = path.slice("/rest/v1/rpc/".length);
        const args = route.request().postDataJSON() ?? {};
        const answers: Record<string, () => unknown> = {
          pet_directory_open: () => open,
          public_pet_directory: () => listings,
          public_pet_directory_cities: () => [
            { city: "Ferndale" },
            { city: "Royal Oak" },
          ],
          my_pet_directory_settings: () => [row],
          save_pet_directory_settings: () => {
            Object.assign(row, args.p_settings, {
              listed: args.p_settings.show_in_directory ?? row.listed,
            });
            return [row];
          },
          save_pet_profile_details: () => [{ revision: 1 }],
          pet_directory_notice_due: () => due,
          mark_pet_directory_notice_seen: () => {
            due = false;
            return null;
          },
        };
        if (name in answers) {
          calls.push({ name, args });
          await json(route, answers[name]());
          return true;
        }
        // The pet profile reads more than this spec is about.
        await json(route, []);
        return true;
      }
      if (method === "GET" && path.startsWith("/rest/v1/")) {
        if (path === "/rest/v1/guardianships")
          await json(route, [
            {
              relationship: "primary",
              pets: {
                id: petId,
                name: "Pepper",
                species: "dog",
                breed: "Terrier mix",
                birth_date: null,
                altered_status: "unknown",
                adopted_self_reported: null,
                weight_minor: null,
                weight_unit: null,
              },
            },
          ]);
        // maybeSingle() takes an array of one or none.
        else await json(route, []);
        return true;
      }
      return false;
    },
    { mockPasswordSignIn: !signedIn },
  );
  return calls;
}

async function check(page: Page, name: string, include: string) {
  await expect(page.locator(include)).toBeVisible();
  const widths = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  const axe = await new AxeBuilder({ page }).include(include).analyze();
  expect(axe.violations).toEqual([]);
  if (shots)
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

test("closed: no page, no link", async ({ page }) => {
  const calls = await backend(page, false, false);
  await page.goto("/pets");
  await expect(
    page.getByRole("heading", { level: 1, name: /That trail does not lead/ }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Pet directory" })).toHaveCount(
    0,
  );
  expect(calls.map((call) => call.name)).not.toContain("public_pet_directory");
});

for (const width of [390, 1280]) {
  test(`open at ${width}: the public Pets page`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const calls = await backend(page, true, false);
    await page.goto("/pets");
    await expect(
      page.getByRole("link", { name: "Meet Biscuit" }),
    ).toHaveAttribute("href", "/verify/SC-SYNTHETIC");
    await expect(page.getByText("Adopted in Royal Oak")).toBeVisible();
    await expect(page.getByAltText("Photo of Biscuit")).toBeVisible();
    await check(page, `pets-${width}`, ".petDirectoryPage");
    await page.getByLabel("Type of pet").selectOption("cat");
    await expect.poll(() => calls.at(-1)?.args.p_type ?? null).toBe("cat");
  });

  test(`open at ${width}: a Guardian is told and can switch off`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const calls = await backend(page, true, true);
    await page.goto(`/pets/${petId}`);
    await check(page, `notice-${width}`, ".petDirectoryNotice");
    await check(page, `settings-${width}`, "#pet-directory");
    if (shots)
      await page
        .locator("#pet-directory")
        .screenshot({ path: `${shots}/panel-${width}.png` });
    await page.getByRole("button", { name: "Got it" }).click();
    await expect(page.locator(".petDirectoryNotice")).toHaveCount(0);
    await page
      .getByRole("switch", { name: "Show in the pet directory" })
      .click();
    await expect(page.getByText("Not listed.")).toBeVisible();
    await page.getByLabel("City for this pet").fill("48067");
    await page.getByRole("button", { name: "Save city" }).click();
    await expect(page.getByText("Enter a city name only")).toBeVisible();
    expect(calls.map((call) => call.name)).toEqual(
      expect.arrayContaining([
        "mark_pet_directory_notice_seen",
        "save_pet_directory_settings",
      ]),
    );
  });
}
