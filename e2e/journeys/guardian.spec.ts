import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { publishOfferFixture } from "../helpers/structured-offer-fixture";

const appOrigin = "http://127.0.0.1:5366";
const backend = "http://127.0.0.1:56821";

test("Guardian starts a pet profile and gets a pet offer redemption code", async ({
  page,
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

  // Only the merchant and offer are fixtures. All Guardian actions use the UI.
  const auth = { persistSession: false, autoRefreshToken: false };
  const fixtures = createClient(backend, fixtureKey, { auth });
  const owner = createClient(backend, publicKey, { auth });
  const suffix = randomUUID().slice(0, 8);
  const ownerCredentials = {
    email: `journey-partner-${suffix}@example.invalid`,
    password: `LocalPartner${randomUUID()}!`,
  };
  const title = `Guardian journey pet offer ${suffix}`;
  const petName = `Juniper ${suffix}`;
  const password = `LocalGuardian${randomUUID()}!`;

  await test.step("Publish a local pet offer fixture", async () => {
    const created = await fixtures.auth.admin.createUser({
      ...ownerCredentials,
      email_confirm: true,
    });
    expect(created.error).toBeNull();
    const signedIn = await owner.auth.signInWithPassword(ownerCredentials);
    expect(signedIn.error).toBeNull();
    await publishOfferFixture(owner, title, 1);
  });

  await page.context().route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === appOrigin || origin === backend
      ? route.continue()
      : route.abort("blockedbyclient");
  });

  await test.step("Register a Guardian and save their first pet", async () => {
    await page.goto("/register?type=guardian");
    await expect(
      page.getByRole("heading", { name: "Create your free account" }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath("01-signup.png") });
    await page.getByLabel("First name").fill("Guardian");
    await page.getByLabel("Last name").fill("Journey");
    await page
      .getByLabel("Email address")
      .fill(`journey-guardian-${suffix}@example.invalid`);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("checkbox", { name: /I agree to the Terms/ }).check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/onboarding\/guardian$/);

    await page.getByLabel("Pet name").fill(petName);
    await page.getByLabel("Species").selectOption("dog");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(
      page.getByRole("heading", { name: /^Where did you adopt/ }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Go to your dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.reload();
    await page
      .getByRole("link", {
        name: new RegExp(`^${petName}\\b.*Open pet profile$`),
      })
      .click();
    await expect(page).toHaveURL(/\/pets\/[0-9a-f-]+$/);
    await expect(page.getByRole("heading", { name: petName })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Profile basics" }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath("02-pawsport.png") });
  });

  await test.step("Claim the standard offer for the new pet", async () => {
    await page.getByRole("link", { name: "Browse pet offers" }).click();
    await page.getByRole("link", { name: title, exact: true }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    const claim = page.getByRole("region", { name: "Claim this offer" });
    await claim.getByRole("radio", { name: petName }).check();
    await expect(claim).toContainText("Standard benefit");
    await expect(claim).toContainText("20% off");
    const getCode = claim.getByRole("button", { name: "Get my code" });
    await expect(getCode).toBeEnabled();
    await getCode.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("03-claim.png") });
    await getCode.click();

    const result = page.getByRole("region", { name: "Your private code" });
    const code = result.locator("code");
    await expect(
      result.getByRole("heading", { name: "Your private code" }),
    ).toBeFocused();
    await expect(result).toContainText("Standard benefit");
    await expect(
      result.getByRole("button", { name: "Copy code" }),
    ).toBeVisible();
    await expect(code).toHaveText(
      /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/,
    );
    await code.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: info.outputPath("04-redemption-code.png"),
      mask: [code],
    });
  });
});
