import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const password = "Demo-only-Registration!";
const url = process.env.PLAYWRIGHT_SUPABASE_URL || "";
const key = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY || "";
const hostedQa = process.env.PLAYWRIGHT_HOSTED_QA === "true";
const hostedSignupReason =
  "Fresh email signup runs in Persona QA against isolated local Supabase; hosted Auth email delivery is externally rate-limited.";

function client() {
  if (!url || !key)
    throw new Error("Local Supabase test settings are missing.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function freshEmail(persona: string) {
  return `qa-${persona}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.invalid`;
}

async function register(
  page: Page,
  persona: "guardian" | "shelter" | "petbiz" | "rave_vendor",
) {
  const email = freshEmail(persona.replace("_", "-"));
  await page.goto(`/register?type=${persona}`);
  if (persona === "guardian") {
    await page.getByLabel("First name").fill("QA");
    await page.getByLabel("Last name").fill(persona);
  } else await page.getByLabel("Full name").fill(`QA ${persona}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(new RegExp(`/onboarding/${persona}$`));
  return email;
}

test.describe("Persona registration and onboarding", () => {
  test.describe.configure({ timeout: 60_000 });

  for (const persona of [
    "guardian",
    "shelter",
    "petbiz",
    "rave_vendor",
  ] as const) {
    test(`email confirmation for ${persona} returns to its onboarding route`, async ({
      page,
    }) => {
      test.skip(hostedQa, hostedSignupReason);
      let redirectTo = "";
      await page.route("**/auth/v1/signup**", async (route) => {
        redirectTo =
          new URL(route.request().url()).searchParams.get("redirect_to") || "";
        await route.continue();
      });

      await register(page, persona);

      expect(redirectTo).not.toBe("");
      const confirmationTarget = new URL(redirectTo);
      expect(confirmationTarget.origin).toBe(new URL(page.url()).origin);
      expect(confirmationTarget.pathname).toBe(`/onboarding/${persona}`);
    });
  }

  test("fresh Guardian registration saves exactly one pet and guardianship", async ({
    page,
  }) => {
    test.skip(hostedQa, hostedSignupReason);
    const email = await register(page, "guardian");

    await page.getByLabel("Pet name").fill("QA Guardian Pet");
    await page.getByLabel("Species").selectOption("dog");

    const save = page.getByRole("button", { name: "Save and continue" });
    await save.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });

    await expect(page.getByRole("status").first()).toContainText(
      "QA Guardian Pet’s profile is started.",
    );
    await expect(
      page.getByRole("heading", {
        name: "Where did you adopt QA Guardian Pet?",
      }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Go to your dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
    await expect(
      page.getByRole("link", { name: /^QA Guardian Pet\b.*Open pet profile$/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Set up your pet" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Add another pet" }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: /^QA Guardian Pet\b.*Open pet profile$/ })
      .click();
    await expect(page).toHaveURL(/\/pets\/[0-9a-f-]+$/);
    await expect(page).not.toHaveURL(/\/onboarding\/guardian$/);
    await expect(
      page.getByRole("heading", { name: "QA Guardian Pet" }),
    ).toBeVisible();

    const qa = client();
    const { error: signInError } = await qa.auth.signInWithPassword({
      email,
      password,
    });
    expect(signInError).toBeNull();
    const { data: pets, error: petError } = await qa
      .from("pets")
      .select("id,guardianships!inner(guardian_id,status)")
      .eq("name", "QA Guardian Pet");
    expect(petError).toBeNull();
    expect(pets).toHaveLength(1);
    expect(pets?.[0].guardianships).toHaveLength(1);
    await qa.auth.signOut();
  });

  test("Guardian Pet Basics uses the account email and has no pet contact fields", async ({
    page,
  }) => {
    test.skip(hostedQa, hostedSignupReason);
    await register(page, "guardian");

    await expect(page.getByLabel("Contact email")).toHaveCount(0);
    await expect(page.getByLabel("Instagram profile")).toHaveCount(0);
    await expect(page.getByLabel("Pet name")).toBeVisible();
    await expect(page.getByLabel("Species")).toBeVisible();
  });

  test("Guardian pet save failure is visible and retryable", async ({
    page,
  }) => {
    test.skip(hostedQa, hostedSignupReason);
    await register(page, "guardian");
    await page.getByLabel("Pet name").fill("Retryable Pet");
    await page.getByLabel("Species").selectOption("cat");
    await page.route("**/rest/v1/rpc/save_guardian_onboarding_pet", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "QA simulated save failure" }),
      }),
    );

    const save = page.getByRole("button", { name: "Save and continue" });
    await save.click();
    await expect(page.getByRole("alert")).toContainText(
      "Unable to save your pet. QA simulated save failure",
    );
    await expect(save).toBeEnabled();
    await expect(page).toHaveURL(/\/onboarding\/guardian$/);
  });

  test("Guardian pet save recovers when session verification fails", async ({
    page,
  }) => {
    test.skip(hostedQa, hostedSignupReason);
    await register(page, "guardian");
    await page.getByLabel("Pet name").fill("Session Retry Pet");
    await page.getByLabel("Species").selectOption("dog");
    await page.route("**/auth/v1/user", (route) =>
      route.abort("connectionfailed"),
    );

    const save = page.getByRole("button", { name: "Save and continue" });
    await save.click();
    await expect(page.getByRole("alert")).toContainText(
      "Unable to verify your session. Check your connection and try again.",
    );
    await expect(save).toBeEnabled();
    await expect(page).toHaveURL(/\/onboarding\/guardian$/);
  });

  for (const persona of ["shelter", "petbiz", "rave_vendor"] as const) {
    test(`fresh ${persona} registration reaches its onboarding route`, async ({
      page,
    }) => {
      test.skip(hostedQa, hostedSignupReason);
      await register(page, persona);
      if (persona === "shelter")
        await expect(
          page.getByRole("heading", {
            level: 1,
            name: "Find your shelter or rescue",
          }),
        ).toBeVisible();
      else {
        await expect(
          page.getByRole("heading", {
            level: 1,
            name: "Start with your business details.",
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          page.getByRole("textbox", {
            name: "Public business name",
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Create my business", exact: true }),
        ).toBeEnabled();
      }
    });
  }

  test("Shelter onboarding retains organization contact fields", async ({
    page,
  }) => {
    test.skip(hostedQa, hostedSignupReason);
    await register(page, "shelter");
    await page
      .getByRole("button", { name: "Register a new shelter or rescue" })
      .click();
    await expect(page.getByLabel("Contact email")).toBeVisible();
    await expect(page.getByLabel("Instagram profile")).toBeVisible();
  });

  test("fresh shelter registration saves one submitted rescue and its owner", async ({
    page,
  }) => {
    test.skip(hostedQa, hostedSignupReason);
    const email = await register(page, "shelter");
    const name = `QA Rescue ${Date.now()}`;
    await page.getByLabel("Shelter or rescue name").fill(name);
    await page
      .getByRole("button", { name: "Register a new shelter or rescue" })
      .click();
    await expect(page.getByLabel("Public name")).toHaveValue(name);
    await expect(page.getByLabel("Contact email")).toHaveValue(email);
    await page.getByRole("radio", { name: "Rescue" }).check();
    await page.getByRole("button", { name: "Send registration" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Your registration is in" }),
    ).toBeVisible({ timeout: 15_000 });

    const qa = client();
    const { error: signInError } = await qa.auth.signInWithPassword({
      email,
      password,
    });
    expect(signInError).toBeNull();
    const { data: orgs, error: orgError } = await qa
      .from("organizations")
      .select(
        "id,status,organization_type,organization_type_code,organization_memberships(role)",
      )
      .eq("public_name", name);
    expect(orgError).toBeNull();
    expect(orgs).toHaveLength(1);
    expect(orgs?.[0]).toMatchObject({
      status: "submitted",
      organization_type: "rescue",
      organization_type_code: "rescue",
    });
    expect(orgs?.[0].organization_memberships).toEqual([{ role: "owner" }]);
    await qa.auth.signOut();
  });

  test("ordinary registration does not promote adding another role", async ({
    page,
  }) => {
    await page.goto("/register?type=guardian");
    await expect(page.getByText(/add another role/i)).toHaveCount(0);
  });
});
