import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  type Handler,
} from "./helpers/intercepted-harness";

// W-052 (#598): shelter adopted-out list with a one-time sign-up code and QR,
// and the adopter's code page. Synthetic data only.
const orgId = "40000000-0000-4000-8000-000000000052";
const activationId = "50000000-0000-4000-8000-000000000052";
const petId = "60000000-0000-4000-8000-000000000052";
const code = "ABCDE23456";

const listed = {
  activation_id: activationId,
  status: "invited",
  source_adoption_id: "A-20261216-TEST",
  source_animal_id: "AN-77",
  adopter_name: "Pat Adopter",
  adopter_email: "pat@example.invalid",
  pet_name: "Pepper",
  species: "dog",
  breed: "Terrier mix",
  sex: "female",
  approximate_birth_date: "2023-05-01",
  microchip_number: "985112000000771",
  adoption_date: "2026-12-15",
  report_card: {
    color_markings: "Brindle",
    weight: "42.5",
    weight_unit: "lb",
    good_with_cats: "no",
    personality: "Loves fetch",
  },
  signup_code: code,
  signup_code_issued_at: "2026-12-16T12:00:00Z",
  expires_at: "2099-01-14T12:00:00Z",
  accepted_at: null,
  conflict_reason: null,
  can_issue_code: true,
  can_edit: true,
  can_withdraw: true,
};

type Calls = Record<string, unknown[]>;

async function install(
  page: Page,
  calls: Calls,
  {
    initial = [],
    mockPasswordSignIn = false,
    failList = false,
  }: {
    initial?: unknown[];
    mockPasswordSignIn?: boolean;
    failList?: boolean;
  } = {},
) {
  let rows = initial;
  await blockEverythingElse(page);
  const handleBackend: Handler = async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    const body = method === "POST" ? route.request().postDataJSON() : null;
    (calls[name] ??= []).push(body);
    if (method === "GET" && name === "organization_memberships") {
      await json(route, [
        {
          organization_id: orgId,
          organizations: {
            public_name: "Synthetic Royal Oak Shelter",
            organization_type_code: "shelter",
            status: "active",
          },
        },
      ]);
      return true;
    }
    if (method !== "POST") return false;
    switch (name) {
      case "list_adopted_out_pets":
        if (failList) await json(route, { message: "synthetic" }, 500);
        else await json(route, rows);
        return true;
      case "record_adoption_activation":
        await json(route, [
          { activation_id: activationId, status: "staged", changed: true },
        ]);
        return true;
      case "set_adoption_report_card":
        await json(route, [
          { activation_id: activationId, report_card: {}, changed: true },
        ]);
        return true;
      case "issue_adoption_signup_code":
        rows = [listed];
        await json(route, [
          {
            activation_id: activationId,
            signup_code: code,
            expires_at: listed.expires_at,
            status: "invited",
          },
        ]);
        return true;
      case "preview_adoption_signup_code":
        await json(route, [
          {
            availability: "open",
            shelter_name: "Synthetic Royal Oak Shelter",
            pet_name: "Pepper",
            species: "dog",
            breed: "Terrier mix",
            sex: "female",
            adoption_date: "2026-12-15",
            expires_at: listed.expires_at,
            link_candidate_pet_ids: [],
            report_card: listed.report_card,
          },
        ]);
        return true;
      case "accept_adoption_signup_code":
        await json(route, [
          {
            result: "accepted",
            activation_id: activationId,
            pet_id: petId,
            guardianship_id: null,
            adoption_record_id: null,
            conflict_reason: null,
          },
        ]);
        return true;
      // The pet book the adopter lands on.
      case "pawsport_view":
        await json(route, null);
        return true;
      case "public_structured_offers":
        await json(route, []);
        return true;
    }
    return false;
  };
  await mockBackend(page, handleBackend, { mockPasswordSignIn });
}

async function signInToAddPet(page: Page) {
  await page.getByRole("link", { name: "Sign in to add your pet" }).click();
  await page
    .getByLabel("Email address", { exact: true })
    .fill("adopter@example.invalid");
  await page.getByLabel(/^Password/).fill("synthetic-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function expectAccessible(page: Page, scope: string) {
  const axe = await new AxeBuilder({ page })
    .include(scope)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    axe.violations.map(
      (v) =>
        `${v.id}: ${v.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
    ),
  ).toEqual([]);
}
async function expectNoOverflow(page: Page) {
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(scroll).toBeLessThanOrEqual(client);
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`shelter records an adoption and gets a code and QR at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const calls: Calls = {};
    await install(page, calls);
    await page.goto("/shelter/adoptions");
    await expect(
      page.getByRole("heading", { name: "Adopted-out pets" }),
    ).toBeVisible();
    await expect(page.getByText("No adoptions recorded yet")).toBeVisible();

    await page.getByRole("button", { name: "Record an adoption" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Pepper");
    await page.getByLabel("Microchip number").fill("985 112 000 000 771");
    await page.getByLabel("Adopter’s name").fill("Pat Adopter");
    await page.getByLabel("Adopter’s email").fill("pat@example.invalid");
    await page.getByLabel("Weight", { exact: true }).fill("42.5");
    await page.getByLabel("Good with cats").selectOption("no");
    await page.getByLabel("Personality").fill("Loves fetch");
    await expectNoOverflow(page);
    await expectAccessible(page, ".shelterAdoptions");

    // The consent box is required.
    await page
      .getByRole("button", { name: "Save and get sign-up code" })
      .click();
    await expect(page.getByRole("alert")).toHaveText(
      "Confirm the adopter asked for a sign-up code.",
    );
    expect(calls.record_adoption_activation).toBeUndefined();

    await page
      .getByLabel("The adopter asked for a sign-up code to add their pet.")
      .check();
    await page
      .getByRole("button", { name: "Save and get sign-up code" })
      .click();

    const card = page.getByTestId("signup-code");
    await expect(card).toBeVisible();
    await expect(card.getByText("ABCDE-23456")).toBeVisible();
    await expect(
      card.getByRole("img", { name: "QR code for Pepper’s sign-up code" }),
    ).toBeVisible();

    const recorded = calls.record_adoption_activation?.[0] as {
      p_shelter_organization_id: string;
      p_activation: Record<string, string>;
    };
    expect(recorded.p_shelter_organization_id).toBe(orgId);
    expect(recorded.p_activation).toMatchObject({
      pet_name: "Pepper",
      species: "dog",
      microchip_number: "985 112 000 000 771",
      adopter_name: "Pat Adopter",
      consent_basis: "adopter_requested",
    });
    expect(calls.set_adoption_report_card?.[0]).toEqual({
      p_activation_id: activationId,
      p_report_card: {
        weight: "42.5",
        weight_unit: "lb",
        good_with_cats: "no",
        personality: "Loves fetch",
      },
    });

    const item = page.getByRole("region", { name: "Pepper" });
    await expect(item.getByText("Waiting for adopter")).toBeVisible();
    await expect(item.getByText("985112000000771")).toBeVisible();
    await expectNoOverflow(page);
    await expectAccessible(page, ".shelterAdoptions");
  });
}

test("the list shows the code, report card and keyboard actions", async ({
  page,
}) => {
  const calls: Calls = {};
  await install(page, calls, { initial: [listed] });
  await page.goto("/shelter/adoptions");
  await page.getByRole("button", { name: "Preview Pepper" }).press("Enter");
  const item = page.getByRole("region", { name: "Pepper" });
  await expect(item.getByRole("heading", { name: "Pepper" })).toBeFocused();
  await expect(item.getByText("ABCDE-23456")).toBeVisible();
  await expect(item.getByText("Loves fetch")).toBeVisible();

  const show = item.getByRole("button", { name: "Show QR code" });
  await show.focus();
  await page.keyboard.press("Enter");
  await expect(item.getByTestId("signup-code")).toBeVisible();
  await expect(item.locator(".adoptedPet__panel")).toBeFocused();

  await item.getByRole("button", { name: "Withdraw" }).click();
  await expect(
    item.getByLabel("Why withdraw Pepper’s adoption?"),
  ).toBeVisible();
  await item.getByRole("button", { name: "Keep it" }).click();
  expect(calls.withdraw_adoption_activation).toBeUndefined();
});

test("a signed-out adopter returns to enter a printed code after sign-in", async ({
  page,
}) => {
  const calls: Calls = {};
  await install(page, calls, { mockPasswordSignIn: true });
  await page.goto("/adopted");
  await signInToAddPet(page);

  await expect(page).toHaveURL(/\/adopted$/);
  const input = page.getByLabel("Sign-up code");
  await expect(input).toHaveValue("");
  expect(calls.preview_adoption_signup_code).toBeUndefined();

  await input.fill("ABCDE-23456");
  await page.getByRole("button", { name: "Check code" }).click();
  await expect(page.getByRole("region", { name: "Pepper" })).toBeVisible();
  expect(calls.preview_adoption_signup_code?.[0]).toEqual({ p_code: code });
});

test("a signed-out adopter returns with the QR code after sign-in", async ({
  page,
}) => {
  const calls: Calls = {};
  await install(page, calls, { mockPasswordSignIn: true });
  await page.goto("/adopted#code=ABCDE-23456");
  await signInToAddPet(page);

  await expect(page).toHaveURL(/\/adopted#code=ABCDE-23456$/);
  await expect(page.getByLabel("Sign-up code")).toHaveValue("ABCDE-23456");
  await expect(page.getByRole("region", { name: "Pepper" })).toBeVisible();
  expect(calls.preview_adoption_signup_code?.[0]).toEqual({ p_code: code });
});

test("the adopter scans the QR, sees the pet and adds it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls: Calls = {};
  await install(page, calls);
  await page.goto("/adopted#code=ABCDE-23456");
  const pet = page.getByRole("region", { name: "Pepper" });
  await expect(pet).toBeVisible();
  await expect(
    pet.getByText("Adopted from Synthetic Royal Oak Shelter"),
  ).toBeVisible();
  await expect(pet.getByText("Loves fetch")).toBeVisible();
  expect(calls.preview_adoption_signup_code?.[0]).toEqual({
    p_code: "ABCDE23456",
  });
  await expectNoOverflow(page);
  await expectAccessible(page, ".adoptionClaim");

  await pet.getByRole("button", { name: "Add Pepper to my account" }).click();
  await expect(page).toHaveURL(new RegExp(`/pets/${petId}/book$`));
  expect(calls.accept_adoption_signup_code?.[0]).toEqual({
    p_code: "ABCDE23456",
  });
});

test("a mistyped code explains the format without calling the server", async ({
  page,
}) => {
  const calls: Calls = {};
  await install(page, calls);
  await page.goto("/adopted");
  await page.getByLabel("Sign-up code").fill("abc");
  await page.getByRole("button", { name: "Check code" }).click();
  await expect(page.getByRole("alert")).toContainText("10 letters and numbers");
  expect(calls.preview_adoption_signup_code).toBeUndefined();
});

test("the list and form fit a 360px phone with 44px touch targets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await install(page, {}, { initial: [listed] });
  await page.goto("/shelter/adoptions");
  await page.getByRole("button", { name: "Record an adoption" }).click();
  await page.getByRole("button", { name: "Preview Pepper" }).click();
  const item = page.getByRole("region", { name: "Pepper" });
  await expect(item.getByText("ABCDE-23456")).toBeVisible();
  await item.getByRole("button", { name: "Withdraw" }).click();
  await expectNoOverflow(page);
  await expectAccessible(page, ".shelterAdoptions");

  const targets = page.locator(
    ".shelterAdoptions button:visible, .shelterAdoptions summary:visible, .adoptionForm__consent",
  );
  const heights = await targets.evaluateAll((els) =>
    els.map((el) => [
      el.textContent?.trim(),
      el.getBoundingClientRect().height,
    ]),
  );
  for (const [name, height] of heights) {
    expect(height, String(name)).toBeGreaterThanOrEqual(44);
  }
});

test("a failed list load says so without breaking the page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, {}, { failList: true });
  await page.goto("/shelter/adoptions");
  await expect(page.getByRole("alert")).toHaveText(
    "We couldn’t load your adoptions.",
  );
  await expectNoOverflow(page);
  await expectAccessible(page, ".shelterAdoptions");
});
