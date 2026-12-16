import { expect, test, type Page } from "@playwright/test";

const hosted = process.env.PLAYWRIGHT_HOSTED_QA === "true";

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

test.describe.serial("Hosted shared-dev smoke", () => {
  test.skip(!hosted, "Set PLAYWRIGHT_HOSTED_QA=true for hosted QA runs.");
  test.describe.configure({ timeout: 90_000 });

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const petName = `Hosted QA Pet ${suffix}`;

  test("Guardian registration entry and login lead to a persistent pet save", async ({
    page,
  }) => {
    await page.goto("/register?type=guardian");
    await expect(
      page.getByRole("heading", { name: "Create your free account" }),
    ).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeVisible();

    await signIn(
      page,
      settingOrDefault(
        "PLAYWRIGHT_GUARDIAN_EMAIL",
        "guardian-a@example.invalid",
      ),
      settingOrDefault("PLAYWRIGHT_GUARDIAN_PASSWORD", "Demo-only-Guardian-A!"),
    );
    const addAnotherPet = page.getByRole("link", { name: "Add another pet" });
    const setUpPet = page.getByRole("link", { name: "Set up your pet" });
    await expect(addAnotherPet.or(setUpPet)).toBeVisible();
    if (await addAnotherPet.isVisible()) {
      await addAnotherPet.click();
    } else {
      await setUpPet.click();
    }
    await expect(page).toHaveURL(/\/onboarding\/guardian$/);

    await page.getByLabel("Pet name").fill(petName);
    await page.getByLabel("Species").selectOption("dog");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.getByRole("link", { name: "Go to your dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
    await expect(
      page.getByRole("link", {
        name: new RegExp(`^${petName}\\b.*Open pet profile$`),
      }),
    ).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole("link", {
        name: new RegExp(`^${petName}\\b.*Open pet profile$`),
      }),
    ).toBeVisible();
    await page
      .getByRole("link", {
        name: new RegExp(`^${petName}\\b.*Open pet profile$`),
      })
      .click();
    await expect(page).toHaveURL(/\/pets\/[0-9a-f-]+$/);
    await expect(page.getByRole("heading", { name: petName })).toBeVisible();
  });

  test("logout invalidates the session and login restores pet access", async ({
    page,
  }) => {
    await signIn(
      page,
      settingOrDefault(
        "PLAYWRIGHT_GUARDIAN_EMAIL",
        "guardian-a@example.invalid",
      ),
      settingOrDefault("PLAYWRIGHT_GUARDIAN_PASSWORD", "Demo-only-Guardian-A!"),
    );
    await expect(
      page.getByRole("link", {
        name: new RegExp(`^${petName}\\b.*Open pet profile$`),
      }),
    ).toBeVisible();
    await page.locator(".guardianAccountMenu summary").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);

    await signIn(
      page,
      settingOrDefault(
        "PLAYWRIGHT_GUARDIAN_EMAIL",
        "guardian-a@example.invalid",
      ),
      settingOrDefault("PLAYWRIGHT_GUARDIAN_PASSWORD", "Demo-only-Guardian-A!"),
    );
    await expect(
      page.getByRole("link", {
        name: new RegExp(`^${petName}\\b.*Open pet profile$`),
      }),
    ).toBeVisible();
  });

  test("seeded Partner can open marketplace and Partner offer management", async ({
    page,
  }) => {
    await page.goto("/marketplace");
    await expect(
      page.locator('[data-marketplace-concept="compact"]'),
    ).toBeVisible();

    await signIn(
      page,
      settingOrDefault(
        "PLAYWRIGHT_PARTNER_EMAIL",
        "partner-admin@example.invalid",
      ),
      settingOrDefault("PLAYWRIGHT_PARTNER_PASSWORD", "Demo-only-Partner!"),
    );
    await page.goto("/partner/offers");
    // R3 (af89d1d) moved /partner/offers to the structured-offer workspace:
    // the page heading is "Structured offer builder" and the list is a region
    // named "Structured offers". The old "Create a new offer" heading is gone.
    await expect(
      page.getByRole("heading", { name: "Structured offer builder" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: /^Structured offers/ }),
      "The Partner offer workspace did not load. If the seeded QA Partner has no organization, the hosted database is missing the demo seed (organizations 20000000-0000-0000-0000-000000000001+): run `supabase db seed --linked` against shelterpawtners-dev (docs/engineering/HOSTED-QA.md).",
    ).toBeVisible();
  });
});
