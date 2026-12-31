import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import {
  fillStructuredOffer,
  publishStructuredOffer,
  saveStructuredOffer,
} from "../helpers/structured-offers";

// Issue 607: the in-store pilot, end to end, on a phone. Every action is in the
// UI. The business terms accepted here are the local-only "local-test" version
// published by supabase/seed.sql.
const appOrigin = "http://127.0.0.1:5366";
const backend = "http://127.0.0.1:56821";
const width = 390;
const heldReason =
  "This makes a donation or charity claim that we need to check.";

test.beforeEach(({}, info) => {
  test.skip(
    info.config.metadata.disposableJourneys !== true ||
      info.project.use.baseURL !== appOrigin ||
      process.env.STRUCTURED_OFFER_LOCAL_URL !== backend ||
      info.project.use.viewport?.width !== width,
    "Run only at 390px with e2e/journeys-local.config.ts on the disposable stack.",
  );
});

async function allowDisposableStackOnly(context: BrowserContext) {
  await context.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === appOrigin || origin === backend
      ? route.continue()
      : route.abort("blockedbyclient");
  });
}

/** A separate signed-out browser for each person in the pilot. */
async function newPerson(browser: Browser) {
  const context = await browser.newContext({
    baseURL: appOrigin,
    viewport: { width, height: 844 },
    serviceWorkers: "block",
  });
  await allowDisposableStackOnly(context);
  return context.newPage();
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function claimCode(page: Page, offerUrl: string, petName: string) {
  await page.goto(offerUrl);
  const claim = page.getByRole("region", { name: "Claim this offer" });
  await claim.getByRole("radio", { name: petName }).check();
  await claim.getByRole("button", { name: "Get my code" }).click();
  const code = page
    .getByRole("region", { name: "Your private code" })
    .locator("code");
  await expect(code).toBeVisible();
  return code.innerText();
}

test("In-store pilot: join, review, adopt, claim, redeem, reverse, suspend", async ({
  browser,
}, info) => {
  test.setTimeout(300_000);
  const suffix = randomUUID().slice(0, 8);
  const businessName = `Pilot Paws ${suffix}`;
  const cleanTitle = `Pilot grooming ${suffix}`;
  const heldTitle = `Pilot nail trim ${suffix}`;
  const petName = `Juniper ${suffix}`;
  const adoptedName = `Pepper ${suffix}`;
  const partner = {
    email: `pilot-partner-${suffix}@example.invalid`,
    password: `LocalPartner${randomUUID()}!`,
  };
  const guardianAccount = {
    email: `pilot-guardian-${suffix}@example.invalid`,
    password: `LocalGuardian${randomUUID()}!`,
  };

  const business = await newPerson(browser);
  const founder = await newPerson(browser);
  const shelter = await newPerson(browser);
  const guardian = await newPerson(browser);

  await test.step("Business signs up, accepts the test terms, adds its address", async () => {
    await business.goto("/register?type=petbiz");
    await business.getByLabel("Full name").fill("Pilot Partner");
    await business.getByLabel("Email address").fill(partner.email);
    await business
      .getByLabel("Password", { exact: true })
      .fill(partner.password);
    await business
      .getByRole("checkbox", { name: /I agree to the Terms/ })
      .check();
    await business.getByRole("button", { name: "Create account" }).click();
    await expect(business).toHaveURL(/\/onboarding\/petbiz$/);
    await business.getByLabel("Public business name").fill(businessName);
    await business.getByRole("button", { name: "Create my business" }).click();
    await business.getByRole("checkbox", { name: /I have read these/ }).check();
    await business.getByRole("button", { name: "Accept and go live" }).click();
    await expect(
      business.getByRole("heading", { name: "Your organization is ready." }),
    ).toBeVisible();

    await business.goto("/partner/offers");
    await business
      .getByRole("radio", { name: "Pets: care, food or supplies" })
      .check();
    const category = business.getByLabel("Business category");
    if (await category.isVisible()) await category.selectOption({ index: 1 });
    await business.getByLabel("Street address").fill("100 Test Street");
    await business.getByLabel("City", { exact: true }).fill("Royal Oak");
    await business.getByLabel("State", { exact: true }).fill("MI");
    await business.getByLabel("ZIP code").fill("48067");
    await business
      .getByRole("button", { name: "Continue to the offer" })
      .click();
    // The builder opens by itself once the Pets side has loaded.
    await expect(business.getByText(/^Step 1 of 6/)).toBeVisible();
  });

  await test.step("One clean offer goes live", async () => {
    await business.goto("/partner/offers");
    await fillStructuredOffer(business, {
      side: "pets",
      title: cleanTitle,
      terms: "Book a grooming appointment before checkout.",
    });
    await saveStructuredOffer(business);
    await publishStructuredOffer(business);
  });

  await test.step("One offer is held, with its reason", async () => {
    await business.goto("/partner/offers");
    await fillStructuredOffer(business, {
      side: "pets",
      title: heldTitle,
      terms: "Part of the proceeds goes to charity.",
    });
    await saveStructuredOffer(business);
    await business
      .getByRole("checkbox", { name: /I confirm the merchant terms/ })
      .check();
    await business
      .getByRole("button", { name: /Publish (offer|changes)/ })
      .click();
    await expect(
      business.getByRole("heading", { name: "Offer sent for review" }),
    ).toBeVisible();
    await expect(business.getByText(heldReason).first()).toBeVisible();
    await business.screenshot({ path: info.outputPath("01-held.png") });

    await guardian.goto("/marketplace?channel=pet");
    await expect(
      guardian.getByRole("link", { name: cleanTitle, exact: true }),
    ).toBeVisible();
    await expect(
      guardian.getByRole("link", { name: heldTitle, exact: true }),
    ).toHaveCount(0);
  });

  await test.step("Founder approves the held offer on /administration", async () => {
    await signIn(
      founder,
      "platform-admin@example.invalid",
      "Demo-only-Platform!",
    );
    await founder.goto("/administration");
    const held = founder.getByRole("region", {
      name: "Offers held for review",
    });
    await expect(held.getByText(heldReason).first()).toBeVisible();
    await held
      .getByRole("button", { name: `Approve and publish: ${heldTitle}` })
      .click();
    await held.getByLabel("Reason").fill("Checked the synthetic charity line.");
    await held
      .getByRole("button", { name: "Approve and publish", exact: true })
      .click();
    await expect(held.getByRole("status")).toContainText("is approved.");
    await founder.screenshot({ path: info.outputPath("02-approved.png") });
  });

  await test.step("Shelter adds a pet and names its Guardian", async () => {
    await signIn(
      shelter,
      "shelter-admin@example.invalid",
      "Demo-only-Shelter!",
    );
    await shelter.goto("/shelter/adoptions");
    await shelter.getByRole("button", { name: "Add a pet" }).click();
    await shelter.getByLabel("Name", { exact: true }).fill(adoptedName);
    await shelter
      .getByRole("button", { name: "Add pet and create ShelterCARD" })
      .click();
    await shelter.getByText("No Guardian yet").click();
    await shelter.getByLabel("Guardian’s name").fill("Pat Adopter");
    await shelter
      .getByLabel("Guardian’s email")
      .fill(`pilot-adopter-${suffix}@example.invalid`);
    await shelter
      .getByLabel("The Guardian asked for an invitation to add their pet.")
      .check();
    await shelter
      .getByRole("button", { name: "Save and get sign-up code" })
      .click();
    await shelter.getByRole("button", { name: "Show QR code" }).click();
    await expect(shelter.getByTestId("signup-code").first()).toBeVisible();
  });

  const offerUrls =
    await test.step("Signed-out Guardian opens an offer, signs up, returns and claims", async () => {
      const urls: string[] = [];
      for (const title of [heldTitle, cleanTitle]) {
        await guardian.goto("/marketplace?channel=pet");
        await guardian.getByRole("link", { name: title, exact: true }).click();
        await expect(
          guardian.getByRole("heading", { name: title }),
        ).toBeVisible();
        urls.push(new URL(guardian.url()).pathname);
      }
      const [approvedUrl, cleanUrl] = urls;
      await guardian.getByRole("button", { name: "Get my code" }).click();
      await expect(guardian).toHaveURL(/\/login\?next=/);
      await guardian.goto("/register?type=guardian");
      await guardian.getByLabel("First name").fill("Guardian");
      await guardian.getByLabel("Last name").fill("Pilot");
      await guardian.getByLabel("Email address").fill(guardianAccount.email);
      await guardian
        .getByLabel("Password", { exact: true })
        .fill(guardianAccount.password);
      await guardian
        .getByRole("checkbox", { name: /I agree to the Terms/ })
        .check();
      await guardian.getByRole("button", { name: "Create account" }).click();
      await expect(guardian).toHaveURL(/\/onboarding\/guardian$/);
      await guardian.getByLabel("Pet name").fill(petName);
      await guardian.getByLabel("Species").selectOption("dog");
      await guardian.getByRole("button", { name: "Save and continue" }).click();
      await expect(
        guardian.getByRole("heading", { name: /^Where did you adopt/ }),
      ).toBeVisible();
      await guardian
        .getByRole("link", { name: "Go to your dashboard" })
        .click();
      await expect(guardian).toHaveURL(/\/dashboard$/);
      // Product gap: sign-up drops the offer, so the Guardian has to find it
      // again. See the fixme below.
      info.annotations.push({
        type: "product-gap",
        description: "Guardian sign-up does not return to the offer.",
      });
      return { approvedUrl, cleanUrl };
    });

  const code = await claimCode(guardian, offerUrls.cleanUrl, petName);

  await test.step("Business redeems the code and reverses it", async () => {
    await business.goto("/redeem");
    await business.getByLabel("Customer’s code").fill(code);
    await business.getByRole("button", { name: "Check code" }).click();
    await expect(
      business.getByRole("heading", { name: cleanTitle, exact: true }),
    ).toBeVisible();
    business.once("dialog", (dialog) => dialog.accept());
    await business
      .getByRole("button", { name: "Mark as used", exact: true })
      .click();
    await expect(business.getByText(/Marked as used\. Record/)).toBeVisible();

    await business
      .getByRole("button", { name: new RegExp(`^Reverse ${cleanTitle},`) })
      .click();
    await business.getByLabel("Reason").fill("Sale fully refunded.");
    await business.getByRole("button", { name: "Reverse redemption" }).click();
    await expect(business.getByText("Redemption reversed.")).toBeVisible();
  });

  await test.step("The monthly redemption count is right", async () => {
    await business.reload();
    const row = business
      .getByRole("region", { name: "Monthly redemptions table" })
      .getByRole("row")
      .filter({ hasText: businessName });
    // Used, Reversed, Corrected, Net.
    await expect(row.getByRole("cell")).toHaveText(["1", "1", "0", "0"]);
    await row.scrollIntoViewIfNeeded();
    await business.screenshot({ path: info.outputPath("03-monthly.png") });
  });

  await test.step("After suspension a claimed code is refused", async () => {
    const claimed = await claimCode(guardian, offerUrls.approvedUrl, petName);
    await founder.goto("/administration");
    const find = founder.getByRole("search", { name: "Find an organization" });
    await find.getByLabel("Status").selectOption({ label: "Live" });
    await find.getByLabel("Name").fill(businessName);
    await find.getByRole("button", { name: "Search" }).click();
    await founder
      .getByRole("button", { name: `Suspend: ${businessName}` })
      .click();
    await founder.getByLabel("Reason").fill("Synthetic pilot suspension.");
    await founder.getByRole("button", { name: "Suspend", exact: true }).click();
    await expect(
      founder.getByText(`${businessName} is suspended.`),
    ).toBeVisible();

    await business.goto("/redeem");
    await business.getByLabel("Customer’s code").fill(claimed);
    await business.getByRole("button", { name: "Check code" }).click();
    await expect(
      business.getByText(
        "This business is paused on Shelter Pawtners, so this code cannot be used right now. Do not give the reward.",
      ),
    ).toBeVisible();
    await expect(
      business.getByRole("button", { name: "Mark as used", exact: true }),
    ).toHaveCount(0);
    await business.screenshot({ path: info.outputPath("04-refused.png") });
  });

  for (const page of [business, founder, shelter, guardian])
    await page.context().close();
});

// Not exercisable today: Signup in src/main.tsx honours `next` only for
// /directory claims, and the sign-in page's account cards drop it, so a new
// Guardian cannot be returned to the offer they started from.
test.fixme("a new Guardian is returned to the offer after signing up", () => {});
