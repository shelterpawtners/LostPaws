import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  blocked,
  requireInterceptedConfig,
} from "./helpers/intercepted-harness";

import {
  installDirectoryFixtures,
  partners,
} from "./helpers/directory-fixtures";

// Directory Phase A: navigation, three views, drill-down and offer links.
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
    await installDirectoryFixtures(page);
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
  await installDirectoryFixtures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  // #551: Directory sits in the Community menu.
  await nav.getByText("Community", { exact: true }).click();
  await nav.getByRole("link", { name: "Directory", exact: true }).click();
  await expect(page).toHaveURL(/\/directory$/);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await nav.getByText("Community", { exact: true }).click();
  await nav.getByRole("link", { name: "Directory", exact: true }).click();
  await expect(page).toHaveURL(/\/directory$/);
});

test("Directory table sorts, search filters and rows open the profile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await installDirectoryFixtures(page);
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
  await installDirectoryFixtures(page);
  await page.goto("/marketplace");
  const published = page
    .locator(".marketProvider")
    .getByRole("link", { name: "Fern Pet Care" });
  await expect(published).toHaveAttribute(
    "href",
    `/partners/${partners[0].organization_id}`,
  );
  const unpublished = page.locator(".marketProvider", {
    hasText: "Unpublished Kennel",
  });
  await expect(unpublished.getByRole("link")).toHaveCount(0);
  await expect(
    page
      .locator(".offerCard", { hasText: "Unpublished Kennel" })
      .locator(".spBizTile"),
  ).toHaveText("UK");

  const marketplaceCard = page.locator(".offerCard", {
    has: page.getByRole("link", { name: /Fern Pet Care savings/ }),
  });
  await expectLoadedLogo(marketplaceCard);

  await page.getByRole("link", { name: /Fern Pet Care savings/ }).click();
  // The detail page leads with the business identity block (R5 design system).
  const detailLink = page
    .locator(".marketDetailHead")
    .getByRole("link", { name: "Fern Pet Care" });
  await expectLoadedLogo(page.locator(".marketDetailHead"));
  await detailLink.click();
  await expect(page).toHaveURL(
    new RegExp(`/partners/${partners[0].organization_id}$`),
  );
  await expectLoadedLogo(page.locator(".spPartnerHead"));
});

async function expectLoadedLogo(container: Locator) {
  const image = container.locator(":is(.spBizTile, .dirMonogram) img");
  await image.scrollIntoViewIfNeeded();
  await expect(image).toHaveAttribute("alt", "");
  await expect(image).toHaveCSS("object-fit", "contain");
  await expect(image).toHaveJSProperty("naturalWidth", 24);
}

test("Directory tiles and rows display the logo or initials", async ({
  page,
}) => {
  await installDirectoryFixtures(page);
  await page.goto("/directory");

  for (const view of ["Tiles", "List"]) {
    const toggle = page.getByRole("button", { name: view, exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expectLoadedLogo(
      page.getByRole("listitem").filter({
        has: page.getByRole("link", { name: "Fern Pet Care" }),
      }),
    );
    const noLogo = page.getByRole("listitem").filter({
      has: page.getByRole("link", { name: "Alder Online Supply" }),
    });
    await expect(noLogo.locator(".spBizTile, .dirMonogram")).toHaveText("AO");
  }

  const name = page.getByRole("link", { name: "Fern Pet Care" });
  await name.focus();
  await expect(name).toBeFocused();
  await name.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Fern Pet Care", exact: true }),
  ).toBeVisible();
});
