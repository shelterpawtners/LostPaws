import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// issue 607 L4: foster care, custody history and a shelter-started return on the
// shelter's pet page. Synthetic data only.
const orgId = "40000000-0000-4000-8000-000000000071";
const fosterId = "80000000-0000-4000-8000-000000000071";
const pet = {
  shelter_pet_id: "70000000-0000-4000-8000-000000000071",
  pet_id: "60000000-0000-4000-8000-000000000071",
  shelter_organization_id: orgId,
  pet_status: "adoptable",
  invite_status: null,
  pet_name: "Pepper",
  species: "dog",
  breed: "Terrier mix",
  sex: "female",
  approximate_birth_date: "2023-05-01",
  microchip_number: "985112000000771",
  source_animal_id: "AN-77",
  photo_path: null,
  report_card: {},
  certified_at: "2026-12-11T12:00:00Z",
  health_facts: null,
  needs_recertify: false,
  certificate_code: "SC-ABCD-2345",
  adopter_name: null,
  adopter_email: null,
  signup_code: null,
  adopted_at: null,
  can_edit: true,
  can_withdraw_pet: false,
  created_at: "2026-11-02T15:00:00Z",
  total_count: 1,
};
const adopted = { ...pet, pet_status: "adopted", can_edit: false };
const past = {
  foster_id: "80000000-0000-4000-8000-000000000070",
  foster_name: "Sam Sample",
  starts_on: "2026-11-05",
  ends_on: "2026-11-20",
  ended_on: "2026-11-18",
};
const history = [
  {
    step_no: 1,
    holder_kind: "shelter",
    holder_label: "Synthetic Royal Oak Shelter",
    started_at: "2026-09-01T15:00:00Z",
    ended_at: "2026-09-20T15:00:00Z",
    end_reason: "adopted",
    is_current: false,
  },
  {
    step_no: 2,
    holder_kind: "guardian",
    holder_label: "Guardian 1",
    started_at: "2026-09-20T15:00:00Z",
    ended_at: "2026-11-02T15:00:00Z",
    end_reason: "returned",
    is_current: false,
  },
  {
    step_no: 3,
    holder_kind: "shelter",
    holder_label: "Synthetic Royal Oak Shelter",
    started_at: "2026-11-02T15:00:00Z",
    ended_at: null,
    end_reason: null,
    is_current: true,
  },
  {
    step_no: 4,
    holder_kind: "foster",
    holder_label: "Foster care",
    started_at: "2026-11-05T00:00:00Z",
    ended_at: "2026-11-18T00:00:00Z",
    end_reason: "foster_ended",
    is_current: false,
  },
];

type Calls = Record<string, Record<string, unknown>[]>;

async function install(
  page: Page,
  calls: Calls,
  { row = pet as typeof pet, fosterReads = true } = {},
) {
  let fosters: (
    typeof past | (Omit<typeof past, "ended_on"> & { ended_on: null })
  )[] = [past];
  let move: Record<string, unknown> | null = null;
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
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
    const body = route.request().postDataJSON();
    (calls[name] ??= []).push(body);
    switch (name) {
      case "list_shelter_pets":
        await json(route, [row]);
        return true;
      case "pet_custody_history":
        await json(route, history);
        return true;
      case "shelter_pet_fosters":
        if (fosterReads) await json(route, fosters);
        else await json(route, { code: "PGRST202", message: "not found" }, 404);
        return true;
      case "start_pet_foster":
        fosters = [
          {
            foster_id: fosterId,
            foster_name: body.p_foster_name,
            starts_on: body.p_starts_on,
            ends_on: body.p_ends_on,
            ended_on: null,
          },
          past,
        ];
        await json(route, [{ foster_id: fosterId, changed: true }]);
        return true;
      case "end_pet_foster":
        fosters = fosters.map((f) =>
          f.ended_on ? f : { ...f, ended_on: body.p_ended_on },
        );
        await json(route, [{ foster_id: fosterId, changed: true }]);
        return true;
      case "list_pet_moves":
        await json(route, move ? [move] : []);
        return true;
      case "shelter_start_pet_return":
        move = {
          move_id: "90000000-0000-4000-8000-000000000071",
          pet_id: row.pet_id,
          pet_name: row.pet_name,
          move_kind: "return",
          move_status: "requested",
          started_side: "shelter",
          shelter_name: "Synthetic Royal Oak Shelter",
          reason: body.p_reason,
          requested_at: "2026-12-31T15:00:00Z",
          can_confirm: false,
          can_close: true,
          can_review: false,
          consent_state: "waiting",
          can_agree: false,
          can_decide: false,
          decision_opens_at: "2027-01-07T15:00:00Z",
        };
        await json(route, [{ move_id: move.move_id, changed: true }]);
        return true;
      case "list_shelter_pet_offers":
      case "list_shelter_pet_claims":
        await json(route, []);
        return true;
    }
    return false;
  });
  await page.goto("/");
}

const open = async (page: Page) => {
  await page.goto(`/shelter/adoptions?record=${pet.shelter_pet_id}`);
  await expect(page.getByRole("heading", { name: "Pepper" })).toBeVisible();
};

async function check(page: Page, shot: string) {
  const axe = await new AxeBuilder({ page })
    .include(".recordPage")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(scroll).toBeLessThanOrEqual(client);
  const dir = process.env.SHOT_DIR;
  if (dir)
    await page.locator(".recordPage").screenshot({
      path: `${dir}/${shot}-${client < 600 ? "phone" : "desktop"}.png`,
    });
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const [size, width, height] of [
  ["phone", 390, 844],
  ["desktop", 1280, 900],
] as const) {
  test(`staff place a pet with a foster and end it, on ${size}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const calls: Calls = {};
    await install(page, calls);
    await open(page);
    await page.getByRole("tab", { name: "Foster care" }).click();
    await page.getByRole("button", { name: "Place with foster" }).click();
    await expect(page.getByRole("alert")).toHaveText("Add the foster’s name.");
    await page.getByLabel("Foster’s name").fill("Fran Foster");
    await page.getByLabel("Planned end date").fill("2030-01-15");
    await check(page, "foster-start");
    await page.getByRole("button", { name: "Place with foster" }).click();
    await expect(
      page.getByRole("form", { name: "End foster care" }),
    ).toContainText("Fran Foster has Pepper since");
    expect(calls.start_pet_foster[0]).toMatchObject({
      p_shelter_pet_id: pet.shelter_pet_id,
      p_foster_name: "Fran Foster",
      p_ends_on: "2030-01-15",
    });
    await check(page, "foster-open");
    await page.getByRole("button", { name: "End foster care" }).click();
    await expect(
      page.getByRole("button", { name: "Place with foster" }),
    ).toBeVisible();
    expect(calls.end_pet_foster[0]).toMatchObject({ p_foster_id: fosterId });

    await page.getByRole("tab", { name: "History" }).click();
    const list = page.getByRole("list", { name: "Custody history" });
    await expect(list.getByRole("listitem")).toHaveCount(4);
    await expect(list).toContainText("Returned to the shelter");
    await expect(list).toContainText("11/5/2026 to 11/18/2026");
    await check(page, "history");
  });

  test(`staff start a return and see the 7-day rule, on ${size}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const calls: Calls = {};
    await install(page, calls, { row: adopted });
    await open(page);
    await expect(page.getByRole("tab", { name: "Foster care" })).toHaveCount(0);
    await page.getByRole("tab", { name: "Return" }).click();
    await page.getByRole("button", { name: "Start a return" }).click();
    const form = page.getByRole("form", { name: "Start a return" });
    await expect(form).toContainText("The Guardian has 7 days to agree.");
    await page.getByLabel("Reason").fill("They asked us to take Pepper back.");
    await check(page, "return-start");
    await page.getByRole("button", { name: "Ask the Guardian" }).click();
    await expect(page.getByText("Waiting for the Guardian")).toBeVisible();
    expect(calls.shelter_start_pet_return[0]).toMatchObject({
      p_shelter_pet_id: pet.shelter_pet_id,
    });
    await check(page, "return-waiting");
  });
}

test("foster care stays hidden until the database can list placements", async ({
  page,
}) => {
  const calls: Calls = {};
  await install(page, calls, { fosterReads: false });
  await open(page);
  await expect(page.getByRole("tab", { name: "History" })).toBeVisible();
  await expect.poll(() => calls.shelter_pet_fosters?.length).toBeTruthy();
  await expect(page.getByRole("tab", { name: "Foster care" })).toHaveCount(0);
});
