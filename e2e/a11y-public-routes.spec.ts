import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  installDirectoryFixtures,
  partners,
} from "./helpers/directory-fixtures";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

const widths = [390, 768, 1280] as const;
const findings =
  "https://github.com/shelterpawtners/LostPaws/issues/598#issuecomment-7767525364";
const routesWithLabelMismatch = new Set(["/participate", "/store"]);
const partnerPath = "/partners/" + partners[0].organization_id;
const fixtureRoutes = new Set(["/directory", "/marketplace", partnerPath]);

// Public entry points and content pages, with sample routes for fixture-backed views.
const publicRoutes = [
  "/",
  "/about",
  "/accessibility",
  "/adopted",
  "/care-network",
  "/contact",
  "/data-deletion",
  "/directory",
  "/ecosystem",
  "/events",
  "/faq",
  "/forgot-password",
  "/give",
  "/hero-vendor",
  "/how-it-works",
  "/impact",
  "/learn",
  "/learn/adoption-savings",
  "/learn/passport",
  "/learn/savings-explorer",
  "/login",
  "/lost-and-found",
  "/lostpaws",
  "/marketplace",
  "/news",
  "/participate",
  "/participate/animal-welfare-networks",
  "/participate/guardians",
  "/participate/human-businesses",
  "/participate/pet-businesses",
  "/participate/retailers-and-sponsors",
  "/participate/shelters-and-rescues",
  "/participate/technology-providers",
  "/participate/veterinary-practices",
  "/participate/volunteers-and-community",
  "/partners",
  partnerPath,
  "/passport",
  "/press",
  "/rave",
  "/register",
  "/register?type=guardian",
  "/register?type=petbiz",
  "/register?type=shelter",
  "/reset-password",
  "/royal-oak",
  "/royal-oak/animal-shelter",
  "/sevenstars",
  "/shelter-report-card",
  "/sheltercard",
  "/shelters",
  "/sitemap",
  "/store",
  "/support",
  "/terms",
];

async function openPublicRoute(page: Page, route: string) {
  if (fixtureRoutes.has(route)) {
    await installDirectoryFixtures(page);
  } else {
    resetBlocked();
    await blockEverythingElse(page);
    await mockBackend(
      page,
      async (request, path, method) => {
        if (
          method === "POST" &&
          path === "/rest/v1/rpc/public_directory_listings"
        ) {
          await json(request, []);
          return true;
        }
        if (method === "GET" && path === "/rest/v1/store_products") {
          await json(request, []);
          return true;
        }
        return false;
      },
      { mockPasswordSignIn: true },
    );
  }

  const loaded =
    route === "/shelters"
      ? page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
            "/rest/v1/rpc/public_directory_listings",
        )
      : Promise.resolve();
  await page.goto(route);
  await expect(page).toHaveURL((url) => url.pathname + url.search === route);
  const heading = page.getByRole("main").getByRole("heading", { level: 1 });
  await expect(heading.first()).toBeVisible();
  await expect(heading.first()).not.toHaveText(/page not found/i);
  await loaded;
  if (route === "/directory" || route === "/marketplace") {
    await expect(
      page
        .getByRole("main")
        .getByRole("link", { name: "Fern Pet Care", exact: true })
        .first(),
    ).toBeVisible();
  } else if (route === partnerPath) {
    await expect(heading).toHaveText("Fern Pet Care");
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

test.beforeEach(() => requireInterceptedConfig());
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of widths) {
  test.describe(`public routes at ${width}px`, () => {
    test.describe.configure({ mode: "parallel" });
    test.use({ viewport: { width, height: 900 }, reducedMotion: "reduce" });

    for (const route of publicRoutes) {
      test(`${route} passes WCAG 2.2 AA axe rules`, async ({ page }, info) => {
        test.fixme(
          routesWithLabelMismatch.has(route),
          `axe label-content-name-mismatch: ${findings}`,
        );
        await openPublicRoute(page, route);
        const audit = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        const violations = audit.violations.map(({ id, nodes }) => ({
          id,
          targets: nodes.map(({ target }) => target),
        }));
        if (violations.length) {
          await info.attach("axe-violations", {
            body: JSON.stringify(violations, null, 2),
            contentType: "application/json",
          });
        }
        expect(violations).toEqual([]);
      });
    }

    test("keyboard navigation reaches the destination landmark", async ({
      page,
    }) => {
      await openPublicRoute(page, "/");

      const shelters = page
        .getByRole("contentinfo")
        .getByRole("link", { name: "Find a shelter", exact: true });
      await shelters.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(shelters).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/shelters$/);
      await expect(page.getByRole("main")).toBeFocused();
    });
  });
}

for (const width of [360, 390]) {
  test.describe(`public route overflow at ${width}px`, () => {
    test.describe.configure({ mode: "parallel" });
    test.use({ viewport: { width, height: 900 }, reducedMotion: "reduce" });

    for (const route of publicRoutes) {
      test(`${route} fits the viewport`, async ({ page }) => {
        await openPublicRoute(page, route);
        const { pageWidth, viewportWidth } = await page.evaluate(() => ({
          pageWidth: document.documentElement.scrollWidth,
          viewportWidth: document.documentElement.clientWidth,
        }));
        expect(pageWidth).toBeLessThanOrEqual(viewportWidth);
      });
    }
  });
}
