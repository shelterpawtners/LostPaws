import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// R5.16 home polish: four short hooks, mobile first. A light hero that stands
// apart from the dark header, how the card opens its book of offers, where
// you fit, and the mission. Visitors who are not signed in get a phone dock
// with the core pages. Public page, no backend. Screenshots go to
// PERSONA_TOUR_DIR/home when it is set, for the PR's visual evidence.
const tourDir = process.env.PERSONA_TOUR_DIR
  ? join(process.env.PERSONA_TOUR_DIR, "home")
  : null;
const sizes = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
];

async function openHome(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "ShelterCARD is the best value in pet care.",
    }),
  ).toBeVisible();
}

function luminance(rgb: string) {
  const [r, g, b] = (rgb.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const size of sizes) {
  test(`home hooks work at ${size.name} width`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openHome(page);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // Four hooks, in order, then the RAVE Shelter pointer.
    await expect(page.locator("main h2")).toHaveText([
      "Everyone wins.",
      "Your card opens a book of offers.",
      "More adoptions that last. Fewer avoidable deaths in shelters.",
      "Our community initiative for shelter support, everywhere.",
    ]);

    // The hero stands apart from the dark header: light against dark.
    const [header, hero] = await Promise.all(
      ["header.siteHeader", ".hhHero"].map((sel) =>
        page
          .locator(sel)
          .evaluate((el) => getComputedStyle(el).backgroundColor),
      ),
    );
    expect(luminance(hero) - luminance(header)).toBeGreaterThan(0.8);

    // And its headline is readable: dark ink on that light hero.
    const headline = await page
      .getByRole("heading", { level: 1 })
      .evaluate((el) => getComputedStyle(el).color);
    expect(luminance(hero) - luminance(headline)).toBeGreaterThan(0.6);

    // The promise, Ruby's card and Book of offers, and the two main actions.
    const heroSection = page.locator(".hhHero");
    await expect(
      heroSection.getByRole("figure", {
        name: "Ruby’s Royal Oak edition ShelterCARD and Book of offers",
      }),
    ).toBeVisible();
    await expect(
      heroSection.getByText(
        "Example ShelterCARD. The offers shown are samples.",
      ),
    ).toBeVisible();
    await expect(
      heroSection.getByRole("link", { name: "See what you get" }),
    ).toHaveAttribute("href", "/participate/guardians");
    await expect(
      heroSection.getByRole("link", { name: "Browse offers" }),
    ).toHaveAttribute("href", "/marketplace");
    await expect(page.locator('main a[href^="/register"]')).toHaveCount(0);

    // Three steps, and the card opening its book of offers.
    await expect(page.locator(".hhSteps h3")).toHaveCount(3);
    await expect(
      page.locator(".hhHow").getByRole("link", {
        name: "How the ShelterCARD works",
      }),
    ).toHaveAttribute("href", "/sheltercard");

    // Everyone wins: one row per persona, Guardians first.
    await expect(page.locator(".hhRole strong")).toHaveText([
      "Guardians",
      "Shelters and rescues",
      "Local businesses and vets",
      "Your community",
    ]);
    await expect(
      page.getByText(/Shelter donations are coming soon/),
    ).toBeVisible();

    // The public dock shows on phones only.
    const dock = page.getByRole("navigation", { name: "Quick links" });
    if (size.width < 768) {
      await expect(dock.getByRole("link")).toHaveText([
        "Offers",
        "ShelterCARD",
        "Guardians",
        "Sign in",
      ]);
      for (const link of await dock.getByRole("link").all()) {
        const box = await link.boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
    } else {
      await expect(dock).toBeHidden();
    }

    const axe = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      axe.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);

    if (tourDir) {
      mkdirSync(tourDir, { recursive: true });
      await page.screenshot({
        path: join(tourDir, `home-${size.width}-top.png`),
        animations: "disabled",
      });
      await page.screenshot({
        path: join(tourDir, `home-${size.width}-full.png`),
        fullPage: true,
        animations: "disabled",
      });
    }
  });
}

test("the dock takes a phone visitor to the offers", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  const dock = page.getByRole("navigation", { name: "Quick links" });
  await dock.getByRole("link", { name: "Offers" }).click();
  await expect(page).toHaveURL(/\/marketplace$/);
  await expect(dock.locator("[aria-current=page]")).toHaveText("Offers");
  // The footer keeps clear of the dock.
  await expect(page.locator(".u1Footer")).toHaveAttribute(
    "data-role-dock",
    "true",
  );
});

test("the hero card lifts to open the Book of offers, and the loop can be paused", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHome(page);
  const folio = page.locator(".hhHero").getByRole("figure", {
    name: "Ruby’s Royal Oak edition ShelterCARD and Book of offers",
  });
  const lift = folio.getByRole("button", {
    name: "Lift the card to see offers",
  });
  await lift.click();
  await expect(
    folio.getByRole("button", { name: "Close the card" }),
  ).toHaveAttribute("aria-expanded", "true");
  await expect(
    folio.getByRole("region", { name: "Offer Rewards Book" }),
  ).toBeVisible();

  const how = page.locator(".hhHow");
  await how.scrollIntoViewIfNeeded();
  const video = how.locator("video");
  await expect(video).toHaveAttribute(
    "poster",
    /sheltercard-booklet-poster\.webp$/,
  );
  await expect(video).toHaveAttribute("preload", "none");
  const pause = how.getByRole("button", { name: "Pause" });
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await pause.click();
  await expect(how.getByRole("button", { name: "Play" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("reduced motion shows a still card and a still book", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(
    page.locator(".hhHero").getByTestId("sheltercard-folio"),
  ).toBeVisible();
  const how = page.locator(".hhHow");
  await expect(how.locator("video")).toHaveCount(0);
  await expect(
    how.getByRole("img", { name: /lifts up like a cover/ }),
  ).toHaveAttribute("src", /sheltercard-booklet-poster\.webp$/);
});

test("sections moved off the home page are kept on other pages", async ({
  page,
}) => {
  await page.goto("/participate/guardians");
  await expect(
    page.getByRole("heading", { level: 1, name: /Your ShelterCARD/ }),
  ).toBeVisible();

  await page.goto("/how-it-works");
  for (const name of [
    "How it all works.",
    "Free to join. Businesses fund the rewards.",
    "Start with who you are.",
  ])
    await expect(page.getByRole("heading", { name })).toBeVisible();

  await page.goto("/participate");
  await expect(
    page.getByRole("heading", { name: "What we’re building next." }),
  ).toBeVisible();
});
