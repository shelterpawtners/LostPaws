import { expect, test, type Locator, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  fillStructuredOffer,
  managedOfferRow,
  saveStructuredOffer,
} from "./helpers/structured-offers";

const supabaseUrl = process.env.PLAYWRIGHT_SUPABASE_URL || "";
const publishableKey = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY || "";
const hasLocalSupabase = Boolean(supabaseUrl && publishableKey);
const partnerEmail = "partner-admin@example.invalid";
const partnerPassword = "Demo-only-Partner!";
const partnerOrganization = "20000000-0000-0000-0000-000000000001";

const viewports = [
  { name: "360x740", width: 360, height: 740 },
  { name: "390x844", width: 390, height: 844 },
] as const;

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflows, "document must not overflow the viewport width").toBe(
    false,
  );
}

// Confirms the nav/picker panel sits above the main content panel -- a
// single stacked column, not a sidebar-and-content row -- by comparing their
// vertical positions rather than asserting any specific CSS.
async function expectNavAboveContent(nav: Locator, content: Locator) {
  await expect(nav).toBeVisible();
  await expect(content).toBeVisible();
  const navBox = await nav.boundingBox();
  const contentBox = await content.boundingBox();
  expect(
    navBox!.y + navBox!.height,
    "Navigation must sit above the content (single column)",
  ).toBeLessThanOrEqual(contentBox!.y);
}

async function expectAccountSectionNavKeyboardAccessible(page: Page) {
  const nav = page.getByRole("navigation", { name: "Your roles" });
  const toggle = nav.locator("button[aria-controls]");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
}

test.describe("Mobile account layout", () => {
  test.skip(!hasLocalSupabase, "Local Supabase URL and key are required");

  for (const viewport of viewports) {
    test(`Guardian dashboard is single-column and keyboard-operable at ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await signIn(page, "guardian-a@example.invalid", "Demo-only-Guardian-A!");
      await page.goto("/dashboard?tab=account");
      await expectNoHorizontalOverflow(page);
      await expectNavAboveContent(
        page.getByRole("navigation", { name: "Your home" }),
        page.locator(".saverPanel"),
      );
      await expectAccountSectionNavKeyboardAccessible(page);
    });

    test(`Partner offers page is single-column and keyboard-operable at ${viewport.name}`, async ({
      page,
    }) => {
      // Seeded businesses start without an active market side. Activation is
      // idempotent when the two viewport tests run against the same seed.
      const db = createClient(supabaseUrl, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error: signInError } = await db.auth.signInWithPassword({
        email: partnerEmail,
        password: partnerPassword,
      });
      expect(signInError).toBeNull();
      const { error: activationError } = await db.rpc(
        "set_organization_market_side",
        {
          p_organization_id: partnerOrganization,
          p_market_side: "pets",
          p_action: "activate",
        },
      );
      expect(activationError).toBeNull();

      await page.setViewportSize(viewport);
      await signIn(page, partnerEmail, partnerPassword);
      await page.goto("/partner/offers");
      await expect(
        page.getByRole("heading", { name: "Structured offer builder" }),
      ).toBeVisible();
      const business = page.getByRole("combobox", { name: "Business" });
      await business.selectOption(partnerOrganization);
      await expectNoHorizontalOverflow(page);

      const title = `Mobile layout fixture ${viewport.name} ${Date.now()}`;
      await fillStructuredOffer(page, {
        side: "pets",
        title,
        terms: "Synthetic test offer.",
      });
      await expectNavAboveContent(
        page.getByRole("navigation", { name: "Reward builder steps" }),
        page.getByRole("heading", { name: "How to use it" }),
      );
      await expectNoHorizontalOverflow(page);
      const preview = await saveStructuredOffer(page);
      await expect(preview).toContainText(title);
      await expectNoHorizontalOverflow(page);

      await page
        .getByRole("button", { name: "Back to structured offers" })
        .press("Enter");
      const row = managedOfferRow(page, title);
      await expectNavAboveContent(business, row);
      await expect(row.getByText("Draft", { exact: true })).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });
  }
});
