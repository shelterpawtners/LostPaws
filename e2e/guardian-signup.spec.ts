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
import {
  applySitePolicy,
  expectImageLoads,
} from "./helpers/site-content-policy";

// Issue 598: Guardian sign-up gets the same short, find-first entry as
// shelters (#597) and Pawtners (#588). Every backend call is answered here;
// runs only under e2e/intercepted.config.ts.

const petId = "40000000-0000-4000-8000-000000000598";
const shelterId = "20000000-0000-4000-8000-000000000598";
const shelterRow = {
  listing_id: shelterId,
  display_name: "Fern Animal Shelter",
  category: "Animal welfare",
  city: "Royal Oak",
  state_province: "MI",
  postal_code: "48067",
  public_phone: "248-555-0100",
  website_url: "",
  listing_status: "unclaimed",
  is_participating: false,
  organization_id: null,
  organization_type_code: "shelter",
};

type Writes = { pets: unknown[]; verifications: unknown[] };

async function install(page: Page): Promise<Writes> {
  const writes: Writes = { pets: [], verifications: [] };
  let requested = false;
  await mockBackend(page, async (route, path, method) => {
    if (path.endsWith("/rpc/save_guardian_onboarding_pet")) {
      writes.pets.push(route.request().postDataJSON());
      await json(route, petId);
    } else if (path.endsWith("/rpc/public_directory_listings")) {
      const body = route.request().postDataJSON() ?? {};
      const q = String(body.p_query ?? "").toLowerCase();
      const found = "fern animal shelter".includes(q) ? [shelterRow] : [];
      await json(
        route,
        found.map((row) => ({
          ...row,
          total_count: found.length,
          shelter_count: found.length,
          rescue_count: 0,
        })),
      );
    } else if (path.endsWith("/rpc/public_directory_listing")) {
      await json(route, [
        { ...shelterRow, public_email: "adopt@example.test" },
      ]);
    } else if (path.endsWith("/rpc/request_adoption_verification")) {
      writes.verifications.push(route.request().postDataJSON());
      requested = true;
      await json(route, null);
    } else if (
      path.endsWith("/adoption_verification_requests") &&
      method === "GET"
    ) {
      await json(
        route,
        requested
          ? {
              id: "50000000-0000-4000-8000-000000000598",
              shelter_name: "Fern Animal Shelter",
              shelter_contact_name: null,
              shelter_email: "adopt@example.test",
              shelter_phone: "248-555-0100",
              shelter_website_or_social: null,
              approximate_adoption_date: null,
              response_adoption_date: null,
              responder_name: null,
              responder_role: null,
              status: "submitted",
              token_expires_at: null,
              reminder_count: 0,
            }
          : null,
      );
    } else return false;
    return true;
  });
  return writes;
}

const evidence = process.env.GUARDIAN_EVIDENCE_DIR;
async function shot(page: Page, name: string, info: test.TestInfo) {
  await page.screenshot({
    path: evidence ? `${evidence}/${name}.png` : info.outputPath(`${name}.png`),
    fullPage: true,
  });
}

async function noAxeViolations(page: Page) {
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
}

test.describe("Guardian sign-up (issue 598)", () => {
  test.beforeEach(requireInterceptedConfig);

  test.beforeEach(async ({ page }) => {
    resetBlocked();
    await blockEverythingElse(page);
  });

  test.afterEach(() => {
    expect(blocked, "unexpected requests were attempted").toEqual([]);
  });

  test("the account page names the Guardian, stays free and makes no savings claim", async ({
    page,
  }) => {
    await page.goto("/register?type=guardian");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Join free as a shelter pet Guardian",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(/Free for Guardians, with no payment card/),
    ).toBeVisible();
    await expect(page.locator("main")).not.toContainText(
      /useful savings|save money|guaranteed/i,
    );
    await expect(page.locator("main .sp-btn--primary")).toHaveCount(1);
    // Keyboard: the form is reachable in order and ends at the primary action.
    await page.getByLabel("First name").focus();
    for (const label of ["Last name", "Email address", "Password"]) {
      await page.keyboard.press("Tab");
      if (label === "Password") {
        await expect(
          page.getByLabel("Password", { exact: true }),
        ).toBeFocused();
      } else await expect(page.getByLabel(label)).toBeFocused();
    }
    await noAxeViolations(page);
  });

  for (const width of [390, 768, 1280]) {
    test(`adds a pet, then asks the shelter to confirm at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const writes = await install(page);
      await page.goto("/onboarding/guardian");
      await expect(
        page.getByRole("heading", { level: 1, name: "Add your pet" }),
      ).toBeVisible();
      // DESIGN.md: no eyebrow above the heading, one violet action per view.
      await expect(page.locator("main .eyebrow")).toHaveCount(0);
      await expect(page.locator("main .sp-btn--primary")).toHaveCount(1);
      await noAxeViolations(page);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);

      await page.getByLabel("Pet name").fill("Biscuit");
      await page.getByLabel("Species").selectOption("dog");
      // Keyboard: Tab from species passes the optional photo to the action.
      await page
        .getByRole("button", { name: "Save and continue" })
        .press("Enter");
      const title = page.getByRole("heading", {
        level: 1,
        name: "Where did you adopt Biscuit?",
      });
      await expect(title).toBeFocused();
      expect(writes.pets).toHaveLength(1);
      expect(writes.pets[0]).toMatchObject({
        p_name: "Biscuit",
        p_species: "dog",
      });
      await expect(
        page.getByText("Biscuit’s profile is started."),
      ).toBeVisible();
      await expect(page.locator("main")).toContainText("ShelterCARD offers");
      await expect(page.locator("main .sp-btn--primary")).toHaveCount(1);
      await expect(
        page.getByRole("link", { name: "Go to your dashboard" }),
      ).toHaveAttribute("href", "/dashboard");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      await noAxeViolations(page);

      // W-009: shelter and date first, contact details closed until needed.
      const contact = page.getByText("Shelter contact details");
      await expect(page.getByLabel("Approximate adoption date")).toBeVisible();
      await expect(page.getByLabel("Shelter email")).toBeHidden();
      await contact.press("Enter");
      await expect(page.getByLabel("Shelter email")).toBeVisible();
      await contact.press("Enter");

      await page.getByLabel("Find your shelter or rescue").fill("fern");
      await page
        .getByRole("button", { name: /^Use Fern Animal Shelter/ })
        .click();
      await expect(page.getByLabel("Shelter or rescue name")).toHaveValue(
        "Fern Animal Shelter",
      );
      await page.getByRole("checkbox").check();
      await page
        .getByRole("button", { name: "Request shelter verification" })
        .click();
      await expect(page.getByText("What happens next")).toBeVisible();
      expect(writes.verifications).toHaveLength(1);
      expect(writes.verifications[0]).toMatchObject({
        p_pet_id: petId,
        p_shelter_name: "Fern Animal Shelter",
      });
      // Once asked, the dashboard becomes the one primary action.
      await expect(
        page.locator("main .sp-btn--primary", {
          hasText: "Go to your dashboard",
        }),
      ).toHaveCount(1);
    });
  }

  test("a chosen photo previews under the site's content policy", async ({
    page,
  }) => {
    await install(page);
    await applySitePolicy(page);
    await page.goto("/onboarding/guardian");
    await page.getByLabel(/Add a photo/).setInputFiles({
      name: "biscuit.png",
      mimeType: "image/png",
      buffer: await page.screenshot(),
    });
    await expect(page.getByText("biscuit.png")).toBeVisible();
    await expectImageLoads(page.locator(".gfPhotoPreview"));
  });

  test("a failed save is announced and can be retried", async ({ page }) => {
    await mockBackend(page, async (route, path) => {
      if (!path.endsWith("/rpc/save_guardian_onboarding_pet")) return false;
      await json(route, { message: "QA simulated save failure" }, 500);
      return true;
    });
    await page.goto("/onboarding/guardian");
    await page.getByLabel("Pet name").fill("Retry");
    await page.getByLabel("Species").selectOption("cat");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Unable to save your pet. QA simulated save failure",
    );
    await expect(
      page.getByRole("button", { name: "Save and continue" }),
    ).toBeEnabled();
    await expect(page).toHaveURL(/\/onboarding\/guardian$/);
  });

  test("a new Guardian keeps the offer they came from through sign-up", async ({
    page,
  }) => {
    const offer = "/offers/structured/40000000-0000-4000-8000-000000000607";
    const redirects: (string | null)[] = [];
    await mockBackend(
      page,
      async (route, path) => {
        if (path !== "/auth/v1/signup") return false;
        redirects.push(
          new URL(route.request().url()).searchParams.get("redirect_to"),
        );
        // Email confirmation is on: an account with no session yet.
        await json(route, {
          id: "90000000-0000-4000-8000-000000000607",
          email: "new@example.invalid",
          identities: [{ id: "email" }],
        });
        return true;
      },
      { mockPasswordSignIn: true },
    );
    await page.goto(`/login?next=${encodeURIComponent(offer)}`);
    await page
      .getByRole("link", { name: "New here? Join free and come back" })
      .click();
    await page.getByLabel("First name").fill("Sam");
    await page.getByLabel("Last name").fill("Guardian");
    await page.getByLabel("Email address").fill("new@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("long-enough-1");
    await page.getByLabel("Confirm password").fill("long-enough-1");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(
      page.getByRole("heading", { name: "Check your email" }),
    ).toBeVisible();
    await expect(page.getByText("go back to where you were")).toBeVisible();
    expect(redirects).toEqual([`${new URL(page.url()).origin}${offer}`]);
  });

  for (const width of [390, 768, 1280]) {
    test(`evidence: Guardian path at ${width} px`, async ({ page }, info) => {
      test.skip(!evidence, "Set GUARDIAN_EVIDENCE_DIR to capture evidence.");
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/participate/guardians");
      await shot(page, `landing-${width}`, info);
      await page.goto("/register?type=guardian");
      await shot(page, `register-${width}`, info);
      await install(page);
      await page.goto("/onboarding/guardian");
      await page.getByLabel("Pet name").waitFor();
      await shot(page, `onboarding-${width}`, info);
      if (process.env.GUARDIAN_EVIDENCE_AFTER) {
        await page.getByLabel("Pet name").fill("Biscuit");
        await page.getByLabel("Species").selectOption("dog");
        await page.getByRole("button", { name: "Save and continue" }).click();
        await page
          .getByRole("heading", { name: "Where did you adopt Biscuit?" })
          .waitFor();
        await shot(page, `adoption-${width}`, info);
      }
    });
  }
});
