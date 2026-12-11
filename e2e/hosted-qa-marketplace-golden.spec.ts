import { expect, test, type Page } from "@playwright/test";
import {
  fillStructuredOffer,
  managedOfferRow,
  publishStructuredOffer,
  saveStructuredOffer,
} from "./helpers/structured-offers";

const hosted = process.env.PLAYWRIGHT_HOSTED_QA === "true";
const runSuffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const demoBusinessId = "20000000-0000-0000-0000-000000000001";

function settingOrDefault(name: string, fallback: string) {
  return process.env[name] || fallback;
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe
  .serial("Hosted demo-partner persistence and public isolation", () => {
  test.skip(!hosted, "Set PLAYWRIGHT_HOSTED_QA=true for hosted QA runs.");
  test.describe.configure({ timeout: 120_000 });

  test("demo Partner profile and offer persist without leaking to the public Marketplace", async ({
    baseURL,
    browser,
    page,
  }) => {
    const publicDescription = `Hosted QA profile persistence ${runSuffix}`;
    const publicEmail = `qa-partner-${runSuffix}@example.invalid`;
    const offerTitle = `Hosted QA welcome offer ${runSuffix}`;
    const offerTerms = `Hosted QA terms ${runSuffix}`;

    await signIn(
      page,
      settingOrDefault(
        "PLAYWRIGHT_PARTNER_EMAIL",
        "partner-admin@example.invalid",
      ),
      settingOrDefault("PLAYWRIGHT_PARTNER_PASSWORD", "Demo-only-Partner!"),
    );
    await page.goto("/business");
    const organization = page.getByLabel("Organization", { exact: true });
    await expect(
      organization.getByRole("option", { name: "Demo PetBiz A", exact: true }),
      "The configured QA Partner must have access to the seeded demo business (Demo PetBiz A, 20000000-0000-0000-0000-000000000001). If this fails, the hosted database is missing the demo organizations: this is a hosted DATA problem, not an app bug. Fix: run `supabase db seed --linked` against shelterpawtners-dev (docs/engineering/HOSTED-QA.md), then rerun.",
    ).toHaveAttribute("value", demoBusinessId, { timeout: 15_000 });
    await organization.selectOption(demoBusinessId);
    const manageCatalog = page.getByRole("link", {
      name: "Manage market sides and catalog",
    });
    await expect(
      manageCatalog,
      "The seeded business profile must finish loading before editing.",
    ).toBeVisible({ timeout: 15_000 });
    const saveDraftButton = page.getByRole("button", {
      name: /^Save (draft|changes)$/,
    });
    await expect(
      saveDraftButton,
      "The configured QA Partner must have permission to edit the seeded profile.",
    ).toBeEnabled();
    const saveStatus = page.getByTestId("partner-profile-save-status");
    const wasPublished =
      (await saveStatus.textContent())?.trim() === "published";
    await page.getByLabel("Public description").fill(publicDescription);
    await page.getByLabel("Public email").fill(publicEmail);
    await page.getByLabel("How customers are served").selectOption("online");
    await saveDraftButton.click();
    await expect(saveDraftButton).toBeEnabled({ timeout: 15_000 });
    await expect(saveStatus).toContainText(
      wasPublished
        ? "Your profile remains published."
        : "Saved as a private draft.",
    );
    await page.reload();
    await expect(organization).toHaveValue(demoBusinessId);
    await expect(page.getByLabel("Public description")).toHaveValue(
      publicDescription,
      { timeout: 15_000 },
    );
    await expect(page.getByLabel("Public email")).toHaveValue(publicEmail, {
      timeout: 15_000,
    });
    const publishProfile = page.getByRole("button", {
      name: "Publish profile",
      exact: true,
    });
    if (!wasPublished) {
      await expect(publishProfile).toBeEnabled();
      await publishProfile.click();
      await expect(saveStatus).toContainText("Published.");
    }

    await manageCatalog.click();
    await expect(
      page.getByRole("combobox", { name: "Business", exact: true }),
    ).toHaveValue(demoBusinessId);
    const petsMarket = page
      .getByRole("region", { name: "Market sides" })
      .getByRole("listitem")
      .filter({
        has: page.getByRole("heading", { name: "Pets", exact: true }),
      });
    const active = petsMarket.getByText("active", { exact: true });
    const activate = petsMarket.getByRole("button", { name: "Activate Pets" });
    await expect(active.or(activate)).toBeVisible();
    if (await activate.isVisible()) await activate.click();
    await expect(active).toBeVisible();

    await page.goto("/partner/offers");
    await expect(
      page.getByRole("combobox", { name: "Business", exact: true }),
    ).toHaveValue(demoBusinessId);
    await fillStructuredOffer(page, {
      side: "pets",
      title: offerTitle,
      terms: offerTerms,
    });
    const preview = await saveStructuredOffer(page);
    await expect(preview).toContainText(offerTerms);
    await publishStructuredOffer(page);
    await page.reload();
    await expect(
      managedOfferRow(page, offerTitle).getByText(/Live version \d+/),
    ).toBeVisible();

    const guardianContext = await browser.newContext({ baseURL });
    try {
      const guardian = await guardianContext.newPage();
      await signIn(
        guardian,
        settingOrDefault(
          "PLAYWRIGHT_GUARDIAN_EMAIL",
          "guardian-a@example.invalid",
        ),
        settingOrDefault(
          "PLAYWRIGHT_GUARDIAN_PASSWORD",
          "Demo-only-Guardian-A!",
        ),
      );
      await guardian.goto("/marketplace?channel=pet");
      const marketplace = guardian.locator(
        '[data-marketplace-concept="compact"]',
      );
      const results = marketplace.locator(".marketCompactCount");
      await expect(results).toBeVisible();
      await marketplace.getByRole("searchbox").fill(offerTitle);
      await expect(results).toHaveText("0 listings");
    } finally {
      await guardianContext.close();
    }
  });
});
