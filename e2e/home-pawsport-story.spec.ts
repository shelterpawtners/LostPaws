import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// PawsPort P5 (#558): the home page banner (the Pet PawsPort lands and opens)
// and "The next big thing in your local pet community" carousel. Public page,
// no backend needed. Lean smoke per the owner's R5.5 testing exception.
const sizes = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
];

async function openHome(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Adopting saves a shelter pet/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "The next big thing in your local pet community",
    }),
  ).toBeVisible();
}

for (const size of sizes) {
  test(`home PawsPort story works at ${size.name} width`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openHome(page);

    // No horizontal overflow from the book or the carousel.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // Features are labelled Today or Planned; lost-pet lookup is Planned.
    const story = page.getByRole("region", {
      name: "A pet’s life with a PawsPort",
    });
    await expect(story.getByText("Planned").first()).toBeVisible();

    // Keyboard: the next button moves one step; hidden slides are inert.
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

    await story.getByRole("button", { name: "Go to step 7" }).click();
    await expect(
      story.getByRole("heading", {
        name: "If they are ever lost, they get home faster.",
      }),
    ).toBeVisible();

    // The last step invites people in.
    await story.getByRole("button", { name: "Go to step 9" }).click();
    await expect(
      story.getByRole("button", { name: "Share ShelterPawtners" }),
    ).toBeVisible();
    await expect(
      story.getByRole("link", { name: "Invite your shelter" }),
    ).toHaveAttribute("href", "/participate/shelters-and-rescues");
    await expect(
      story.getByRole("link", { name: "Invite a local business" }),
    ).toHaveAttribute("href", "/participate/pet-businesses");
    await expect(next).toBeDisabled();

    const axe = await new AxeBuilder({ page })
      .include(".hpBanner")
      .include(".hpNetwork")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      axe.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
  });
}

test("reduced motion shows a still, open PawsPort with no autoplay", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  const banner = page.locator(".hpBanner");
  await banner.scrollIntoViewIfNeeded();
  await expect(banner).toHaveClass(/is-landed/);
  await expect(banner.locator(".ppStage")).toHaveClass(/is-open/);
  await expect(banner.getByRole("button", { name: "Pause" })).toHaveCount(0);
  const animation = await page
    .locator(".hpChapter.is-on")
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
});

test("the banner can be paused and a step chosen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHome(page);
  const banner = page.locator(".hpBanner");
  await banner.scrollIntoViewIfNeeded();
  await banner.getByRole("button", { name: "Pause" }).click();
  await banner
    .getByRole("button", { name: /The Certified Shelter Pet Stamp/ })
    .click();
  await expect(
    banner.getByRole("button", { name: /The Certified Shelter Pet Stamp/ }),
  ).toHaveAttribute("aria-current", "step");
  await expect(banner.getByRole("button", { name: "Play" })).toBeVisible();
});
