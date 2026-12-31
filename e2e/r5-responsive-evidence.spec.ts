import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { MOCK_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  json,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";
import { installDirectoryFixtures } from "./helpers/directory-fixtures";
import {
  installFixtures,
  offerBusinessLogoPath,
  offerId,
  organization,
  offerPath,
  offerTitle,
  pet,
} from "./helpers/r4-responsive-fixtures";

// Run a batch with --grep @x1 (Guardian), @x2 (Partner), or @x3 (public):
// npx playwright test -c e2e/intercepted.config.ts r5-responsive-evidence.spec.ts --grep @x1
const widths = [360, 390, 768, 1024, 1280, 1440];
const managedTitle =
  "Weekend grooming savings for long-haired dogs at the Fern Pet Care grooming studio";
const expiry = "2098-06-30T23:30:00Z";
const petPath = `/pets/${pet.id}`;

type Screen = {
  id: string;
  path: string;
  ready: (page: Page) => Promise<void>;
};

function heading(page: Page, name: string | RegExp) {
  return expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

const batches = {
  "@x1": [
    {
      id: "guardian-dashboard",
      path: "/dashboard",
      ready: async (page) => {
        await expect(
          page.getByRole("link", {
            name: new RegExp(`^${pet.name}\\b.*Open pet profile$`),
          }),
        ).toBeVisible();
        await page
          .getByRole("navigation", { name: "Your home" })
          .getByRole("link", { name: "Account Preferences" })
          .press("Enter");
        const roles = page.getByRole("navigation", { name: "Your roles" });
        await expect(roles).toBeVisible();
        const addRole = roles.getByText("Add another role", { exact: true });
        await expect(addRole).toBeVisible();
        expect((await addRole.boundingBox())!.height).toBeGreaterThanOrEqual(
          44,
        );
        const intro = page.getByRole("heading", { level: 1 }).locator("..");
        const [introBox, rolesBox] = await Promise.all([
          intro.boundingBox(),
          roles.boundingBox(),
        ]);
        expect(
          rolesBox!.y,
          "Role chooser overlays the header",
        ).toBeGreaterThanOrEqual(introBox!.y + introBox!.height);
        const toggle = roles.locator("button[aria-controls]");
        if (await toggle.isVisible()) {
          await toggle.press("Enter");
          await expect(toggle).toHaveAttribute("aria-expanded", "true");
          await expect(roles.locator(".accountSectionNavChevron")).toHaveCSS(
            "transition-duration",
            "0s",
          );
          await toggle.press("Escape");
          await expect(toggle).toHaveAttribute("aria-expanded", "false");
          await expect(toggle).toBeFocused();
          await toggle.blur();
        }
      },
    },
    {
      id: "guardian-account",
      path: "/dashboard",
      ready: async (page) => {
        await expect(
          page.getByRole("link", {
            name: new RegExp(`^${pet.name}\\b.*Open pet profile$`),
          }),
        ).toBeVisible();
        const mobileMenu = page.getByRole("button", { name: "Open menu" });
        if (await mobileMenu.isVisible()) await mobileMenu.press("Enter");
        await page.getByLabel("Open account menu").press("Enter");
        await expect(page.getByText("ShelterPawtners account")).toBeVisible();
      },
    },
    { id: "pawsport", path: petPath, ready: (page) => heading(page, pet.name) },
    {
      id: "offer-as-claimed",
      path: petPath,
      ready: async (page) => {
        const disclosure = page.getByText("As claimed", { exact: true });
        await disclosure.press("Enter");
        await expect(disclosure).toBeFocused();
        await expect(page.getByText("Original terms apply.")).toBeVisible();
      },
    },
    {
      id: "add-pet",
      path: "/pets/new",
      ready: async (page) => {
        await expect(page).toHaveURL(/\/onboarding\/guardian$/);
        await expect(page.getByLabel("Pet name")).toBeEditable();
      },
    },
    {
      id: "private-claim-code",
      path: offerPath,
      ready: async (page) => {
        await heading(page, offerTitle);
        const tile = page.locator(".marketDetailHead .spBizTile");
        if (page.viewportSize()?.width === 390) {
          await expect(tile).toHaveText("FP");
        } else {
          const logo = tile.locator("img");
          await expect(logo).toHaveAttribute("alt", "");
          await expect
            .poll(() =>
              logo.evaluate((image: HTMLImageElement) => image.naturalWidth),
            )
            .toBeGreaterThan(0);
          await expect(logo).toHaveCSS("object-fit", "contain");
        }
        // press() does not wait for a disabled button, so a key sent while
        // eligibility is still loading would be lost.
        const getCode = page.getByRole("button", { name: "Get my code" });
        await expect(getCode).toBeEnabled();
        await getCode.press("Enter");
        await expect(
          page.getByRole("heading", { name: "Your private code" }),
        ).toBeFocused();
      },
    },
  ],
  "@x2": [
    {
      id: "partner-profile",
      path: "/business",
      ready: async (page) => {
        await expect(page.getByLabel("Public description")).toBeEditable();
        const steps = page.getByRole("navigation", {
          name: "Partner profile steps",
        });
        await steps.getByRole("button", { name: "Next step" }).press("Enter");
        await expect(
          steps.getByRole("button", { name: "Business hours" }),
        ).toHaveAttribute("aria-current", "step");
        await expect(
          page.getByRole("heading", { name: "Business hours" }),
        ).toBeFocused();
        await steps
          .getByRole("button", { name: "Previous step" })
          .press("Enter");
        await expect(page.getByLabel("Public description")).toBeEditable();
      },
    },
    {
      id: "manage-offers",
      path: "/partner/offers",
      ready: async (page) => {
        const row = page
          .getByRole("listitem")
          .filter({ has: page.getByRole("heading", { name: managedTitle }) });
        await expect(row.getByText("Live", { exact: true })).toBeVisible();
        if (page.viewportSize()!.width < 640)
          await row
            .getByRole("button", { name: "Details for " + managedTitle })
            .press("Enter");
        await expect(row.getByText("Live version 2")).toBeVisible();
        const history = row.getByText("Offer change history", { exact: true });
        await history.press("Enter");
        await expect(history).toBeFocused();
        await expect(row.getByText("No activity recorded.")).toBeVisible();
      },
    },
    {
      id: "offer-builder",
      path: "/partner/offers",
      ready: async (page) => {
        await page
          .getByRole("button", { name: "Create structured offer" })
          .press("Enter");
        await expect(
          page.getByRole("heading", { name: "Who it’s for" }),
        ).toBeVisible();
      },
    },
    {
      id: "offer-preview",
      path: "/partner/offers",
      ready: async (page) => {
        if (page.viewportSize()!.width < 640)
          await page
            .getByRole("button", { name: "Details for " + managedTitle })
            .press("Enter");
        await page
          .getByRole("button", { name: "View offer " + managedTitle })
          .press("Enter");
        await expect(
          page.getByRole("heading", { name: "Offer preview" }),
        ).toBeVisible();
        await expect(
          page.getByRole("heading", { name: managedTitle }),
        ).toBeVisible();
      },
    },
    {
      id: "redemption-entry",
      path: "/redeem",
      ready: async (page) => {
        await expect(
          page.getByRole("textbox", { name: "Customer’s code" }),
        ).toBeEditable();
        await expect(
          page.getByRole("button", { name: "Check code" }),
        ).toBeDisabled();
      },
    },
    {
      id: "redemption-link",
      path: "/redeem/K7QF-9M2X",
      ready: async (page) => {
        await expect(
          page.getByRole("heading", { name: offerTitle }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Mark as used" }),
        ).toBeEnabled();
      },
    },
    {
      id: "validated-redemption",
      path: "/redeem",
      ready: async (page) => {
        const code = page.getByRole("textbox", {
          name: "Customer’s code",
        });
        await code.fill("K7QF-9M2X");
        await code.press("Enter");
        const confirm = page.getByRole("button", {
          name: "Mark as used",
        });
        const optional = page.getByText("Add sale details (optional)", {
          exact: true,
        });
        const evidence = page.getByLabel("Receipt or note");
        await expect(confirm).toBeVisible();
        await expect(evidence).toBeHidden();
        expect((await confirm.boundingBox())!.y).toBeLessThan(
          (await optional.boundingBox())!.y,
        );
        await optional.press("Enter");
        await expect(optional).toBeFocused();
        await expect(evidence).toBeEditable();
        await optional.press("Enter");
        await expect(evidence).toBeHidden();
        await expect(confirm).toHaveCSS(
          "transition-duration",
          /^0s(?:,s*0s)*$/,
        );
      },
    },
  ],
  "@x3": [
    {
      id: "ecosystem",
      path: "/ecosystem",
      ready: (page) => heading(page, "Make shelter adoption easier to choose."),
    },
    {
      id: "participate",
      path: "/participate",
      ready: (page) => heading(page, "Ways to participate"),
    },
    {
      id: "guardian-participation",
      path: "/participate/guardians",
      ready: (page) =>
        heading(page, "Your ShelterCARD: card, pet profile and offers in one."),
    },
    {
      id: "adoption-savings",
      path: "/learn/adoption-savings",
      ready: async (page) => {
        await heading(page, "Adoption savings calculator");
        await page
          .getByRole("button", { name: "Use the worked example" })
          .press("Enter");
        await page
          .getByRole("button", { name: "Calculate estimates" })
          .press("Enter");
        await expect(page.getByText(/Estimates calculated for/)).toBeVisible();
      },
    },
    {
      id: "royal-oak",
      path: "/royal-oak",
      ready: (page) => heading(page, "Royal Oak Locals"),
    },
    {
      id: "royal-oak-shelter",
      path: "/royal-oak/animal-shelter",
      ready: (page) => heading(page, "Royal Oak Animal Shelter"),
    },
    {
      id: "directory",
      path: "/directory",
      ready: async (page) => {
        await expect(
          page.getByRole("link", { name: "Fern Pet Care" }),
        ).toBeVisible();
        const filters = page.getByText("Filters", { exact: true });
        await filters.press("Enter");
        await expect(filters).toBeFocused();
        await expect(page.getByLabel("City")).toBeEditable();
        const table = page.getByRole("button", { name: "Table", exact: true });
        await table.press("Enter");
        await expect(table).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByRole("table")).toBeVisible();
      },
    },
    {
      id: "support",
      path: "/support",
      ready: (page) => heading(page, "How can we help?"),
    },
    {
      id: "rave",
      path: "/rave",
      ready: (page) =>
        expect(
          page.getByRole("link", { name: "Browse offers for Human Guardians" }),
        ).toBeVisible(),
    },
    {
      id: "lostpaws",
      path: "/lostpaws",
      ready: async (page) => {
        await heading(page, "Discover Pawtners that support shelter adoption.");
        const browse = page.getByRole("link", {
          name: "Browse Pawtner offers",
        });
        await expect(browse).toBeVisible();
        expect((await browse.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await expect(browse).toHaveCSS("transition-duration", "0s");
      },
    },
    {
      id: "login",
      path: "/login",
      ready: (page) => heading(page, "Sign in to ShelterPawtners"),
    },
    {
      id: "register",
      path: "/register?type=guardian",
      ready: (page) => heading(page, "Join free as a shelter pet Guardian"),
    },
    {
      id: "forgot-password",
      path: "/forgot-password",
      ready: (page) => heading(page, "Reset your password"),
    },
    {
      id: "expired-recovery",
      path: "/reset-password",
      ready: (page) => heading(page, "Recovery link unavailable"),
    },
  ],
} satisfies Record<string, Screen[]>;

async function installClaimHistory(page: Page) {
  await page.route(
    `${MOCK_ORIGIN}/rest/v1/rpc/pawsport_offer_history`,
    async (route) => {
      // Let the context fixture answer CORS preflight and household reads.
      if (
        route.request().method() !== "POST" ||
        route.request().postDataJSON().p_attribution !== "pet"
      )
        return route.fallback();
      await json(route, [
        {
          claim_id: "r5-evidence-claim",
          attribution: "pet",
          display_state: "claimed",
          business_name: "Evidence business",
          pet_id: pet.id,
          pet_name: pet.name,
          offer_title: offerTitle,
          claimed_at: "2026-12-06T12:00:00Z",
          status: "claimed",
          offer_terms: "Original terms apply.",
          offer_open_ended: true,
          tier_applied: "standard",
          benefit: { kind: "percent_off", percent_bps: 1000 },
        },
      ]);
    },
  );
}

test.describe.configure({ mode: "parallel" });
test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

async function installManagedOffer(page: Page) {
  const mock = MOCK_ORIGIN + "/rest/v1";
  await page.route(
    (url) => url.href.startsWith(mock + "/offers?"),
    (route) =>
      json(route, [
        {
          id: offerId,
          title: managedTitle,
          status: "active",
          image_path: null,
          market_side: "pets",
          current_version_id: offerId,
          scopes: [{ scope_kind: "all" }],
          versions: [
            {
              id: offerId,
              title: managedTitle,
              version_number: 2,
              status: "published",
              ends_at: expiry,
            },
          ],
        },
      ]),
  );
  await page.route(mock + "/rpc/structured_offer_history", (route) =>
    json(route, []),
  );
  await page.route(mock + "/rpc/structured_offer_change_events", (route) =>
    json(route, []),
  );
  await page.route(mock + "/rpc/preview_structured_offer", (route) =>
    json(route, [
      {
        ready: true,
        issues: [],
        offer: {
          title: managedTitle,
          business_name: organization.public_name,
          market_side: "pets",
          applicability: ["all_organization_locations"],
          scope_kind: "all",
          ends_at: expiry,
          reward_form: "standard_only",
          standard_benefit: { kind: "percent_off", percent_bps: 1000 },
        },
      },
    ]),
  );
}

for (const [tag, screens] of Object.entries(batches)) {
  for (const screen of screens) {
    for (const width of widths) {
      test(`${screen.id} at ${width}px`, { tag }, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        if (tag === "@x3") {
          await installDirectoryFixtures(page);
        } else {
          if (screen.id === "private-claim-code") {
            await installFixtures(page, [], false, offerBusinessLogoPath);
            const logoUrl =
              MOCK_ORIGIN +
              "/storage/v1/object/public/organization-assets/" +
              offerBusinessLogoPath;
            await page.route(logoUrl, (route) =>
              width === 390
                ? route.fulfill({ status: 404 })
                : route.fulfill({
                    contentType: "image/png",
                    body: Buffer.from(
                      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG3sAAAAASUVORK5CYII=",
                      "base64",
                    ),
                  }),
            );
          } else {
            await installFixtures(page);
          }
          if (screen.id === "offer-as-claimed") await installClaimHistory(page);
          if (tag === "@x2" && screen.path === "/partner/offers")
            await installManagedOffer(page);
        }

        await page.goto(screen.path);
        await screen.ready(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });

        if (tag === "@x2") await page.evaluate(() => window.scrollTo(0, 0));

        // CI skips the screenshot evidence except on release pull requests
        // (E2E_EVIDENCE=1); the assertions below always run.
        if (process.env.E2E_EVIDENCE !== "0") {
          const screenshot = `${screen.id}-${width}.png`;
          await page.screenshot({
            path: info.outputPath(screenshot),
            fullPage: true,
            animations: "disabled",
          });
          await info.attach(screenshot, {
            path: info.outputPath(screenshot),
            contentType: "image/png",
          });
        }

        const overflow = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
        }));
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        const findings = violations.map(({ id, impact, nodes }) => ({
          id,
          impact,
          nodes: nodes.map(({ target, failureSummary }) => ({
            target,
            failureSummary,
          })),
        }));
        await info.attach("responsive evidence", {
          body: JSON.stringify(
            { path: screen.path, width, overflow, findings },
            null,
            2,
          ),
          contentType: "application/json",
        });
        expect(
          overflow.document,
          "Document scrolls horizontally",
        ).toBeLessThanOrEqual(overflow.viewport);
        expect(findings).toEqual([]);
      });
    }
  }
}
