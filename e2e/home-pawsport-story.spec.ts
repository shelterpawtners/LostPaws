import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// R5.6 (#558): the home page tells one story. The working pet profile is the
// hero, then business Pawtners, the standard and Shelter Certified PawsPorts
// side by side, how the pet profile works, and where each role fits. Sections
// that left the home page live on other pages. Public pages, no backend.
const sizes = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
];

async function openHome(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Adoption now has rewards." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /How the ShelterCARD works/ }),
  ).toBeVisible();
}

for (const size of sizes) {
  test(`home story works at ${size.name} width`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openHome(page);

    // No horizontal overflow from the books or the carousel.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // The hook and the 3D ShelterCARD lead (issue 610 motion set); the call
    // to action goes to a landing page.
    const hero = page.locator(".hhHero");
    await expect(
      hero.getByRole("img", { name: "Biscuit’s ShelterCARD" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "A punch for every offer you redeem.",
      }),
    ).toBeVisible();
    await expect(
      hero.getByRole("link", { name: "See what you get" }),
    ).toHaveAttribute("href", "/participate/guardians");
    await expect(page.locator('main a[href^="/register"]')).toHaveCount(0);

    // Standard and Shelter Certified PawsPorts, side by side.
    const two = page.locator(".hhTwo");
    await expect(
      two.getByRole("figure", { name: /^Pet profile For every pet/ }),
    ).toBeVisible();
    await expect(
      two.getByRole("figure", { name: /^ShelterCARD/ }),
    ).toBeVisible();

    // Where you fit: Guardians and pets, then shelters, then partners.
    await expect(page.locator(".hhFitRole h3")).toHaveText([
      "Guardians and pets",
      "Shelters and rescues",
      "Vets, businesses and partners",
    ]);

    // The network story: keyboard, inert hidden slides, Today and Planned.
    const story = page.getByRole("region", {
      name: "A pet’s life with a pet profile",
    });
    await expect(story.getByText("Planned").first()).toBeVisible();
    const next = story.getByRole("button", { name: "Next step" });
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(story.getByText("Step 2", { exact: true })).toBeVisible();
    await expect(
      story.getByRole("heading", { name: "Adopted, and verified." }),
    ).toBeVisible();
    await expect(story.getByText("Today").first()).toBeVisible();
    const first = story.locator(".hpChapter").first();
    await expect(first).toBeHidden();
    await expect(first).toHaveAttribute("inert", "");
    await page.keyboard.press("ArrowRight");
    await expect(story.getByText("Step 3", { exact: true })).toBeVisible();
    await story.getByRole("button", { name: "Go to step 9" }).click();
    await expect(
      story.getByRole("link", { name: "Invite your shelter" }),
    ).toHaveAttribute("href", "/participate/shelters-and-rescues");
    await expect(next).toBeDisabled();

    const axe = await new AxeBuilder({ page })
      .include(".hhHero")
      .include(".hhPunch")
      .include(".hhPawtners")
      .include(".hhTwo")
      .include(".hpNetwork")
      .include(".hhFit")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      axe.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
  });
}

test("the hero ShelterCARD turns and the punch loop can be paused", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHome(page);
  const card = page.locator(".hhHero .scmDepth--spin");
  await expect(card).toBeVisible();
  const turn = await card
    .locator(".scmDepth__slab")
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(turn).not.toBe("none");

  const band = page.locator(".hhPunch");
  await band.scrollIntoViewIfNeeded();
  const video = band.locator("video");
  await expect(video).toHaveAttribute(
    "poster",
    /sheltercard-punch-poster\.webp$/,
  );
  await expect(video).toHaveAttribute("preload", "none");
  await expect(band.locator("img")).toHaveCount(0);
  const pause = band.getByRole("button", { name: "Pause" });
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await pause.click();
  await expect(band.getByRole("button", { name: "Play" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("reduced motion shows a still card and a still punch loop", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  const hero = page.locator(".hhHero");
  const slab = await hero
    .locator(".scmDepth__slab")
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(slab).toBe("none");
  const band = page.locator(".hhPunch");
  await expect(band.locator("video")).toHaveCount(0);
  await expect(
    band.getByRole("img", { name: /A hole punch presses the fifth house/ }),
  ).toHaveAttribute("src", /sheltercard-punch-poster\.webp$/);
  await expect(band.getByRole("button", { name: "Pause" })).toHaveCount(0);
  const animation = await page
    .locator(".hpChapter.is-on")
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
});

test("sections moved off the home page are kept on other pages", async ({
  page,
}) => {
  await page.goto("/participate/guardians");
  await expect(
    page.getByRole("heading", { level: 1, name: /Your ShelterCARD/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Pet profile: one record that follows your pet.",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Built to be trusted." }),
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
