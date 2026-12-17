import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { blocked, resetBlocked } from "./helpers/intercepted-harness";
import {
  installFixtures,
  offerPath,
  offerTitle,
} from "./helpers/r4-responsive-fixtures";

const hosted = process.env.PLAYWRIGHT_HOSTED_QA === "true";

test("structured offers omit the retired third-party source badge", async ({
  page,
}, info) => {
  test.skip(
    info.config.metadata.interceptedBackend !== true,
    "Uses the isolated Marketplace fixture.",
  );
  resetBlocked();
  await installFixtures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/marketplace");

  const marketplace = page.locator('[data-marketplace-concept="compact"]');
  const offerLink = page.getByRole("link", {
    name: offerTitle,
    exact: true,
  });
  const card = marketplace.getByRole("article").filter({ has: offerLink });
  await expect(card.getByText("Pets", { exact: true })).toBeVisible();
  await expect(
    card.getByText("Official third-party source", { exact: true }),
  ).toHaveCount(0);

  await card.getByRole("link", { name: offerTitle, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${offerPath}$`));
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: offerTitle })).toBeVisible();
  await expect(
    main.getByRole("heading", { name: "Terms", exact: true }),
  ).toBeVisible();
  await expect(
    main.getByText("Official third-party source", { exact: true }),
  ).toHaveCount(0);
  expect(blocked).toEqual([]);
});

for (const width of [390, 1280]) {
  test(`certified filter works from the URL and keyboard at ${width}px`, async ({
    page,
  }, info) => {
    test.skip(
      info.config.metadata.interceptedBackend !== true,
      "Uses the isolated Marketplace fixture.",
    );
    resetBlocked();
    await installFixtures(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/marketplace?audience=certified");
    const filter = page.getByRole("button", {
      name: "Certified Shelter Pet rewards",
    });
    await expect(filter).toHaveAttribute("aria-pressed", "true");
    await filter.press("Enter");
    await expect(filter).toHaveAttribute("aria-pressed", "false");
    await expect(page).not.toHaveURL(/audience=certified/);
    await filter.press("Enter");
    await expect(page).toHaveURL(/audience=certified/);
    // Let the pressed-state colour transition finish so axe measures the
    // settled colours, not a frame mid-transition (flaked at 390px). Only
    // CSS transitions: looping animations elsewhere on the page never finish.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    expect(blocked).toEqual([]);
  });
}

test.describe("Premium Marketplace experience", () => {
  test.skip(
    !hosted,
    "Set PLAYWRIGHT_HOSTED_QA=true for hosted Marketplace QA.",
  );
  test.describe.configure({ timeout: 120_000 });

  test("structured offer discovery, empty state and terms remain usable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/marketplace");

    const marketplace = page.locator('[data-marketplace-concept="compact"]');
    await expect(marketplace).toBeVisible();
    await expect(marketplace.locator(".marketCompactCount")).toBeVisible();
    await expect(marketplace.locator(".offerCard").first()).toBeVisible();

    const hasPhoneOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    );
    expect(
      hasPhoneOverflow,
      "Marketplace must not overflow the phone viewport",
    ).toBe(false);

    const search = marketplace.getByLabel("Search current offers");
    await search.fill("no-listing-should-match-this-value");
    await expect(
      marketplace.getByRole("heading", {
        name: "No current offers match that search.",
      }),
    ).toBeVisible();

    await marketplace.getByRole("button", { name: "Clear filters" }).click();
    const card = marketplace.locator(".offerCard").first();
    await expect(card).toBeVisible();

    await marketplace.getByRole("button", { name: "Filters and sort" }).click();
    const filters = page.getByRole("dialog");
    await filters.getByRole("button", { name: "List", exact: true }).click();
    await expect(
      filters.getByRole("button", { name: "List", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await filters.getByRole("button", { name: "Close" }).click();

    const detail = card.getByRole("heading").getByRole("link");
    const title = (await detail.innerText()).trim();
    await search.fill(title);
    await marketplace
      .getByRole("link", { name: title, exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/offers\/structured\/[0-9a-f-]+$/i);
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      main.getByRole("heading", { name: "Terms", exact: true }),
    ).toBeVisible();

    for (const viewport of [
      { width: 768, height: 1024 },
      { width: 1440, height: 1000 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/marketplace");
      await expect(page.locator(".offerCard").first()).toBeVisible();
      const hasOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1,
      );
      expect(
        hasOverflow,
        `Marketplace must not overflow at ${viewport.width}px`,
      ).toBe(false);
    }
  });
});
