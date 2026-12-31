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
import {
  applySitePolicy,
  expectImageLoads,
} from "./helpers/site-content-policy";

// issue 607 S3: the shelter's pet grid and five-step flow, and the adopter's code
// page (W-052). Synthetic data only.
const orgId = "40000000-0000-4000-8000-000000000052";
const activationId = "50000000-0000-4000-8000-000000000052";
const petId = "60000000-0000-4000-8000-000000000052";
const code = "ABCDE23456";

const reportCard = {
  color_markings: "Brindle",
  weight: "42.5",
  weight_unit: "lb",
  good_with_cats: "no",
  personality: "Loves fetch",
};
const shelterPetId = "70000000-0000-4000-8000-000000000052";

const draft = {
  shelter_pet_id: shelterPetId,
  pet_id: petId,
  pet_status: "draft",
  invite_status: null as string | null,
  pet_name: "Pepper",
  species: "dog",
  breed: "Terrier mix",
  sex: "female",
  approximate_birth_date: "2023-05-01",
  microchip_number: "985112000000771",
  source_animal_id: "AN-77",
  shelter_organization_id: orgId,
  photo_path: null as string | null,
  report_card: {} as Record<string, string>,
  certified_at: null as string | null,
  certified_by_name: null,
  health_facts: null,
  needs_recertify: false,
  certificate_code: "SC-ABCD-2345",
  activation_id: null as string | null,
  adopter_name: null as string | null,
  adopter_email: null as string | null,
  adoption_date: null as string | null,
  signup_code: null as string | null,
  expires_at: null as string | null,
  adopted_at: null,
  can_edit: true,
  can_set_adoptable: false,
  can_name_guardian: true,
  can_send: false,
  can_remind: false,
  can_issue_code: false,
  can_correct_email: false,
  can_withdraw_invite: false,
  can_withdraw_pet: true,
  created_at: "2026-12-10T12:00:00Z",
  total_count: 1,
};

// A Guardian is named and holds a code.
const waiting = {
  ...draft,
  pet_status: "waiting_for_guardian",
  invite_status: "code_issued",
  report_card: reportCard,
  activation_id: activationId,
  adopter_name: "Pat Adopter",
  adopter_email: "pat@example.invalid",
  adoption_date: "2026-12-15",
  signup_code: code,
  expires_at: "2099-01-14T12:00:00Z",
  can_name_guardian: false,
  can_send: true,
  can_issue_code: true,
  can_correct_email: true,
  can_withdraw_invite: true,
};

const paperworkBucket = "/storage/v1/object/adoption-evidence/";
const paperworkFile = {
  name: "contract.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-fixture"),
};

type Calls = Record<string, unknown[]>;

async function install(
  page: Page,
  calls: Calls,
  {
    initial = [],
    mockPasswordSignIn = false,
    failList = false,
    paperwork = `shelter/${orgId}/${activationId}/file.pdf`,
  }: {
    initial?: unknown[];
    mockPasswordSignIn?: boolean;
    failList?: boolean;
    paperwork?: string | null;
  } = {},
) {
  let rows = initial;
  let paperworkPath = paperwork;
  await blockEverythingElse(page);
  const handleBackend: Handler = async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (path.startsWith(paperworkBucket)) {
      if (method === "POST") {
        (calls.upload ??= []).push(path.slice(paperworkBucket.length));
        await json(route, { Key: path });
        return true;
      }
    }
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
      case "list_shelter_pets":
        if (failList) await json(route, { message: "synthetic" }, 500);
        else await json(route, rows);
        return true;
      // Each command moves the one pet along, as the database would.
      case "add_shelter_pet":
        rows = [draft];
        await json(route, [{ shelter_pet_id: shelterPetId, changed: true }]);
        return true;
      case "save_shelter_pet_report_card":
        rows = [{ ...draft, report_card: reportCard }];
        await json(route, [{ changed: true, needs_recertify: false }]);
        return true;
      case "certify_shelter_pet":
        rows = [
          {
            ...draft,
            report_card: reportCard,
            certified_at: "2026-12-11T12:00:00Z",
            can_set_adoptable: true,
          },
        ];
        await json(route, [{ certification_id: activationId }]);
        return true;
      case "set_shelter_pet_adoptable":
        rows = rows.map((row) => ({
          ...(row as typeof draft),
          pet_status: "adoptable",
        }));
        await json(route, [{ adoptable: true, changed: true }]);
        return true;
      case "name_shelter_pet_guardian":
        await json(route, [
          { activation_id: activationId, status: "staged", changed: true },
        ]);
        return true;
      case "adoption_paperwork":
        await json(route, [
          {
            paperwork_path: paperworkPath,
            uploaded_at: paperworkPath && "2026-12-15T12:00:00Z",
            can_change: true,
          },
        ]);
        return true;
      case "set_adoption_paperwork":
        paperworkPath = (body as { p_path: string }).p_path;
        await json(route, [{ paperwork_path: paperworkPath, changed: true }]);
        return true;
      case "issue_adoption_signup_code":
        rows = [waiting];
        await json(route, [
          {
            activation_id: activationId,
            signup_code: code,
            expires_at: waiting.expires_at,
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
            expires_at: waiting.expires_at,
            link_candidate_pet_ids: [],
            report_card: reportCard,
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
      case "decline_adoption_signup_code":
        await json(route, [{ result: "declined" }]);
        return true;
      case "shelter_pet_fosters":
        await json(route, []);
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

test("staff add, change and remove a pet's photo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const photo = await page.screenshot();
  const uploads: string[] = [];
  const removed: string[] = [];
  let saved: string | null = null;
  let refuse = false;
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const bucket = "/storage/v1/object/shelter-pet-photos";
    if (path.startsWith(`${bucket}/`) && method === "POST") {
      expect(route.request().headers()["content-type"]).toContain("multipart");
      uploads.push(path.slice(bucket.length + 1));
      await json(route, { Key: path });
    } else if (path.startsWith(`${bucket}/`) && method === "GET")
      await route.fulfill({
        body: photo,
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
      });
    else if (path === bucket && method === "DELETE") {
      removed.push(...route.request().postDataJSON().prefixes);
      await json(route, []);
    } else if (path.endsWith("/organization_memberships"))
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
    else if (path.endsWith("/list_shelter_pets"))
      await json(route, [{ ...draft, photo_path: saved }]);
    else if (path.endsWith("/shelter_pet_fosters")) await json(route, []);
    else if (path.endsWith("/set_shelter_pet_photo")) {
      if (refuse) {
        await json(route, { code: "42501", message: "no" }, 403);
        return true;
      }
      const previous = saved;
      saved = route.request().postDataJSON().p_photo_path;
      await json(route, [
        { previous_photo_path: previous, needs_recertify: true },
      ]);
    } else return false;
    return true;
  });
  await applySitePolicy(page);
  await page.goto(`/shelter/adoptions?record=${shelterPetId}`);
  await page.locator("summary", { hasText: "Add pet" }).click();
  const input = page.getByLabel("Photo of Pepper");
  const file = { name: "pet.png", mimeType: "image/png", buffer: photo };

  await input.setInputFiles({ ...file, buffer: Buffer.from("not a photo") });
  await expect(page.getByRole("alert")).toHaveText(
    "Choose a JPEG, PNG or WebP photo.",
  );
  expect(uploads).toEqual([]);

  await expect(page.getByRole("button", { name: "Add photo" })).toBeVisible();
  await input.setInputFiles(file);
  await expect(
    page.getByText("Photo saved. Certify the pet again."),
  ).toBeVisible();
  await expectImageLoads(page.getByAltText("Pepper’s photo"));
  expect(uploads[0]).toMatch(
    new RegExp(`^${orgId}/${shelterPetId}/[0-9a-f-]{36}\\.jpg$`),
  );
  expect(removed).toEqual([]);
  await expectNoOverflow(page);
  await expectAccessible(page, ".recordPage");

  // A changed photo replaces the old file; a refused one is cleaned up.
  await expect(
    page.getByRole("button", { name: "Change photo" }),
  ).toBeEnabled();
  await input.setInputFiles(file);
  await expect.poll(() => removed).toEqual([uploads[0]]);
  await expect(
    page.getByRole("button", { name: "Change photo" }),
  ).toBeEnabled();
  refuse = true;
  await input.setInputFiles(file);
  await expect(page.getByRole("alert")).toContainText("Only active staff");
  expect(removed).toEqual([uploads[0], uploads[2]]);
  refuse = false;

  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.getByText("Photo removed.")).toBeVisible();
  expect(removed.at(-1)).toBe(uploads[1]);
  await expect(page.getByAltText("Pepper’s photo")).toHaveCount(0);
});

for (const width of [390, 768, 1280]) {
  test(`shelter takes a new pet through the five steps at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const calls: Calls = {};
    await install(page, calls);
    await page.goto("/shelter/adoptions");
    await expect(
      page.getByRole("heading", { name: "Shelter pets" }),
    ).toBeVisible();
    await expect(page.getByText("No pets yet")).toBeVisible();

    // Step 1: add the pet.
    await page.getByRole("button", { name: "Add a pet" }).click();
    await expect(
      page.getByText("Import from shelter software is coming soon."),
    ).toBeVisible();
    await page.getByLabel("Name", { exact: true }).fill("Pepper");
    await page.getByLabel("Microchip number").fill("985 112 000 000 771");
    await expectNoOverflow(page);
    await expectAccessible(page, ".shelterAdoptions");
    await page
      .getByRole("button", { name: "Add pet and create ShelterCARD" })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Pepper" }),
    ).toBeVisible();
    const added = calls.add_shelter_pet?.[0] as {
      p_shelter_organization_id: string;
      p_pet: Record<string, string>;
      p_request_id: string;
    };
    expect(added.p_shelter_organization_id).toBe(orgId);
    expect(added.p_pet).toEqual({
      pet_name: "Pepper",
      species: "dog",
      microchip_number: "985 112 000 000 771",
    });
    expect(added.p_request_id).toBeTruthy();

    // Step 2 is open: the report card.
    await page.getByLabel("Weight", { exact: true }).fill("42.5");
    await page.getByLabel("Good with cats").selectOption("no");
    await page.getByLabel("Personality").fill("Loves fetch");
    await expectNoOverflow(page);
    await expectAccessible(page, ".recordPage");
    await page.getByRole("button", { name: "Save report card" }).click();
    expect(calls.save_shelter_pet_report_card?.[0]).toEqual({
      p_shelter_pet_id: shelterPetId,
      p_report_card: {
        weight: "42.5",
        weight_unit: "lb",
        good_with_cats: "no",
        personality: "Loves fetch",
      },
    });

    // Step 3 opens: the statement is required.
    await page.getByLabel("Microchipped", { exact: true }).check();
    await page.getByLabel("Microchipped date").fill("2026-12-01");
    await page.getByRole("button", { name: "Certify", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Check the statement to certify.",
    );
    await page.getByLabel(/I confirm this pet is in our shelter/).check();
    await expectNoOverflow(page);
    await expectAccessible(page, ".recordPage");
    await page.getByRole("button", { name: "Certify", exact: true }).click();
    expect(calls.certify_shelter_pet?.[0]).toEqual({
      p_shelter_pet_id: shelterPetId,
      p_statement_version: "shelter-pet-v1",
      p_health_facts: [{ fact: "microchipped", reported_on: "2026-12-01" }],
    });

    // Step 4 opens: advertise.
    await page.getByRole("button", { name: "Mark as adoptable" }).click();
    expect(calls.set_shelter_pet_adoptable?.[0]).toEqual({
      p_shelter_pet_id: shelterPetId,
      p_adoptable: true,
    });
    await page.locator("summary", { hasText: "Advertise" }).click();
    await expect(
      page.getByRole("link", { name: "View and share" }),
    ).toHaveAttribute("href", /\/verify\/SC-ABCD-2345$/);

    // Step 5 opens: name the Guardian. Consent is required, email stays off.
    await page.getByLabel("Guardian’s name").fill("Pat Adopter");
    await page.getByLabel("Guardian’s email").fill("pat@example.invalid");
    await expect(
      page.getByRole("button", { name: "Save and email invitation" }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Save and get sign-up code" })
      .click();
    await expect(page.getByRole("alert")).toHaveText(
      "Choose the adoption paperwork.",
    );
    await page.getByLabel("Adoption paperwork").setInputFiles(paperworkFile);
    await page
      .getByRole("button", { name: "Save and get sign-up code" })
      .click();
    await expect(page.getByRole("alert")).toHaveText(
      "Confirm the Guardian asked for this invitation.",
    );
    expect(calls.name_shelter_pet_guardian).toBeUndefined();
    await page
      .getByLabel("The Guardian asked for an invitation to add their pet.")
      .check();
    await page
      .getByRole("button", { name: "Save and get sign-up code" })
      .click();
    await page.getByRole("button", { name: "Show QR code" }).click();
    const card = page.getByTestId("signup-code");
    await expect(card.getByText("ABCDE-23456")).toBeVisible();
    await expect(
      card.getByRole("img", { name: "QR code for Pepper’s sign-up code" }),
    ).toBeVisible();
    expect(
      (calls.name_shelter_pet_guardian?.[0] as { p_guardian: object })
        .p_guardian,
    ).toMatchObject({
      adopter_name: "Pat Adopter",
      adopter_email: "pat@example.invalid",
      consent_basis: "adopter_requested",
    });
    expect(calls.send_adoption_activation).toBeUndefined();
    // The paperwork goes to this adoption's private folder before the code.
    expect(calls.upload?.[0]).toMatch(
      new RegExp(`^shelter/${orgId}/${activationId}/[0-9a-f-]{36}\\.pdf$`),
    );
    expect(calls.set_adoption_paperwork).toEqual([
      { p_activation_id: activationId, p_path: calls.upload?.[0] },
    ]);
    await expectNoOverflow(page);
    await expectAccessible(page, ".recordPage");

    // Back on the grid, the pet shows where it stands.
    await page.getByRole("button", { name: "Back to pets" }).click();
    await expect(
      page.getByRole("row", { name: /Pepper/ }).getByText("Code ready"),
    ).toBeVisible();
    await expectNoOverflow(page);
    // The sticky header would otherwise cover what the page scrolled under it.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectAccessible(page, ".shelterAdoptions");
  });
}

test("the grid previews a waiting pet and opens it by keyboard", async ({
  page,
}) => {
  const calls: Calls = {};
  await install(page, calls, { initial: [waiting] });
  await page.goto("/shelter/adoptions");
  await page.getByRole("button", { name: "Preview Pepper" }).press("Enter");
  const panel = page.getByRole("region", { name: "Pepper" });
  await expect(panel.getByRole("heading", { name: "Pepper" })).toBeFocused();
  await expect(panel.getByText("ABCDE-23456")).toBeVisible();
  await expect(panel.getByText("Loves fetch")).toBeVisible();

  await panel
    .getByRole("button", { name: "Next: Hand over the card" })
    .press("Enter");
  await expect(
    page.getByRole("heading", { level: 1, name: "Pepper" }),
  ).toBeFocused();

  const withdraw = page.getByRole("button", { name: /^Withdraw invitation/ });
  await withdraw.click();
  await expect(page.getByLabel("Why withdraw it?")).toBeVisible();
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByRole("button", { name: /^Withdraw pet/ }).click();
  await page.getByRole("button", { name: "Keep the pet" }).click();
  expect(calls.withdraw_adoption_activation).toBeUndefined();
  expect(calls.withdraw_shelter_pet).toBeUndefined();
});

test("an adopted pet shows no Guardian details or shelter actions", async ({
  page,
}) => {
  await install(
    page,
    {},
    {
      initial: [
        {
          ...waiting,
          pet_status: "adopted",
          invite_status: "accepted",
          adopter_name: null,
          adopter_email: null,
          signup_code: null,
          adopted_at: "2026-12-20T12:00:00Z",
          can_edit: false,
          can_send: false,
          can_issue_code: false,
          can_correct_email: false,
          can_withdraw_invite: false,
          can_withdraw_pet: false,
        },
      ],
    },
  );
  await page.goto(`/shelter/adoptions?record=${shelterPetId}`);
  await page.getByText("Guardian has the card").click();
  await expect(page.getByText(/their details are private/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Withdraw/ })).toHaveCount(0);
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

test("the adopter says the pet is not theirs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls: Calls = {};
  await install(page, calls);
  await page.goto("/adopted#code=ABCDE-23456");
  const pet = page.getByRole("region", { name: "Pepper" });
  await pet.getByRole("button", { name: "This isn’t my pet" }).click();
  await expect(
    pet.getByRole("heading", { name: "Decline this adoption?" }),
  ).toBeVisible();
  await expectNoOverflow(page);
  await expectAccessible(page, ".adoptionClaim");
  await pet.getByRole("button", { name: "Go back" }).click();
  expect(calls.decline_adoption_signup_code).toBeUndefined();

  await pet.getByRole("button", { name: "This isn’t my pet" }).click();
  await pet.getByRole("button", { name: "Yes, this isn’t my pet" }).click();
  await expect(
    page.getByRole("heading", { name: "Thanks for letting us know" }),
  ).toBeVisible();
  expect(calls.decline_adoption_signup_code).toEqual([
    { p_code: "ABCDE23456" },
  ]);
  expect(calls.accept_adoption_signup_code).toBeUndefined();
  await expectAccessible(page, ".adoptionClaim");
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

test("the grid and record fit a 360px phone with 44px touch targets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await install(page, {}, { initial: [waiting] });
  await page.goto("/shelter/adoptions");
  const small = async () => {
    const sizes = await page
      .locator(
        ".shelterAdoptions button:visible, .shelterAdoptions summary:visible, .recordPage button:visible, .recordPage summary:visible, .adoptionForm__consent:visible",
      )
      .evaluateAll((els) =>
        els.map((el) => [
          el.textContent?.trim(),
          el.getBoundingClientRect().height,
        ]),
      );
    for (const [name, height] of sizes) {
      expect(height, String(name)).toBeGreaterThanOrEqual(44);
    }
  };
  await page.getByRole("button", { name: "Add a pet" }).click();
  await expectNoOverflow(page);
  await small();
  await page.getByRole("button", { name: "Pepper", exact: true }).click();
  await page.getByRole("button", { name: "Correct email" }).click();
  await expectNoOverflow(page);
  await expectAccessible(page, ".recordPage");
  await small();
});

test("a failed list load says so without breaking the page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, {}, { failList: true });
  await page.goto("/shelter/adoptions");
  await expect(page.getByRole("alert")).toContainText(
    "We couldn’t load your pets.",
  );
  await expectNoOverflow(page);
  await expectAccessible(page, ".shelterAdoptions");
});

test("a named adoption without paperwork asks for it before the code", async ({
  page,
}) => {
  const calls: Calls = {};
  await page.setViewportSize({ width: 390, height: 900 });
  await install(page, calls, {
    initial: [{ ...waiting, invite_status: "not_sent", signup_code: null }],
    paperwork: null,
  });
  await page.goto(`/shelter/adoptions?record=${shelterPetId}`);
  await expect(
    page.getByText(/Upload the adoption paperwork to get the sign-up code/),
  ).toBeVisible();
  const getCode = page.getByRole("button", { name: "Get sign-up code" });
  await expect(getCode).toHaveCount(0);
  const input = page.locator('input[aria-label="Adoption paperwork"]');
  await input.setInputFiles({
    ...paperworkFile,
    name: "notes.txt",
    mimeType: "text/plain",
  });
  await expect(page.getByRole("alert")).toHaveText(
    "Choose a PDF, JPEG or PNG file.",
  );
  expect(calls.upload).toBeUndefined();
  await input.setInputFiles(paperworkFile);
  await expect(page.getByText("Paperwork saved.")).toBeVisible();
  await expect(getCode).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Replace paperwork" }),
  ).toBeVisible();
  await expectNoOverflow(page);
  await expectAccessible(page, ".recordPage");
  await page.screenshot({
    path: test.info().outputPath("paperwork.png"),
    fullPage: true,
  });
});
