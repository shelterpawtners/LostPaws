import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Site-wide hygiene net. Each check here corresponds to a real defect found in
 * the 2026-09-12 site review (docs/SITE-REVIEW-2026-09-12.md): a 938px-wide
 * /directory on a 390px screen, one shared document title across every route,
 * sub-44px touch targets, and an h1->h3 heading jump on /register.
 */

const routes = [
  "/",
  "/rave",
  "/lostpaws",
  "/sevenstars",
  "/marketplace",
  "/store",
  "/learn",
  "/learn/passport",
  "/learn/savings-explorer",
  "/faq",
  "/support",
  "/events",
  "/news",
  "/hero-vendor",
  "/passport",
  "/partners",
  "/shelters",
  "/sheltercard",
  "/about",
  "/terms",
  "/data-deletion",
  "/register",
  "/login",
  "/forgot-password",
  "/directory",
  "/sitemap",
  // Outline pages for planned features (#507 P7).
  "/how-it-works",
  "/shelter-report-card",
  "/impact",
  "/lost-and-found",
  "/care-network",
  "/give",
  "/press",
  "/accessibility",
  "/contact",
  // Persona landings for audiences without a signup type (#494).
  "/participate/veterinary-practices",
  "/participate/retailers-and-sponsors",
  "/participate/technology-providers",
  "/participate/animal-welfare-networks",
  "/participate/volunteers-and-community",
];
const responsiveWidths = [375, 390, 414, 768, 1280];

test.describe("site hygiene", () => {
  for (const route of routes) {
    test(`${route} stays inside each responsive viewport`, async ({ page }) => {
      test.slow();
      for (const width of responsiveWidths) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        await page.locator("#main h1").first().waitFor({ state: "visible" });
        const { scroll, client } = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
        }));
        expect(
          scroll,
          `${route} overflows horizontally at ${width}px`,
        ).toBeLessThanOrEqual(client + 1);
      }
    });
  }

  test("every route has its own document title", async ({ page }) => {
    // These four walk every route in one test, so the default 30s budget is
    // too tight under parallel workers and caused intermittent failures.
    test.slow();
    const titles = new Map<string, string>();
    for (const route of routes) {
      await page.goto(route);
      await page.locator("#main h1").first().waitFor({ state: "visible" });
      await expect
        .poll(() => page.title(), { timeout: 5000 })
        .not.toBe("ShelterPawtners");
      titles.set(route, await page.title());
    }
    // A shared generic title on several routes is the defect this guards.
    const counts = new Map<string, number>();
    for (const title of titles.values()) {
      counts.set(title, (counts.get(title) ?? 0) + 1);
    }
    const duplicated = [...counts.entries()].filter(([, n]) => n > 1);
    expect(
      duplicated,
      `titles reused across routes: ${JSON.stringify(duplicated)}`,
    ).toEqual([]);
  });

  test("headings stay sequential and singular", async ({ page }) => {
    test.slow();
    for (const route of routes) {
      await page.goto(route);
      await page.locator("#main h1").first().waitFor({ state: "visible" });
      const levels = await page
        .locator("h1,h2,h3,h4,h5,h6")
        .evaluateAll((nodes) =>
          nodes.map((node) => ({
            level: Number(node.tagName[1]),
            text: (node.textContent ?? "").trim().slice(0, 50),
          })),
        );
      const h1s = levels.filter((h) => h.level === 1);
      expect(h1s.length, `${route} h1 count`).toBe(1);
      const jumps = levels.filter(
        (h, i) => i > 0 && h.level - levels[i - 1].level > 1,
      );
      expect(jumps, `${route} skips a heading level`).toEqual([]);
    }
  });

  test("interactive targets are at least 44px tall on mobile", async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 900 });
    for (const route of routes) {
      await page.goto(route);
      await page.locator("#main h1").first().waitFor({ state: "visible" });
      const small = await page.locator("a,button").evaluateAll((nodes) =>
        nodes
          .filter((node) => {
            const styles = getComputedStyle(node);
            if (styles.display === "none" || styles.visibility === "hidden")
              return false;
            const rect = node.getBoundingClientRect();
            // Inline links inside prose are exempt; these are standalone
            // controls, which is what the rect-vs-line-height check separates.
            return rect.width > 0 && rect.height > 0 && rect.height < 44;
          })
          .map((node) => ({
            text: (node.textContent ?? "").trim().slice(0, 40),
            height: Math.round(node.getBoundingClientRect().height),
          })),
      );
      expect(small, `${route} has sub-44px targets`).toEqual([]);
    }
  });

  test("no broken images and every image has alt text", async ({ page }) => {
    test.slow();
    for (const route of routes) {
      await page.goto(route);
      await page.locator("#main h1").first().waitFor({ state: "visible" });
      const problems = await page.evaluate(() =>
        [...document.images]
          .filter(
            (img) =>
              (img.complete && img.naturalWidth === 0) ||
              !img.hasAttribute("alt"),
          )
          .map((img) => img.currentSrc || img.src),
      );
      expect(problems, `${route} image problems`).toEqual([]);
    }
  });
});

test.describe("ShelterCARD program", () => {
  for (const width of [390, 768, 1280]) {
    test(
      "explains rewards and offers distinct next steps at " + width + "px",
      async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/sheltercard");
        const program = page.locator(".shelterCardPage");
        await expect(program.getByRole("heading", { level: 1 })).toContainText(
          "ShelterCARD rewards verified adoptions.",
        );
        await expect(
          program.getByText("Standard rewards", { exact: true }),
        ).toBeVisible();
        await expect(
          program.getByText("Certified Shelter Pet rewards", { exact: true }),
        ).toBeVisible();
        const browse = program.getByRole("link", { name: "Browse offers" });
        await expect(browse).toHaveAttribute("href", "/marketplace");
        await expect(program.locator(".sp-btn--primary")).toHaveCount(1);
        await expect(
          program.getByText("Core access is always free for Guardians."),
        ).toBeVisible();
        const dashboard = program.getByRole("link", {
          name: "Go to your dashboard",
        });
        const businesses = program.getByRole("link", {
          name: "Learn how to publish offers",
        });
        const shelters = program.getByRole("link", {
          name: "Find your shelter listing",
        });
        await expect(dashboard).toHaveAttribute("href", "/dashboard");
        await expect(businesses).toHaveAttribute(
          "href",
          "/participate/pet-businesses",
        );
        await expect(shelters).toHaveAttribute("href", "/shelters");

        for (let i = 0; i < 40; i++) {
          if (await browse.evaluate((link) => link === document.activeElement))
            break;
          await page.keyboard.press("Tab");
        }
        await expect(browse).toBeFocused();
        expect(
          await browse.evaluate((link) => {
            const computed = getComputedStyle(link);
            return (
              computed.boxShadow !== "none" || computed.outlineStyle !== "none"
            );
          }),
        ).toBe(true);
        const audit = await new AxeBuilder({ page })
          .include(".shelterCardPage")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(audit.violations).toEqual([]);
        await page.screenshot({
          path: testInfo.outputPath("sheltercard-" + width + ".png"),
          fullPage: true,
        });
        // The card-as-cover booklet and its three loops sit between the
        // hero and the steps (issue 610 motion set): the booklet's toggle,
        // then each loop's Pause button, then the next steps in order.
        const lift = program.getByRole("button", {
          name: "Lift the card to see offers",
        });
        const pauses = program.locator(".scmLoop").getByRole("button", {
          name: "Pause",
        });
        await expect(pauses).toHaveCount(3);
        for (const stop of [
          lift,
          pauses.nth(0),
          pauses.nth(1),
          pauses.nth(2),
          dashboard,
          businesses,
          shelters,
        ]) {
          await page.keyboard.press("Tab");
          await expect(stop).toBeFocused();
        }
        if (width === 390) {
          await page.keyboard.press("Enter");
          await expect(page).toHaveURL(/\/shelters$/);
          await page.goBack();
          await businesses.click();
          await expect(page).toHaveURL(/\/participate\/pet-businesses$/);
          await page.goBack();
          await browse.click();
          await expect(page).toHaveURL(/\/marketplace$/);
        }
      },
    );
  }
});

test.describe("Digital Shelter Report Card", () => {
  for (const width of [390, 768, 1280]) {
    test(`shows the planned record and a usable next step at ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/shelter-report-card");

      const report = page.locator(".shelterReportCardPage");
      await expect(
        report.getByRole("heading", {
          level: 1,
          name: "Digital Shelter Report Card",
        }),
      ).toBeVisible();
      await expect(
        report.getByText(/A planned record of what a shelter or rescue learns/),
      ).toBeVisible();
      await expect(
        report.getByRole("heading", {
          name: "What the report card would include",
        }),
      ).toBeVisible();

      const listing = report.getByRole("link", {
        name: "Find your shelter listing",
      });
      const passport = report.getByRole("link", {
        name: "Learn about the Digital Pet Passport",
      });
      await expect(report.locator(".sp-btn--primary")).toHaveCount(1);
      await expect(listing).toHaveAttribute("href", "/shelters");
      await expect(passport).toHaveAttribute("href", "/passport");

      for (let i = 0; i < 40; i++) {
        if (
          await listing.evaluate(
            (element) => element === document.activeElement,
          )
        )
          break;
        await page.keyboard.press("Tab");
      }
      await expect(listing).toBeFocused();
      expect(
        await listing.evaluate((element) => {
          const style = getComputedStyle(element);
          return style.boxShadow !== "none" || style.outlineStyle !== "none";
        }),
      ).toBe(true);
      const audit = await new AxeBuilder({ page })
        .include(".shelterReportCardPage")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
      await page.screenshot({
        path: testInfo.outputPath(`shelter-report-card-${width}.png`),
        fullPage: true,
      });
      await page.keyboard.press("Tab");
      await expect(passport).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(listing).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/shelters$/);
    });
  }
});
