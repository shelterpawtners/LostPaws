import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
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

// Issue 746 G1: the Guardian's home at /dashboard. Synthetic data only; every
// backend call is answered in the browser. Set SAVER_SHOTS_DIR to keep the
// full-page screenshots.

const now = new Date("2026-12-29T17:00:00Z");
const dogId = "30000000-0000-4000-8000-000000000746";
const catId = "30000000-0000-4000-8000-000000000747";
const widths = [390, 768, 1280];
const tabs = [
  ["Overview", "/dashboard", "Ready to use"],
  ["Offers", "/dashboard?tab=offers", "My offers"],
  ["Pets", "/dashboard?tab=pets", "Your pets"],
  ["Savings", "/dashboard?tab=savings", "Used by month"],
  ["Account Preferences", "/dashboard?tab=account", "Account Preferences"],
  ["Other", "/dashboard?tab=other", "Other"],
] as const;

const pets = [
  {
    id: dogId,
    name: "Ruby",
    species: "dog",
    breed: "Mixed breed",
    adopted_self_reported: true,
    record_status: "active",
    pet_adoption_records: [{ record_status: "verified" }],
  },
  {
    id: catId,
    name: "Milo",
    species: "cat",
    breed: null,
    adopted_self_reported: true,
    record_status: "active",
    pet_adoption_records: [],
  },
];

let serial = 0;
function claim(
  offer_title: string,
  business_name: string,
  display_state: string,
  over: Record<string, unknown> = {},
) {
  const id = String(++serial).padStart(12, "0");
  return {
    claim_id: `40000000-0000-4000-8000-${id}`,
    offer_id: `50000000-0000-4000-8000-${id}`,
    offer_title,
    business_name,
    business_logo_path: null,
    display_state,
    attribution: "pet",
    pet_id: dogId,
    pet_name: "Ruby",
    claimed_at: "2026-10-02T15:00:00Z",
    redeemed_at: null,
    available_until: null,
    ...over,
  };
}
const you = { attribution: "household", pet_id: null, pet_name: null };
const claims = [
  claim("Nail trim", "Test Groomer", "claimed", {
    available_until: "2027-01-01T17:00:00Z",
  }),
  claim("Lunch for two", "Test Cafe", "claimed", {
    ...you,
    available_until: "2027-02-20T17:00:00Z",
  }),
  claim("Dinner out", "Test Restaurant", "redeemed", {
    ...you,
    redeemed_at: "2026-12-20T17:00:00Z",
  }),
  claim("Vet visit", "Test Vet Clinic", "redeemed", {
    redeemed_at: "2026-12-19T17:00:00Z",
  }),
  claim("Full groom", "Test Groomer", "redeemed", {
    redeemed_at: "2026-12-12T17:00:00Z",
  }),
  claim("Haircut", "Test Barber", "redeemed", {
    ...you,
    redeemed_at: "2026-11-15T17:00:00Z",
  }),
  claim("Dog bed", "Test Pet Supply", "expired"),
  claim("Training class", "Test Trainer", "reversed"),
];
const feed = claims.slice(2, 4).map((item) => ({
  feed_id: `claim:${item.claim_id}`,
  item_type: "offer_claim",
  claim_id: item.claim_id,
  offer_id: item.offer_id,
  pet_id: item.pet_id,
  pet_name: item.pet_name,
  business_name: item.business_name,
  offer_title: item.offer_title,
  activity_status: "redeemed",
  claimed_at: item.claimed_at,
  redeemed_at: item.redeemed_at,
  activity_at: item.redeemed_at,
}));

type Options = {
  empty?: boolean;
  roles?: string[];
  historyDown?: () => boolean;
  paused?: Record<string, unknown>[];
  /** Changes to the stored profile and private details. */
  profile?: Record<string, unknown>;
  privateDetails?: Record<string, unknown> | null;
  privateDown?: () => boolean;
  saves?: { name: string; body: unknown }[];
};

async function open(page: Page, path: string, options: Options = {}) {
  const { empty = false, roles = ["guardian"], historyDown } = options;
  await page.clock.setFixedTime(now);
  await mockBackend(page, async (route, url, method) => {
    const name = url.split("/").at(-1)!;
    if (url === "/rest/v1/user_roles") {
      await json(
        route,
        roles.map((role_code) => ({ role_code })),
      );
    } else if (name === "pawsport_offer_history") {
      if (historyDown?.()) await json(route, { message: "offline" }, 500);
      else await json(route, empty ? [] : claims);
    } else if (name === "my_paused_claims") {
      await json(route, options.paused ?? []);
    } else if (name === "guardian_activity_feed") {
      await json(route, empty ? [] : feed);
    } else if (
      name === "save_guardian_private_details" ||
      (name === "profiles" && method === "PATCH")
    ) {
      options.saves?.push({ name, body: route.request().postDataJSON() });
      await json(route, []);
    } else if (name === "guardian_private_details") {
      if (options.privateDown?.())
        await json(route, { message: "offline" }, 500);
      else
        await json(
          route,
          options.privateDetails ? [options.privateDetails] : [],
        );
    } else if (name === "guardian_claim_code") {
      await json(route, [{ claim_id: "x", redeem_code: "NEWCODE1" }]);
    } else if (
      method === "POST" &&
      url.startsWith("/storage/v1/object/sign/")
    ) {
      await json(route, { signedURL: `/object/sign/fixture/${name}?token=x` });
    } else if (url.includes("/object/sign/fixture/")) {
      await route.fulfill({
        contentType: "image/webp",
        body: readFileSync(
          name === "avatar.webp"
            ? "public/images/placeholder/guardian-hero.webp"
            : "public/images/ruby/ruby-avatar.webp",
        ),
      });
    } else if (method !== "GET" || !url.startsWith("/rest/v1/")) {
      return false;
    } else if (name === "profiles") {
      await json(route, {
        full_name: "Rachel Tester",
        first_name: "Rachel",
        last_name: "Tester",
        phone: null,
        instagram_handle: null,
        avatar_path: empty ? null : "u/avatar.webp",
        ...options.profile,
      });
    } else if (name === "guardianships") {
      await json(
        route,
        empty
          ? []
          : pets.map((pet) => ({ relationship: "primary", pets: pet })),
      );
    } else if (name === "pet_media") {
      const list = !route.request().headers().accept?.includes("pgrst.object");
      await json(
        route,
        list
          ? [
              {
                pet_id: dogId,
                storage_bucket: "pet-photos",
                storage_path: "p/ruby.webp",
                external_url: null,
              },
            ]
          : null,
      );
    } else await json(route, []);
    return true;
  });
  // The fixed clock may be ahead of this machine's: keep the session current.
  await page.addInitScript(
    (expires) => {
      for (const [key, value] of Object.entries(window.localStorage)) {
        if (value.includes('"expires_at"'))
          window.localStorage.setItem(
            key,
            JSON.stringify({ ...JSON.parse(value), expires_at: expires }),
          );
      }
    },
    now.getTime() / 1000 + 86_400,
  );
  await page.goto(path);
  await expect(
    page.getByRole("heading", { level: 1, name: "Rachel Tester" }),
  ).toBeVisible();
}

const home = (page: Page) =>
  page.getByRole("navigation", { name: "Your home" });

async function audit(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect.soft(violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

async function shoot(page: Page, name: string) {
  const dir = process.env.SAVER_SHOTS_DIR;
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: dir ? `${dir}/${name}.png` : test.info().outputPath(`${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

test.describe("Guardian home (#746 G1)", () => {
  test.beforeEach(requireInterceptedConfig);
  test.beforeEach(async ({ page, baseURL }) => {
    expect(baseURL).toBe(APP_ORIGIN);
    resetBlocked();
    await blockEverythingElse(page);
  });
  test.afterEach(() => {
    expect(blocked, "unexpected requests were attempted").toEqual([]);
  });

  for (const width of widths) {
    test(`six tabs work by keyboard, link and back button at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, "/dashboard");
      // Fonts differ a little between systems, so ask for spare room, and check
      // the narrowest common phone too.
      for (const checked of width === 390 ? [360, 390] : [width]) {
        await page.setViewportSize({ width: checked, height: 900 });
        const spare = await home(page)
          .locator(".shell")
          .evaluate(
            (bar) =>
              bar.clientWidth -
              [...bar.children].reduce(
                (sum, tab) => sum + tab.getBoundingClientRect().width,
                0,
              ),
          );
        expect(spare, `spare tab room at ${checked}px`).toBeGreaterThan(8);
      }
      for (const [label, path, heading] of tabs) {
        const link = home(page).getByRole("link", { name: label });
        await link.press("Enter");
        await expect(page).toHaveURL(APP_ORIGIN + path);
        await expect(link).toHaveAttribute("aria-current", "page");
        await expect(link).toBeFocused();
        await expect(home(page).locator("[aria-current]")).toHaveCount(1);
        await expect(
          page.getByRole("heading", { level: 2, name: heading }),
        ).toBeVisible();
        await expect(page.locator(".loadingState")).toHaveCount(0);
        // Bare `nav` and `header` rules must not float anything over the tabs.
        expect(
          await page
            .locator(".saverPanel")
            .evaluate((panel) =>
              [...panel.querySelectorAll(".saverChips, .saverHead")].every(
                (item) =>
                  item.getBoundingClientRect().top >=
                  panel.getBoundingClientRect().top,
              ),
            ),
        ).toBe(true);
        await audit(page);
        await shoot(page, `${width}-${label.split(" ")[0]!.toLowerCase()}`);
      }
      await page.goBack();
      await expect(page).toHaveURL(APP_ORIGIN + "/dashboard?tab=account");
      await expect(
        page.getByRole("heading", { level: 2, name: "Account Preferences" }),
      ).toBeVisible();
      await page.reload();
      await expect(
        home(page).getByRole("link", { name: "Account Preferences" }),
      ).toHaveAttribute("aria-current", "page");
    });

    test(`no photo, pets or offers still gives a next step at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, "/dashboard", { empty: true });
      await expect(page.getByText("Claim your first offer")).toBeVisible();
      await expect(page.getByText("Add your photo")).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Set up your pet" }),
      ).toHaveAttribute("href", "/pets/new");
      await expect(page.getByText(/^Nothing ready yet/)).toBeVisible();
      await expect(
        page.getByRole("link", { name: /Browse all offers/ }),
      ).toHaveAttribute("href", "/marketplace");
      await audit(page);
      await shoot(page, `${width}-empty-overview`);
      for (const [label, text] of [
        ["Offers", /^No offers yet/],
        ["Pets", /^Add your pet to get/],
        ["Savings", /^No offers used yet/],
      ] as const) {
        await home(page).getByRole("link", { name: label }).click();
        await expect(page.getByText(text)).toBeVisible();
        await audit(page);
      }
    });
  }

  test("shows counts, never a dollar amount or a savings claim", async ({
    page,
  }) => {
    await open(page, "/dashboard");
    await expect(page.locator(".saverCount")).toHaveText(
      "3 offers used in December",
    );
    for (const [, path] of tabs) {
      await page.goto(path);
      await expect(page.locator(".loadingState")).toHaveCount(0);
      await expect(page.locator(".saverHome")).not.toContainText(
        /\$|\bsaved\b/i,
      );
    }
    await expect(page.locator(".saverHome")).not.toContainText(/coming/i);
  });

  test("offers filter by state and a code can be shown again", async ({
    page,
  }) => {
    await open(page, "/dashboard?tab=offers");
    const chip = (name: string) => page.getByRole("button", { name });
    await expect(chip("Ready to use (2)")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByText("Ends Jan 1, 2027, 3 days left")).toBeVisible();
    await page
      .getByRole("button", { name: "Show my code for Nail trim" })
      .click();
    await expect(page.getByText("NEWCODE1")).toBeVisible();
    await page.getByRole("button", { name: "Hide code" }).click();
    await expect(page.getByText("NEWCODE1")).toHaveCount(0);
    for (const [name, title] of [
      ["Ending this week (1)", "Nail trim"],
      ["Used (4)", "Haircut"],
      ["Expired (1)", "Dog bed"],
      ["Closed (1)", "Training class"],
    ] as const) {
      await chip(name).click();
      await expect(page.getByRole("link", { name: title })).toBeVisible();
    }
  });

  test("every earlier dashboard feature can still be reached", async ({
    page,
  }) => {
    await open(page, "/dashboard", { roles: ["guardian", "platform_admin"] });
    const link = (name: string | RegExp) =>
      page.locator("#main").getByRole("link", { name });
    await expect(link(/^Ruby\b.*Open pet profile$/)).toHaveAttribute(
      "href",
      `/pets/${dogId}`,
    );
    await expect(link("Add another pet")).toHaveAttribute("href", "/pets/new");

    await page.goto(`/dashboard?tab=pets&pet=${dogId}`);
    await expect(link("Ruby’s Offer Rewards Book")).toHaveAttribute(
      "href",
      `/pets/${dogId}/book`,
    );
    await link("Milo").click();
    await expect(
      page.getByRole("heading", { name: "Milo", exact: true }),
    ).toBeVisible();
    await expect(link("See the Royal Oak Offer Rewards Book")).toHaveAttribute(
      "href",
      "/royal-oak/book",
    );

    await page.goto("/dashboard?tab=savings");
    await expect(
      page.getByRole("heading", { name: "Savings activity timeline" }),
    ).toBeVisible();
    await expect(page.locator(".dealMoment").first()).toBeVisible();

    await page.goto("/dashboard?tab=account");
    await expect(page.getByLabel("First name")).toHaveValue("Rachel");
    await expect(page.getByLabel("Last name")).toHaveValue("Tester");
    await expect(
      page.getByRole("navigation", { name: "Your roles" }),
    ).toBeVisible();
    await expect(page.getByText("Add another role")).toBeVisible();
    await expect(link("Open: Administration")).toHaveAttribute(
      "href",
      "/administration",
    );

    await page.goto("/dashboard?tab=other");
    await expect(
      page.getByRole("heading", { name: "Your giving" }),
    ).toBeVisible();
    await expect(link(/^Get help/)).toHaveAttribute("href", "/support");
    await expect(link(/^See events/)).toHaveAttribute("href", "/events");
  });

  test("my offers can be filtered and sorted on a phone (issue 607)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "/dashboard?tab=offers");
    const rows = page.locator(".saverRowTitle");
    await expect(rows).toHaveText(["Nail trim", "Lunch for two"]);
    await page.getByLabel("Sort by").selectOption("title");
    await expect(rows).toHaveText(["Lunch for two", "Nail trim"]);
    const forWhom = page.getByRole("group", {
      name: "Who the offers are for",
    });
    await forWhom.getByRole("button", { name: /^Human items/ }).press("Enter");
    await expect(rows).toHaveText(["Lunch for two"]);
    await audit(page);
    await shoot(page, "saver-offers-filtered-390");
  });

  test("a link inside a tab moves focus to the next tab's heading", async ({
    page,
  }) => {
    await open(page, "/dashboard");
    await page.getByRole("link", { name: "My offers" }).press("Enter");
    await expect(
      page.getByRole("heading", { name: "My offers" }),
    ).toBeFocused();
  });

  test("offers that fail to load can be retried", async ({ page }) => {
    let down = true;
    await open(page, "/dashboard?tab=offers", { historyDown: () => down });
    await expect(page.getByText("Your offers didn’t load.")).toBeVisible();
    down = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("link", { name: "Nail trim" })).toBeVisible();
  });

  for (const width of widths) {
    test(`details and offer choices save by keyboard at ${width}px`, async ({
      page,
    }) => {
      const saves: Options["saves"] = [];
      await page.setViewportSize({ width, height: 900 });
      await open(page, "/dashboard?tab=account", {
        saves,
        privateDetails: {
          street_address_1: null,
          street_address_2: null,
          city: null,
          state_province: null,
          postal_code: null,
          offer_interests: ["restaurants"],
        },
      });
      const zip = page.getByLabel("ZIP code", { exact: true });
      await zip.focus();
      await page.keyboard.type("48067");
      await page.getByText("Address (optional)").focus();
      await page.keyboard.press("Enter");
      await page.getByLabel("Street address").fill("123 Example St");
      await page.getByLabel("City").fill("Royal Oak");
      await page.getByLabel("State").selectOption("MI");
      await page.getByRole("button", { name: "Help with ZIP code" }).click();
      await expect(
        page.getByText("Local matching is not live yet.", { exact: false }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Save my details" })
        .press("Enter");
      await expect(page.getByText("Details saved.")).toBeVisible();
      expect(saves).toEqual([
        {
          name: "save_guardian_private_details",
          body: {
            p_details: {
              street_address_1: "123 Example St",
              street_address_2: "",
              city: "Royal Oak",
              state_province: "MI",
              postal_code: "48067",
            },
          },
        },
        {
          name: "profiles",
          body: {
            first_name: "Rachel",
            last_name: "Tester",
            phone: null,
            instagram_handle: null,
          },
        },
      ]);

      const picker = page.getByRole("group", {
        name: "Offers I want to hear about",
      });
      await expect(picker.getByRole("button")).toHaveCount(10);
      const food = picker.getByRole("button", {
        name: "Restaurants and cafes",
      });
      await expect(food).toHaveAttribute("aria-pressed", "true");
      await food.press("Space");
      await picker.getByRole("button", { name: "Car care" }).press("Space");
      await audit(page);
      await shoot(page, `${width}-account-filled`);
      await page
        .getByRole("button", { name: "Save my choices" })
        .press("Enter");
      await expect(page.getByText("Choices saved.")).toBeVisible();
      expect(saves.at(-1)!.body).toEqual({
        p_details: { offer_interests: ["car_care"] },
      });
    });
  }

  test("a name saved as one field is suggested, never saved unseen", async ({
    page,
  }) => {
    const saves: Options["saves"] = [];
    const oneName = { first_name: null, last_name: null };
    await open(page, "/dashboard?tab=account", { saves, profile: oneName });
    await expect(
      page.getByText("We have your name as “Rachel Tester”."),
    ).toBeVisible();
    await expect(page.getByLabel("First name")).toHaveValue("Rachel");
    await expect(page.getByLabel("Last name")).toHaveValue("Tester");
    expect(saves).toEqual([]);
    await audit(page);
    await page.setViewportSize({ width: 390, height: 900 });
    await shoot(page, "390-account-check-name");
    await page.getByRole("button", { name: "Save my details" }).click();
    await expect(page.getByText("Details saved.")).toBeVisible();
    await expect(page.getByText("We have your name as")).toHaveCount(0);
  });

  test("details that fail to load cannot be overwritten", async ({ page }) => {
    let down = true;
    await open(page, "/dashboard?tab=account", { privateDown: () => down });
    await expect(page.getByText("Your details didn’t load.")).toBeVisible();
    await expect(page.getByLabel("ZIP code", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Save my choices" }),
    ).toHaveCount(0);
    down = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByLabel("ZIP code", { exact: true })).toBeVisible();
  });

  for (const width of [390, 1280])
    test(`names the codes that can't be used right now at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, "/dashboard", {
        paused: [
          {
            claim_id: "c1",
            offer_title: "Dinner for two",
            business_name: "Test Diner",
            pet_name: null,
            reason: "pledge_budget",
            works_again_on: "2027-01-01",
            expires_at: "2027-01-20T12:00:00Z",
          },
          {
            claim_id: "c2",
            offer_title: "Bath day",
            business_name: "Test Groomer",
            pet_name: "Biscuit",
            reason: "business_paused",
            works_again_on: null,
            expires_at: "2027-01-20T12:00:00Z",
          },
        ],
      });
      const notice = page
        .getByRole("status")
        .filter({ hasText: "2 of your offers can’t be used right now" });
      await expect(notice).toContainText("Your code works again on January 1.");
      await expect(notice).toContainText(
        "Test Groomer is paused on Shelter Pawtners",
      );
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/guardian-paused-${width}.png`,
        });
    });
});
