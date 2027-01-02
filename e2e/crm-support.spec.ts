// Issue 607: support cases for every member on /administration.
// Intercepted backend, synthetic data only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  userId,
} from "./helpers/intercepted-harness";
import { openFold } from "./helpers/phone-folds";

const shots = process.env.CRM_SHOTS;
const first = "70000000-0000-4000-8000-000000000001";

const row = (id: string, extra: Record<string, unknown> = {}) => ({
  ticket_id: id,
  reference_code: "SP-SYNTHETIC1",
  subject: "The shop could not read my card",
  description: "They said the code was not valid.",
  category: "other",
  severity: "p3",
  status: "new",
  is_open: true,
  outcome: null,
  member_id: userId,
  member_name: "Pat Guardian",
  member_email: "pat@example.invalid",
  personas: ["guardian"],
  organization_names: [],
  pet_id: null,
  pet_name: null,
  offer_title: null,
  business_name: null,
  opened_by_admin: false,
  created_at: "2026-12-30T12:00:00Z",
  updated_at: "2026-12-30T12:00:00Z",
  handled_at: null,
  total_count: 4,
  ...extra,
});

type Calls = { name: string; args: Record<string, unknown> }[];

async function install(page: Page): Promise<Calls> {
  const calls: Calls = [];
  let worked: Record<string, unknown> = {};
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (method === "GET") {
      if (name === "user_roles") {
        await json(route, [{ role_code: "platform_admin", user_id: userId }]);
        return true;
      }
      if (
        name === "pet_death_records" ||
        name === "adoption_evidence_reviews" ||
        name === "contribution_ledger"
      ) {
        await json(route, []);
        return true;
      }
      return false;
    }
    if (method !== "POST" || !path.includes("/rpc/")) return false;
    const args = route.request().postDataJSON() ?? {};
    calls.push({ name, args });
    switch (name) {
      case "platform_support_cases":
        await json(route, [
          row(first, worked),
          row("70000000-0000-4000-8000-000000000002", {
            subject: "Our shelter page will not save",
            member_name: "Sam Shelter",
            personas: ["guardian", "shelter"],
            organization_names: ["Synthetic Royal Oak Shelter"],
            category: "bug",
            severity: "p1",
            status: "investigating",
          }),
          row("70000000-0000-4000-8000-000000000003", {
            subject: "A code was used twice",
            member_name: "Blake Business",
            personas: ["business"],
            category: "marketplace_offer",
            severity: "p2",
            status: "waiting_on_user",
          }),
          row("70000000-0000-4000-8000-000000000004", {
            subject: "How do I change my email?",
            personas: [],
            category: "account_auth",
            status: "resolved",
            is_open: false,
            outcome: "answered",
            handled_at: "2026-12-31T12:00:00Z",
          }),
        ]);
        return true;
      case "platform_support_case_history":
        await json(route, [
          {
            entry_id: "e1",
            kind: "message",
            author_name: "Pat Guardian",
            from_member: true,
            is_internal: false,
            body: "It happened again today.",
            details: null,
            created_at: "2026-12-30T13:00:00Z",
          },
          {
            entry_id: "e2",
            kind: "status_changed",
            author_name: "Synthetic Founder",
            from_member: false,
            is_internal: true,
            body: null,
            details: { from: "new", to: "investigating" },
            created_at: "2026-12-30T14:00:00Z",
          },
        ]);
        return true;
      case "platform_update_support_case":
        worked = {
          category: args.p_category,
          severity: args.p_severity,
          status: args.p_status,
          outcome: args.p_outcome,
          is_open: false,
        };
        await json(route, []);
        return true;
      case "platform_member_pets":
        await json(route, [
          {
            pet_id: "p1",
            pet_name: "Pepper",
            species: "dog",
            breed: null,
            relationship: "primary",
            guardian_since: "2026-12-20T12:00:00Z",
            life_status: "living",
            certificate_code: null,
            shelter_name: null,
            card_issued_at: null,
          },
        ]);
        return true;
      case "platform_link_support_pet":
        await json(route, null);
        return true;
      case "platform_open_support_case":
        await json(route, first);
        return true;
      case "platform_members":
        await json(route, [
          {
            member_id: userId,
            full_name: "Pat Guardian",
            email: "pat@example.invalid",
            email_confirmed: true,
            joined_at: "2026-12-20T12:00:00Z",
            last_sign_in_at: null,
            is_admin: false,
            organization_names: [],
            pet_count: 1,
            sheltercard_count: 1,
            claimed_count: 0,
            redeemed_count: 0,
            total_count: 1,
          },
        ]);
        return true;
    }
    return false;
  });
  return calls;
}

async function sound(page: Page) {
  const audit = await new AxeBuilder({ page })
    .include(".workspace")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    audit.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
    ),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}
/** Every visible control in the kit is at least 44px tall. */
async function touchable(page: Page) {
  const small = await page
    .locator(
      ".workspaceMain button:visible, .workspaceMenu button:visible, .gridColumns summary:visible",
    )
    .evaluateAll((els) =>
      els
        .filter((el) => !el.closest("thead"))
        .map((el) => [
          el.textContent?.trim(),
          el.getBoundingClientRect().height,
        ])
        .filter(([, height]) => Number(height) < 43.9),
    );
  expect(small).toEqual([]);
}
async function shot(page: Page, name: string) {
  if (shots)
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`support cases for everyone at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page);
    await page.goto("/administration?page=support");
    const table = page.getByRole("table", { name: "Support cases" });
    // Open cases first; the handled one is a view away.
    await expect(table.getByRole("row")).toHaveCount(4);
    await sound(page);
    await touchable(page);
    // A person with two roles is found under each.
    const persona = page.getByRole("combobox", { name: "Who they are" });
    await openFold(page, "filters");
    await persona.selectOption("Shelter or rescue");
    await expect(table.getByRole("row")).toHaveCount(2);
    await persona.selectOption("Guardian");
    await expect(table.getByRole("row")).toHaveCount(3);
    await persona.selectOption("");
    await page.getByRole("button", { name: "Handled 1" }).click();
    await expect(table).toContainText("Question answered");
    await page.getByRole("button", { name: "All 4" }).click();
    await sound(page);
    await shot(page, `support-${width}`);

    await table
      .getByRole("button", {
        name: "The shop could not read my card",
        exact: true,
      })
      .click();
    await expect(page.getByText("It happened again today.")).toBeVisible();
    await expect(
      page.getByText("Status changed from New to Working on it"),
    ).toBeVisible();
    const form = page.getByRole("form", { name: "Work this case" });
    await form.getByLabel("Type").selectOption("Using a ShelterCARD");
    await form.getByLabel("Status").selectOption("Resolved");
    // A handled case needs an outcome.
    await form.getByRole("button", { name: "Save case" }).click();
    await expect(form.getByText("Choose how the case ended.")).toBeVisible();
    expect(calls.some((c) => c.name === "platform_update_support_case")).toBe(
      false,
    );
    await sound(page);
    await touchable(page);
    await shot(page, `support-case-${width}`);
    await form.getByLabel("How it ended").selectOption("Offer use reversed");
    await form.getByLabel("Internal note").fill("Called the shop");
    await form.getByRole("button", { name: "Save case" }).click();
    await expect(page.getByText("The case is saved.")).toBeVisible();
    expect(
      calls.find((c) => c.name === "platform_update_support_case")?.args,
    ).toEqual({
      p_ticket_id: first,
      p_category: "card_use",
      p_severity: "p3",
      p_status: "resolved",
      p_outcome: "use_reversed",
      p_note: "Called the shop",
    });

    await page.getByRole("tab", { name: "Pet" }).click();
    await page
      .getByRole("combobox", { name: "Pet", exact: true })
      .selectOption("Pepper");
    await page.getByRole("button", { name: "Save pet" }).click();
    await expect(
      page.getByText("The case is linked to the pet."),
    ).toBeVisible();
    await sound(page);
  });

  test(`a case opened for a member at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page);
    await page.goto(`/administration?page=savers&record=${userId}`);
    await page.getByRole("tab", { name: "Support" }).click();
    await expect(
      page.getByRole("link", { name: "A code was used twice" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Open a support case" }).click();
    await page.getByLabel("Subject").fill("Called about a lost card");
    await page.getByLabel("What happened").fill("Wants a new code.");
    await sound(page);
    await touchable(page);
    await shot(page, `support-open-${width}`);
    await page.getByRole("button", { name: "Open case" }).click();
    await expect(page.getByText("The case is open.")).toBeVisible();
    expect(
      calls.find((c) => c.name === "platform_open_support_case")?.args,
    ).toMatchObject({ p_member_id: userId, p_category: "card_use" });
  });
}
