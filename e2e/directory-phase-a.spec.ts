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

// Directory Phase A: navigation, three views, drill-down and offer links.
const partners = [
  {
    organization_id: "20000000-0000-4000-8000-0000000000a1",
    business_name: "Fern Pet Care",
    description: "Grooming and day care for adopted dogs and cats.",
    city: "Royal Oak",
    state: "MI",
    business_model: "physical",
    participation_state: "Registered",
  },
  {
    organization_id: "20000000-0000-4000-8000-0000000000a2",
    business_name: "Alder Online Supply",
    description: "Food and supplies delivered across Michigan.",
    city: null,
    state: null,
    business_model: "online",
    participation_state: "Active partner",
  },
  {
    organization_id: "20000000-0000-4000-8000-0000000000a3",
    business_name: "Birch Mobile Vet Services With A Long Business Name",
    description: "Mobile wellness visits.",
    city: "Ferndale",
    state: "MI",
    business_model: "mobile",
    participation_state: "Registered",
  },
];
const unpublishedOrg = "20000000-0000-4000-8000-0000000000b9";
const offer = (id: string, organization_id: string, business_name: string) => ({
  offer_id: id,
  offer_version_id: id,
  organization_id,
  business_name,
  market_side: "pets",
  title: `${business_name} savings`,
  summary: "A synthetic marketplace listing.",
  terms: "Show the private code before paying.",
  applicability: ["all_organization_locations"],
  scope_kind: "all",
  scope_item_names: [],
  reward_form: "standard_only",
  open_ended: true,
  standard_benefit: { kind: "percent_off", percent_bps: 1000 },
});

async function install(page: Page) {
  resetBlocked();
  await blockEverythingElse(page);
  await mockBackend(
    page,
    async (route, path, method) => {
      const endpoint = path.split("/").at(-1);
      if (method !== "POST") return false;
      if (endpoint === "public_partner_directory") {
        await json(route, partners);
        return true;
      }
      if (endpoint === "public_partner_profile_details") {
        const { p_organization_id } = route.request().postDataJSON();
        const partner = partners.find(
          (row) => row.organization_id === p_organization_id,
        );
        await json(
          route,
          partner && {
            business_name: partner.business_name,
            description: partner.description,
            business_model: partner.business_model,
            participation_state: partner.participation_state,
            social_links: [],
            locations: [],
            hours: [],
          },
        );
        return true;
      }
      if (endpoint === "public_structured_offers") {
        await json(route, [
          offer(
            "30000000-0000-4000-8000-0000000000a1",
            partners[0].organization_id,
            partners[0].business_name,
          ),
          offer(
            "30000000-0000-4000-8000-0000000000b9",
            unpublishedOrg,
            "Unpublished Kennel",
          ),
        ]);
        return true;
      }
      if (endpoint === "public_partner_impact_summary") {
        await json(route, null);
        return true;
      }
      return false;
    },
    { mockPasswordSignIn: true },
  );
}

async function expectNoOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow, `${label}: horizontal page overflow`).toBeLessThanOrEqual(0);
}

async function axeViolations(page: Page) {
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return scan.violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map(({ target }) => target),
  }));
}

test.beforeEach(() => requireInterceptedConfig());
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1024, 1280]) {
  test(`Directory views fit and pass axe at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    await install(page);
    await page.goto("/directory");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("3 businesses");

    for (const view of ["Tiles", "List", "Table"]) {
      await page
        .getByRole("group", { name: "Directory view" })
        .getByRole("button", { name: view })
        .click();
      // The chosen view stays visibly selected (dark fill, white text).
      await expect(
        page.getByRole("button", { name: view, pressed: true }),
      ).toHaveCSS("background-color", "rgb(19, 33, 59)");
      if (view !== "Tiles")
        await expect(page).toHaveURL(
          new RegExp(`[?&]view=${view.toLowerCase()}`),
        );
      await expect(
        page.getByRole("link", { name: "Fern Pet Care" }),
      ).toBeVisible();
      await expectNoOverflow(page, `${view} at ${width}px`);
      expect
        .soft(await axeViolations(page), `${view} at ${width}px`)
        .toEqual([]);
    }
  });
}

test("Directory is in the primary navigation on mobile and desktop", async ({
  page,
}) => {
  await install(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await nav.getByRole("link", { name: "Directory", exact: true }).click();
  await expect(page).toHaveURL(/\/directory$/);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await nav.getByRole("link", { name: "Directory", exact: true }).click();
  await expect(page).toHaveURL(/\/directory$/);
});

test("Directory table sorts, search filters and rows open the profile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await install(page);
  await page.goto("/directory?view=table");
  const firstRowName = page.locator("tbody tr").first().locator("th");
  await expect(firstRowName).toHaveText("Alder Online Supply");
  const nameHeader = page.getByRole("columnheader", { name: "Name" });
  await expect(nameHeader).toHaveAttribute("aria-sort", "ascending");
  await nameHeader.getByRole("button").click();
  await expect(nameHeader).toHaveAttribute("aria-sort", "descending");
  await expect(firstRowName).toHaveText(/^Fern Pet Care/);
  await page
    .getByRole("columnheader", { name: "How they serve" })
    .getByRole("button")
    .click();
  await expect(firstRowName).toHaveText(/^Birch Mobile/);

  await page
    .getByRole("searchbox", { name: "Search by business name" })
    .fill("fern");
  await expect(page).toHaveURL(/[?&]q=fern/);
  await expect(page.getByRole("status")).toHaveText("1 business");
  // A shared link restores both the view and the search.
  await page.reload();
  await expect(page.getByRole("status")).toHaveText("1 business");
  await page.getByRole("link", { name: "Fern Pet Care" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/partners/${partners[0].organization_id}$`),
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Fern Pet Care" }),
  ).toBeVisible();
});

test("Offer business names link only to published profiles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page);
  await page.goto("/marketplace");
  const published = page
    .locator(".marketProvider")
    .getByRole("link", { name: "Fern Pet Care" });
  await expect(published).toHaveAttribute(
    "href",
    `/partners/${partners[0].organization_id}`,
  );
  await expect(
    page
      .locator(".marketProvider", { hasText: "Unpublished Kennel" })
      .getByRole("link"),
  ).toHaveCount(0);

  await page.getByRole("link", { name: /Fern Pet Care savings/ }).click();
  // The detail page leads with the business identity block (R5 design system).
  const detailLink = page
    .locator(".marketDetailHead")
    .getByRole("link", { name: "Fern Pet Care" });
  await detailLink.click();
  await expect(page).toHaveURL(
    new RegExp(`/partners/${partners[0].organization_id}$`),
  );
});
