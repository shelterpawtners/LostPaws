// Issue 607: the administrator's page of all pets on /administration.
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

const shots = process.env.CRM_SHOTS;
const shelterId = "16000000-0000-4000-8000-000000000608";
const pepper = "50000000-0000-4000-8000-000000000001";

const pet = (id: string, extra: Record<string, unknown> = {}) => ({
  pet_id: id,
  pet_name: "Pepper",
  species: "dog",
  breed: "Terrier mix",
  sex: "female",
  life_status: "living",
  record_status: "active",
  created_at: "2026-12-20T12:00:00Z",
  home: "guardian",
  guardian_id: userId,
  guardian_name: "Pat Guardian",
  guardian_email: "pat@example.invalid",
  guardian_count: 1,
  shelter_organization_id: shelterId,
  shelter_name: "Synthetic Royal Oak Shelter",
  card_state: "active",
  certificate_code: "SC-SYNTHETIC",
  card_issued_at: "2026-12-20T12:00:00Z",
  adoption_state: "verified",
  claimed_count: 2,
  redeemed_count: 1,
  reversed_count: 0,
  open_case_count: 1,
  case_count: 1,
  look_reasons: ["support_open", "use_disputed"],
  total_count: 3,
  ...extra,
});
const record = {
  microchips: [{ number: "985000000000607", state: "unverified" }],
  guardians: [
    {
      member_id: userId,
      name: "Pat Guardian",
      email: "pat@example.invalid",
      relationship: "primary",
      status: "active",
      started_at: "2026-12-20T12:00:00Z",
      ended_at: null,
      end_reason: null,
    },
  ],
  shelters: [
    {
      organization_id: shelterId,
      name: "Synthetic Royal Oak Shelter",
      status: "adopted",
      started_at: "2026-11-01T12:00:00Z",
      ended_at: "2026-12-20T12:00:00Z",
      shelter_reference: "A-607",
    },
  ],
  adoptions: [
    {
      shelter_name: "Synthetic Royal Oak Shelter",
      status: "verified",
      path: "shelter_record",
      adoption_date: "2026-12-20",
      verified_at: "2026-12-20T12:00:00Z",
      reason: null,
    },
  ],
  cards: [
    {
      code: "SC-SYNTHETIC",
      stands: true,
      shelter_name: "Synthetic Royal Oak Shelter",
      issued_at: "2026-12-20T12:00:00Z",
      revoked_at: null,
      reason: null,
    },
  ],
  moves: [],
  disputes: [
    {
      redemption_id: "16000000-0000-4000-8000-000000000611",
      business_name: "Main Street Pet Supply",
      offer_title: "Ten dollars off food",
      note: "Not our customer",
      reported_at: "2026-12-30T12:00:00Z",
      open: true,
      outcome: null,
    },
  ],
  cases: [
    {
      ticket_id: "t1",
      reference: "SP-SYNTHETIC1",
      subject: "The shop could not read my card",
      category: "marketplace_offer",
      severity: "p2",
      status: "new",
      about: "card",
      reporter_name: "Pat Guardian",
      created_at: "2026-12-30T12:00:00Z",
    },
  ],
  pledges: [],
};

type Calls = { name: string; args: Record<string, unknown> }[];

async function install(page: Page): Promise<Calls> {
  const calls: Calls = [];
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
    calls.push({ name, args: route.request().postDataJSON() ?? {} });
    switch (name) {
      case "platform_pets":
        await json(route, [
          pet(pepper),
          pet("50000000-0000-4000-8000-000000000002", {
            pet_name: "Biscuit",
            species: "cat",
            home: "shelter",
            guardian_id: null,
            guardian_name: null,
            guardian_email: null,
            open_case_count: 0,
            case_count: 0,
            look_reasons: [],
          }),
          pet("50000000-0000-4000-8000-000000000003", {
            pet_name: "Olive",
            shelter_name: null,
            card_state: "none",
            certificate_code: null,
            adoption_state: "waiting",
            open_case_count: 0,
            case_count: 0,
            look_reasons: ["proof_waiting"],
          }),
        ]);
        return true;
      case "platform_pet_record":
        await json(route, record);
        return true;
      case "platform_transactions":
        await json(route, []);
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
  test(`all pets and one record at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page);
    await page.goto("/administration?page=pets");
    const table = page.getByRole("table", { name: "Pets" });
    await expect(table.getByRole("row")).toHaveCount(4);
    await expect(table).toContainText("Business disputes a use");
    await sound(page);
    await touchable(page);
    await shot(page, `pets-${width}`);

    await page.getByRole("button", { name: "Needs a look 2" }).click();
    await expect(table.getByRole("row")).toHaveCount(3);
    await page.getByRole("button", { name: "Preview Pepper" }).click();
    await expect(page.getByText("1 open, 1 in all")).toBeVisible();
    // The chip is on the full record only.
    await expect(page.getByText(/985000000000607/)).toHaveCount(0);
    await sound(page);
    await page.getByRole("button", { name: "View record" }).click();

    await expect(page.getByText(/985000000000607/)).toBeVisible();
    await expect(
      page.getByText("The shop could not read my card"),
    ).toBeVisible();
    await expect(page.getByText("Not our customer")).toBeVisible();
    await sound(page);
    await touchable(page);
    await shot(page, `pet-record-${width}`);

    await page.getByRole("tab", { name: "Card use" }).click();
    await expect(page.getByText("No claims yet.")).toBeVisible();
    expect(
      calls.find((c) => c.name === "platform_transactions")?.args,
    ).toMatchObject({ p_pet_id: pepper });
    await page.getByRole("tab", { name: "History" }).click();
    await expect(page.getByText(/Shelter’s number A-607/)).toBeVisible();
    await sound(page);
    await shot(page, `pet-history-${width}`);
    await page.getByRole("tab", { name: "Pledges" }).click();
    await expect(page.getByText(/No pledges recorded/)).toBeVisible();
  });
}
