import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../supabase/types/database";
import {
  fillStructuredOffer,
  publishStructuredOffer,
  saveStructuredOffer,
} from "../helpers/structured-offers";

const appOrigin = "http://127.0.0.1:5366";
const backend = "http://127.0.0.1:56821";

async function allowDisposableStackOnly(context: BrowserContext) {
  await context.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === appOrigin || origin === backend
      ? route.continue()
      : route.abort("blockedbyclient");
  });
}

test("Partner creates a profile, publishes an offer, and redeems a Guardian code", async ({
  page,
  browser,
}, info) => {
  const publicKey = process.env.STRUCTURED_OFFER_LOCAL_PUBLIC_KEY;
  const fixtureKey = process.env.STRUCTURED_OFFER_LOCAL_FIXTURE_KEY;
  test.skip(
    info.config.metadata.disposableJourneys !== true ||
      info.project.use.baseURL !== appOrigin ||
      process.env.STRUCTURED_OFFER_LOCAL_URL !== backend ||
      !publicKey ||
      !fixtureKey,
    "Run only with e2e/journeys-local.config.ts on the disposable stack.",
  );
  if (!publicKey || !fixtureKey) throw new Error("Missing local fixture keys.");

  const suffix = randomUUID().slice(0, 8);
  const businessName = `Fern Pet Care ${suffix}`;
  const description = "Grooming and nail care for companion dogs.";
  const offerTitle = `Partner journey grooming ${suffix}`;
  const terms = "Book a grooming appointment before checkout.";
  const password = `LocalPartner${randomUUID()}!`;
  const petName = `Juniper ${suffix}`;
  const guardianCredentials = {
    email: `journey-claimant-${suffix}@example.invalid`,
    password: `LocalClaimant${randomUUID()}!`,
  };

  await test.step("Prepare a synthetic Guardian and pet", async () => {
    const auth = { persistSession: false, autoRefreshToken: false };
    const fixtures = createClient<Database>(backend, fixtureKey, { auth });
    const guardian = createClient<Database>(backend, publicKey, { auth });
    const created = await fixtures.auth.admin.createUser({
      ...guardianCredentials,
      email_confirm: true,
      user_metadata: {
        full_name: "Journey Claimant",
        onboarding_type: "guardian",
      },
    });
    expect(created.error).toBeNull();
    const signedIn =
      await guardian.auth.signInWithPassword(guardianCredentials);
    expect(signedIn.error).toBeNull();
    const pet = await guardian.rpc("save_guardian_onboarding_pet", {
      p_submission_id: randomUUID(),
      p_name: petName,
      p_species: "dog",
    });
    expect(pet.error).toBeNull();
    expect(pet.data).toBeTruthy();
  });

  await allowDisposableStackOnly(page.context());
  await test.step("Register a Partner and save their business profile", async () => {
    await page.goto("/register?type=petbiz");
    await expect(page.getByLabel("Full name")).toBeVisible();
    await page.screenshot({ path: info.outputPath("01-signup.png") });
    await page.getByLabel("Full name").fill("Partner Journey");
    await page
      .getByLabel("Email address")
      .fill(`journey-partner-${suffix}@example.invalid`);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("checkbox", { name: /I agree to the Terms/ }).check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/onboarding\/petbiz$/);

    await page.getByLabel("Public business name").fill(businessName);
    await page.getByRole("button", { name: "Create my business" }).click();
    await expect(
      page.getByRole("heading", { name: "Your organization is saved." }),
    ).toBeVisible();
    // Issue 607: accepting the terms makes the business live.
    await page.getByRole("checkbox", { name: /I have read these/ }).check();
    await page.getByRole("button", { name: "Accept and go live" }).click();
    await expect(
      page.getByRole("heading", { name: "Your organization is ready." }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Finish your profile later" }).click();
    await expect(page).toHaveURL(/\/business$/);
    const profileDescription = page.getByLabel("Public description");
    await profileDescription.fill(description);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByTestId("partner-profile-save-status")).toContainText(
      "Saved as a private draft.",
    );
    await page.reload();
    await expect(
      page.getByLabel("Organization").locator("option:checked"),
    ).toHaveText(businessName);
    await expect(profileDescription).toHaveValue(description);
    await profileDescription.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("02-profile.png") });
  });

  await test.step("Activate the Pets market and publish the structured offer", async () => {
    await page
      .getByRole("link", { name: "Manage market sides and catalog" })
      .click();
    const marketSides = page.getByRole("region", { name: "Who you serve" });
    await marketSides.getByRole("button", { name: "Activate Pets" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Pets is active." }),
    ).toBeVisible();

    await page.goto("/partner/offers");
    await fillStructuredOffer(page, { side: "pets", title: offerTitle, terms });
    const preview = await saveStructuredOffer(page);
    await expect(preview).toContainText(terms);
    await expect(preview).toContainText("10% off");
    await expect(preview).toContainText("20% off");
    await preview.getByText(terms, { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("03-offer-preview.png") });
    // A shop needs an address before its first offer can be published.
    await page.getByLabel("Street address").fill("100 Test Street");
    await page.getByLabel("City", { exact: true }).fill("Royal Oak");
    await page.getByLabel("State", { exact: true }).fill("MI");
    await page.getByLabel("ZIP code").fill("48067");
    await page.getByRole("button", { name: "Save and show address" }).click();
    await publishStructuredOffer(page);
    await page.screenshot({ path: info.outputPath("04-published.png") });
  });

  const code =
    await test.step("Have a Guardian claim the published offer", async () => {
      const context = await browser.newContext({
        baseURL: appOrigin,
        viewport: page.viewportSize(),
        serviceWorkers: "block",
      });
      try {
        await allowDisposableStackOnly(context);
        const guardian = await context.newPage();
        await guardian.goto("/login");
        await guardian
          .getByLabel("Email address")
          .fill(guardianCredentials.email);
        await guardian
          .getByLabel("Password", { exact: true })
          .fill(guardianCredentials.password);
        await guardian
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await expect(guardian).toHaveURL(/\/dashboard$/);
        await guardian.goto("/marketplace?channel=pet");
        await guardian
          .getByRole("link", { name: offerTitle, exact: true })
          .click();
        const claim = guardian.getByRole("region", {
          name: "Claim this offer",
        });
        await claim.getByRole("radio", { name: petName }).check();
        await expect(claim).toContainText("Standard benefit");
        await claim.getByRole("button", { name: "Get my code" }).click();
        const privateCode = guardian
          .getByRole("region", { name: "Your private code" })
          .locator("code");
        await expect(privateCode).toBeVisible();
        return await privateCode.innerText();
      } finally {
        await context.close();
      }
    });

  await test.step("Validate the Guardian code and confirm redemption", async () => {
    await page.goto("/redeem");
    const codeInput = page.getByLabel("Customer’s code");
    await codeInput.fill(code);
    await page.getByRole("button", { name: "Check code" }).click();
    const offer = page.getByRole("heading", { name: offerTitle, exact: true });
    const confirm = page.getByRole("button", {
      name: "Mark as used",
      exact: true,
    });
    await expect(offer).toBeVisible();
    await expect(
      page.getByText(
        "Valid code. Mark it used once the customer gets the offer.",
      ),
    ).toBeVisible();
    await expect(page.getByText("10% off")).toBeVisible();
    await confirm.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: info.outputPath("05-validated.png"),
      mask: [codeInput],
    });

    page.once("dialog", (dialog) => dialog.accept());
    await confirm.click();
    await expect(page.getByText(/Marked as used\. Record/)).toBeVisible();
    await expect(confirm).toHaveCount(0);
    await expect(codeInput).toHaveValue("");
    await page.screenshot({ path: info.outputPath("06-redeemed.png") });
  });
});
