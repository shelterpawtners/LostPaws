import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";
import { MOCK_ORIGIN } from "./helpers/intercepted-backend";

// Community landing template (owner ask 2026-12-17). The same page serves
// /royal-oak and /communities/:slug: the community ShelterCARD names the local
// shelter (initials until it registers, its logo after), and every section
// fills from a public read. "Sample Town" and its shelter are synthetic
// fixtures for layout review only. Screenshots go to
// PERSONA_TOUR_DIR/community when it is set, so the PR's CI run keeps them.
const tourDir = process.env.PERSONA_TOUR_DIR
  ? join(process.env.PERSONA_TOUR_DIR, "community")
  : undefined;

const royalOakProgram = "40000000-0000-4000-8000-000000000001";
const sampleProgram = "40000000-0000-4000-8000-000000000002";
const sampleShelterOrg = "40000000-0000-4000-8000-000000000003";
const businessOrg = "40000000-0000-4000-8000-000000000004";

const royalOakListing = {
  listing_id: "40000000-0000-4000-8000-000000000010",
  display_name: "Royal Oak Animal Shelter",
  city: "Royal Oak",
  state_province: "MI",
  listing_status: "unclaimed",
  is_participating: false,
  organization_id: null,
  organization_type_code: "shelter",
};

const sampleListing = {
  listing_id: "40000000-0000-4000-8000-000000000011",
  display_name: "Sample Town Animal Shelter",
  city: "Sample Town",
  state_province: "MI",
  listing_status: "claimed",
  is_participating: true,
  organization_id: sampleShelterOrg,
  organization_type_code: "shelter",
};

const offer = (id: string, title: string) => ({
  offer_id: id,
  offer_version_id: id,
  organization_id: businessOrg,
  business_name: "Synthetic Pet Supply",
  market_side: "pets",
  title,
  summary: "Synthetic fixture offer for layout review.",
  terms: "Show your ShelterCARD before paying.",
  applicability: ["all_organization_locations"],
  scope_kind: "all",
  reward_form: "greater_value",
  standard_benefit: { kind: "percent_off", percent_bps: 1000 },
  certified_benefit: { kind: "percent_off", percent_bps: 2000 },
  ends_at: "2098-06-30T12:00:00Z",
});

const participants = [
  {
    organization_id: businessOrg,
    business_name: "Synthetic Pet Supply",
    has_public_profile: false,
    city: "Sample Town",
    state_province: "MI",
  },
  {
    organization_id: "40000000-0000-4000-8000-000000000005",
    business_name: "Synthetic Grooming Co",
    has_public_profile: false,
    city: "Sample Town",
    state_province: "MI",
  },
];

const sampleEvent = {
  id: "40000000-0000-4000-8000-000000000020",
  organization_id: null,
  audience: "pet",
  category: "adoption_event",
  title: "Synthetic adoption afternoon",
  summary: "A synthetic fixture event for layout review.",
  details: null,
  service_area: "Sample Town, MI",
  is_online: false,
  starts_at: "2098-03-14T17:00:00Z",
  ends_at: "2098-03-14T20:00:00Z",
  status: "active",
  published_at: "2026-12-01T00:00:00Z",
  image_path: null,
};

/** A synthetic round shelter logo, served from the mocked storage bucket. */
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#1f6f78"/><path d="M14 34 32 18l18 16v14H14z" fill="#f5f7fc"/><text x="32" y="45" font-size="11" text-anchor="middle" font-family="sans-serif" fill="#1f6f78">STAS</text></svg>`;

type Fixture = {
  program?: Record<string, unknown>;
  listings?: unknown[];
  offers?: unknown[];
  cityOfferIds?: string[];
  addresses?: unknown[];
  participants?: unknown[];
  events?: unknown[];
};

async function install(page: Page, fixture: Fixture) {
  await blockEverythingElse(page);
  await mockBackend(
    page,
    async (route, path, method) => {
      const rpc = path.split("/").at(-1);
      if (method === "POST" && rpc === "public_community_programs") {
        await json(route, fixture.program ? [fixture.program] : []);
      } else if (method === "POST" && rpc === "public_directory_listings") {
        expect(route.request().postDataJSON()).toMatchObject({
          p_organization_types: ["shelter"],
        });
        await json(route, fixture.listings ?? []);
      } else if (method === "POST" && rpc === "public_structured_offers") {
        await json(route, fixture.offers ?? []);
      } else if (method === "POST" && rpc === "public_city_offer_ids") {
        await json(
          route,
          (fixture.cityOfferIds ?? []).map((offer_id) => ({ offer_id })),
        );
      } else if (
        fixture.addresses &&
        method === "POST" &&
        rpc === "offer_shop_addresses"
      ) {
        await json(route, fixture.addresses);
      } else if (method === "POST" && rpc === "public_community_participants") {
        await json(route, fixture.participants ?? []);
      } else if (
        method === "POST" &&
        rpc === "public_partner_profile_details"
      ) {
        await json(route, [{ logo_path: `${sampleShelterOrg}/logo.svg` }]);
      } else if (method === "GET" && path === "/rest/v1/events") {
        await json(route, fixture.events ?? []);
      } else if (
        method === "GET" &&
        path.startsWith("/storage/v1/object/public/organization-assets/")
      ) {
        await route.fulfill({
          status: 200,
          contentType: "image/svg+xml",
          headers: { "access-control-allow-origin": "*" },
          body: logoSvg,
        });
      } else return false;
      return true;
    },
    { mockPasswordSignIn: true },
  );
}

async function capture(page: Page, name: string, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    width,
  );
  if (!tourDir) return;
  mkdirSync(tourDir, { recursive: true });
  await page.screenshot({
    path: join(tourDir, `${name}-${width}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const width of [390, 1440]) {
  test(`Royal Oak today: unregistered shelter, program not switched on (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await install(page, { listings: [royalOakListing] });
    await page.goto("/royal-oak");
    await expect(
      page.getByRole("heading", { level: 1, name: "Royal Oak Locals" }),
    ).toBeVisible();
    const card = page.getByRole("img", {
      name: /ShelterCARD, Royal Oak Locals community edition/,
    });
    await expect(card).toHaveAttribute(
      "aria-label",
      "ShelterCARD, Royal Oak Locals community edition. Local shelter: Royal Oak Animal Shelter. No local offers yet. Donations coming soon.",
    );
    // An unregistered shelter shows initials, never a logo, and the CB15 notice.
    await expect(card.locator("img.ccBadge")).toHaveCount(0);
    const shelter = page.getByRole("region", { name: "The Royal Oak shelter" });
    await expect(
      shelter.getByText("Unregistered · Listed from public sources"),
    ).toBeVisible();
    await expect(
      shelter.getByText(
        /prepared by ShelterPawtners from public sources, such as the state shelter list or the organization's own site/,
      ),
    ).toBeVisible();
    await expect(
      shelter.getByRole("link", { name: "View the shelter listing" }),
    ).toHaveAttribute(
      "href",
      `/directory?browse=listings&listing=${royalOakListing.listing_id}`,
    );
    await expect(shelter.getByText("Donations coming soon")).toBeVisible();
    await expect(
      page.getByText("No Royal Oak pet events are listed yet"),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Why community matters" }),
    ).toBeVisible();
    // "See it with Ruby": her Royal Oak edition card opens into the Book of
    // offers. Sample offers, no adoption or certification claimed, and a
    // caption beside the card (not on it) says it's an example.
    const demo = page.getByRole("region", { name: "See it with Ruby" });
    const folio = demo.getByRole("figure", {
      name: "Ruby’s Royal Oak edition ShelterCARD and Book of offers",
    });
    await expect(folio.getByText("Royal Oak edition")).toBeVisible();
    await expect(folio.getByText("Adopted from")).toHaveCount(0);
    await expect(folio.getByText("Certified Shelter Pet")).toHaveCount(0);
    await expect(
      demo.getByText("Example ShelterCARD. The offers shown are samples."),
    ).toBeVisible();
    await expect(folio.getByText(/demo/i)).toHaveCount(0);
    await expect(folio.getByText("Rescued in Detroit")).toHaveCount(1);
    await expect(
      demo.getByText(/Sample give-back to Royal Oak Animal Shelter/),
    ).toBeVisible();
    // Ruby's real photo sits on the back of the card and loads.
    const photo = folio.locator('img[alt="Photo of Ruby"]');
    await expect(photo).toHaveCount(1);
    await expect
      .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await folio
      .getByRole("button", { name: "Lift the card to see offers" })
      .click();
    const book = folio.getByRole("region", {
      name: "Offer Rewards Book",
    });
    await expect(
      book.getByRole("button", {
        name: /Redeem 20% off low-fat training treats/,
      }),
    ).toBeVisible();
    await expect(book.getByText("Fits Ruby’s diet")).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture(page, "royal-oak-today", width);
    expect(blocked).toEqual([]);
  });

  test(`Royal Oak with no program lists offers from city businesses (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const local = "40000000-0000-4000-8000-000000000040";
    await install(page, {
      listings: [royalOakListing],
      offers: [
        offer(local, "Synthetic local bath"),
        offer("40000000-0000-4000-8000-000000000041", "Offer from elsewhere"),
      ],
      cityOfferIds: [local],
    });
    await page.goto("/royal-oak");
    const offers = page.getByRole("region", { name: "Local offers" });
    await expect(offers.getByRole("article")).toHaveCount(1);
    await expect(offers.getByText("Synthetic local bath")).toBeVisible();
    await expect(page.getByText("No local program is listed")).toHaveCount(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture(page, "royal-oak-city-offers", width);
    expect(blocked).toEqual([]);
  });

  test(`Royal Oak shows the 3 newest offers and links to the rest (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const dated = (n: number) => ({
      ...offer(`40000000-0000-4000-8000-00000000005${n}`, `Local offer ${n}`),
      published_at: `2026-12-0${n}T12:00:00Z`,
    });
    const local = [1, 2, 3, 4].map(dated);
    await install(page, {
      listings: [royalOakListing],
      offers: [
        ...local,
        offer("40000000-0000-4000-8000-000000000041", "Offer from elsewhere"),
      ],
      cityOfferIds: local.map((item) => item.offer_id),
    });
    await page.goto("/royal-oak");
    const offers = page.getByRole("region", { name: "Newest local offers" });
    await expect(offers.getByRole("article")).toHaveCount(3);
    await expect(offers.getByText("Local offer 1")).toHaveCount(0);
    await capture(page, "royal-oak-newest", width);
    await offers
      .getByRole("link", { name: "See all Royal Oak offers" })
      .click();
    await expect(page).toHaveURL(/\/marketplace\?city=Royal\+Oak&state=MI/);
    await expect(page.getByRole("status")).toContainText(
      "4 listings in Royal Oak",
    );
    await expect(page.getByText("Offer from elsewhere")).toHaveCount(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture(page, "royal-oak-marketplace", width);
    await page
      .getByRole("button", { name: /Show offers from everywhere/ })
      .click();
    await expect(page.getByText("Offer from elsewhere")).toBeVisible();
    expect(blocked).toEqual([]);
  });

  test(`Marketplace map places shops around Royal Oak (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const here = "40000000-0000-4000-8000-000000000060";
    const online = "40000000-0000-4000-8000-000000000061";
    await install(page, {
      offers: [
        offer(here, "Synthetic local bath"),
        { ...offer(online, "Online only deal"), applicability: ["online"] },
      ],
      cityOfferIds: [here],
      // A public building's address, standing in for a synthetic shop.
      addresses: [
        {
          offer_id: here,
          street_address_1: "203 South Troy Street",
          city: "Royal Oak",
          state: "MI",
          postal_code: "48067",
        },
      ],
    });
    await page.goto("/marketplace?city=Royal+Oak&state=MI&channel=all");
    await page.getByRole("button", { name: "Map", exact: true }).click();
    await expect(page).toHaveURL(/view=map/);
    const map = page.getByRole("application", {
      name: /Street map of Royal Oak/,
    });
    await expect(map).toBeVisible();
    await expect(map.locator(".cityMapPin")).toHaveCount(1);
    await expect(
      page.getByText("203 South Troy Street, Royal Oak, MI 48067"),
    ).toBeVisible();
    await expect(page.getByText(/1 offer has no street address/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Directions" })).toBeVisible();
    await capture(page, "royal-oak-map", width);
    const whole = await map.getAttribute("viewBox");
    await page.getByRole("button", { name: "Show on map" }).click();
    await expect(map).not.toHaveAttribute("viewBox", whole!);
    await capture(page, "royal-oak-map-close", width);
    await map.focus();
    await page.keyboard.press("-");
    await page.getByRole("button", { name: "Show the whole city" }).click();
    await expect(map).toHaveAttribute("viewBox", whole!);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "List", exact: true }).click();
    await expect(page).not.toHaveURL(/view=map/);
    expect(blocked).toEqual([]);
  });

  test(`the template on a second community with a registered shelter (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await install(page, {
      program: {
        program_id: sampleProgram,
        name: "Sample Town Locals",
        summary: null,
        city: "Sample Town",
        state_province: "MI",
        operated_by: "ShelterPawtners",
        steward_credit: null,
        steward_organization_id: null,
        steward_has_public_profile: false,
      },
      listings: [sampleListing],
      offers: [
        offer("40000000-0000-4000-8000-000000000030", "Synthetic food offer"),
        offer("40000000-0000-4000-8000-000000000031", "Synthetic grooming"),
      ],
      participants,
      events: [sampleEvent],
    });
    await page.goto("/communities/sample-town");
    await expect(
      page.getByRole("heading", { level: 1, name: "Sample Town Locals" }),
    ).toBeVisible();
    const card = page.getByRole("img", { name: /community edition/ });
    await expect(card).toHaveAttribute(
      "aria-label",
      /Local shelter: Sample Town Animal Shelter\. 2 local offers\./,
    );
    // A registered shelter's own logo appears on the card.
    await expect(card.locator("img.ccBadge")).toHaveAttribute(
      "src",
      `${MOCK_ORIGIN}/storage/v1/object/public/organization-assets/${sampleShelterOrg}/logo.svg`,
    );
    await expect(
      page.getByRole("region", { name: "Local offers" }).getByRole("article"),
    ).toHaveCount(2);
    await expect(
      page
        .getByRole("region", { name: "Pawtners in Sample Town Locals" })
        .getByText("Synthetic Grooming Co"),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: sampleEvent.title }),
    ).toHaveAttribute("href", `/events/${sampleEvent.id}`);
    await expect(
      page.getByText("Unregistered · Listed from public sources"),
    ).toHaveCount(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture(page, "sample-town-template", width);
    expect(blocked).toEqual([]);
  });

  test(`Royal Oak with a switched-on program (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await install(page, {
      program: {
        program_id: royalOakProgram,
        name: "Royal Oak Locals",
        summary: null,
        city: "Royal Oak",
        state_province: "MI",
        operated_by: "ShelterPawtners",
        steward_credit: null,
        steward_organization_id: null,
        steward_has_public_profile: false,
      },
      listings: [royalOakListing],
      offers: [
        offer("40000000-0000-4000-8000-000000000032", "Synthetic food offer"),
      ],
      participants,
    });
    await page.goto("/royal-oak");
    await expect(
      page.getByRole("link", { name: "Open the Royal Oak Offer Rewards Book" }),
    ).toHaveAttribute("href", "/royal-oak/book");
    await expect(
      page.getByRole("img", { name: /1 local offer\./ }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture(page, "royal-oak-program", width);
    expect(blocked).toEqual([]);
  });

  test(`News list (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await install(page, {});
    await page.goto("/news");
    await expect(
      page.getByRole("heading", { level: 1, name: "News" }),
    ).toBeVisible();
    await expect(page.getByText("Latest", { exact: true })).toBeVisible();
    const first = page.getByRole("listitem").filter({ hasText: "Latest" });
    await first.getByRole("link").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/news\/[a-z0-9-]+$/);
    await page.goBack();
    await expect(
      page.getByRole("heading", { level: 1, name: "News" }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await capture(page, "news", width);
    expect(blocked).toEqual([]);
  });
}

test("an unknown community slug shows a plain not-found page", async ({
  page,
}) => {
  await install(page, {});
  await page.goto("/communities/no-such-place");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "We could not find that community",
    }),
  ).toBeVisible();
  await page.goto("/communities/royal-oak");
  await expect(page).toHaveURL(/\/royal-oak$/);
  expect(blocked).toEqual([]);
});
