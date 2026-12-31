// Issue 607: the pages wired from the L1 to L5 packets, reached from their
// menus. Intercepted backend, synthetic data only.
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

const shelterId = "16000000-0000-4000-8000-000000000608";
const secondShelterId = "16000000-0000-4000-8000-000000000609";
const shopId = "16000000-0000-4000-8000-000000000607";
const petId = "50000000-0000-4000-8000-000000000001";
const shots = process.env.CRM_SHOTS;

const membership = (id: string, name: string, type: string) => ({
  organization_id: id,
  role: "owner",
  organizations: {
    id,
    public_name: name,
    organization_type_code: type,
    organization_type: type,
    status: "active",
  },
});

const move = (extra: Record<string, unknown> = {}) => ({
  move_id: "17000000-0000-4000-8000-000000000001",
  pet_id: petId,
  pet_name: "Pepper",
  move_kind: "return",
  move_status: "requested",
  started_side: "guardian",
  shelter_name: "Synthetic Shelter",
  reason: "Moving abroad",
  new_guardian_name: null,
  new_guardian_email: null,
  requested_at: "2026-12-30T12:00:00Z",
  decided_at: null,
  can_confirm: false,
  can_close: false,
  can_review: false,
  consent_state: null,
  can_agree: false,
  can_decide: false,
  decision_opens_at: null,
  ...extra,
});

// A return the shelter started, waiting for the Guardian.
const asked = (extra: Record<string, unknown> = {}) =>
  move({
    move_id: "17000000-0000-4000-8000-000000000002",
    pet_name: "Coco",
    started_side: "shelter",
    reason: "Found as a stray",
    consent_state: "waiting",
    decision_opens_at: "2027-01-06T12:00:00Z",
    ...extra,
  });

type Calls = { name: string; args: Record<string, unknown> }[];

async function install(
  page: Page,
  role: string,
  memberships: unknown[] = [],
): Promise<Calls> {
  const calls: Calls = [];
  let confirmed = false;
  let started = false;
  let decided = false;
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").pop()!;
    const reply = async (body: unknown) => {
      await json(route, body);
      return true;
    };
    if (method === "GET") {
      if (name === "user_roles")
        return reply([{ role_code: role, user_id: userId }]);
      if (name === "organization_memberships") return reply(memberships);
      return path.startsWith("/rest/v1/") ? reply([]) : false;
    }
    if (method !== "POST" || !path.includes("/rpc/")) return false;
    const args = route.request().postDataJSON() ?? {};
    calls.push({ name, args });
    switch (name) {
      case "platform_signup_totals":
        return reply(
          [1, 7, 30].flatMap((window_days) =>
            ["signups", "email_confirmed", "needs_look"].map((measure) => ({
              window_days,
              measure,
              total: 1,
            })),
          ),
        );
      case "platform_signups":
        return reply([
          {
            member_id: userId,
            full_name: "Pat Guardian",
            email: "pat@example.invalid",
            joined_at: "2026-12-30T12:00:00Z",
            arrived_as: "guardian",
            sign_up_method: "email",
            email_confirmed: false,
            profile_completed: false,
            profile_missing: ["location"],
            city: null,
            postal_code: null,
            pet_count: 0,
            opened_count: 0,
            claimed_count: 0,
            last_active_at: null,
            review_reasons: ["email_unconfirmed"],
            total_count: 1,
          },
        ]);
      case "platform_guardian_leads":
        return reply([
          {
            activation_id: petId,
            shelter_organization_id: shelterId,
            shelter_name: "Synthetic Shelter",
            pet_name: "Pepper",
            species: "dog",
            adopter_name: "Pat Adopter",
            adopter_email: "pat@example.invalid",
            stage: "new",
            named_at: "2026-12-28T12:00:00Z",
            invited_at: "2026-12-28T12:00:00Z",
            next_follow_up_on: null,
            contact_removed: false,
            total_count: 1,
          },
        ]);
      case "platform_guardian_lead_settings":
        return reply([
          { enabled: false, reminder_days: [3, 10], shelter_alert_day: 75 },
        ]);
      case "platform_business_report_queue":
        return reply([
          {
            item_kind: "dispute",
            organization_id: shopId,
            business_name: "Main Street Pet Supply",
            month: "2026-12-01",
            redemption_id: "18000000-0000-4000-8000-000000000001",
            opened_at: "2027-01-03T12:00:00Z",
            note: "Not our sale",
            is_late: false,
            state: "open",
          },
          {
            item_kind: "late_report",
            organization_id: secondShelterId,
            business_name: "Corner Cafe",
            month: "2026-12-01",
            redemption_id: null,
            opened_at: "2027-02-16T05:00:00Z",
            note: null,
            is_late: false,
            state: "late",
          },
        ]);
      case "list_shelter_pets":
        return reply([
          {
            shelter_pet_id: petId,
            pet_id: petId,
            pet_name: "Coco",
            source_animal_id: "AN-2",
            pet_status: "adopted",
            created_at: "2026-01-01T00:00:00Z",
            total_count: 1,
          },
        ]);
      case "shelter_start_pet_return":
        started = true;
        return reply([]);
      case "platform_decide_pet_return":
        decided = true;
        return reply([]);
      case "list_pet_moves":
        return reply(
          args.p_shelter_organization_id
            ? [
                move(
                  confirmed
                    ? { move_status: "confirmed" }
                    : { can_confirm: true, can_close: true },
                ),
                ...(started ? [asked()] : []),
              ]
            : [
                move(),
                asked(
                  decided
                    ? { consent_state: "approved", decision_opens_at: null }
                    : { can_decide: true },
                ),
              ],
        );
      case "confirm_pet_move":
        confirmed = true;
        return reply([]);
      case "shelter_dashboard_counts":
        return reply([
          { bucket: "certify", item_count: 1 },
          { bucket: "in_care", item_count: 1 },
        ]);
      case "shelter_dashboard_items":
        return reply([
          {
            shelter_pet_id: petId,
            pet_name: "Pepper",
            species: "dog",
            source_animal_id: "AN-1",
            due_at: null,
            total_count: 1,
          },
        ]);
      case "shelter_dashboard_report":
        return reply([
          {
            pets_entered: 1,
            adoptions_completed: 0,
            average_days_to_adoption: null,
            offers_used: 0,
          },
        ]);
      case "shelter_dashboard_report_rows":
        return reply([
          {
            metric: "pet_entered",
            shelter_pet_id: petId,
            pet_name: "Pepper",
            species: "dog",
            source_animal_id: "AN-1",
            occurred_at: "2026-12-20T12:00:00Z",
            days_to_adoption: null,
            offer_title: null,
            total_count: 1,
          },
        ]);
      case "business_month_reports":
        return reply([
          {
            month: "2026-12-01",
            opened_on: "2027-01-01",
            day_number: 2,
            state: "open",
            redemption_count: 1,
            unanswered_count: 1,
            disputed_count: 0,
            counted_count: 1,
            submitted_at: null,
            next_due_on: "2027-01-08",
          },
        ]);
      case "business_month_report_lines":
        return reply([
          {
            redemption_id: "18000000-0000-4000-8000-000000000001",
            redeemed_at: "2026-12-30T12:00:00Z",
            offer_title: "Ten dollars off food",
            redemption_status: "confirmed",
            answer: null,
            answer_note: null,
            answered_at: null,
            is_late: false,
            review_outcome: null,
            counted: true,
          },
        ]);
      default:
        return path.includes("/rpc/") ? reply([]) : false;
    }
  });
  return calls;
}

async function sound(page: Page, name: string) {
  const audit = await new AxeBuilder({ page })
    .include("main")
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
  if (shots)
    await page.screenshot({
      path: `${shots}/${name}-${page.viewportSize()!.width}.png`,
      fullPage: true,
    });
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 1280]) {
  test(`admin menu opens the new pages at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page, "platform_admin");
    await page.goto("/administration");
    const menu = page.getByRole("navigation", { name: "Administration pages" });
    for (const [label, proof] of [
      ["Guardian leads", page.getByRole("table", { name: "Guardian leads" })],
      ["Sign-ups", page.getByRole("table", { name: "Sign-ups", exact: true })],
      ["Returns and rehoming", page.getByRole("heading", { name: "Pepper" })],
      ["Report disputes", page.getByText("Not our sale")],
    ] as const) {
      await openFold(page, "menu");
      await menu.getByRole("button", { name: label, exact: true }).click();
      await expect(proof).toBeVisible();
      await sound(page, `admin-${label.toLowerCase().replaceAll(" ", "-")}`);
    }
    await expect(page.getByText(/More than 45 days late/)).toBeVisible();
    await expect(page.getByText(/suspen/i)).toHaveCount(0);

    // Nobody answered the shelter: the administrator decides, with a note.
    await openFold(page, "menu");
    await menu.getByRole("button", { name: "Returns and rehoming" }).click();
    await page.getByRole("button", { name: "Approve return: Coco" }).click();
    await page.getByRole("button", { name: "Approve return" }).click();
    await expect(page.getByText("Give a short reason.")).toBeVisible();
    await page.getByLabel("Reason").fill("No answer in eight days");
    await page.getByRole("button", { name: "Approve return" }).click();
    await expect(page.getByText("Coco’s return is approved.")).toBeVisible();
    expect(
      calls.find((c) => c.name === "platform_decide_pet_return")?.args,
    ).toMatchObject({
      p_decision: "approve",
      p_note: "No answer in eight days",
    });
  });

  test(`removing a lead's details takes a second tap at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page, "platform_admin");
    await page.goto("/administration?page=leads");
    await page.getByText("Pepper").first().click();
    await page.getByRole("button", { name: "Remove contact details" }).click();
    await expect(page.getByText("It can’t be undone.")).toBeVisible();
    const sent = () =>
      calls.filter((c) => c.name.startsWith("platform_remove"));
    expect(sent()).toEqual([]);
    await sound(page, "admin-lead-removal");
    await page.getByRole("button", { name: "Remove contact details" }).click();
    await expect(page.getByText("Contact details removed.")).toBeVisible();
    expect(sent()).toHaveLength(1);
    expect(sent()[0].args).toEqual({ p_activation_id: petId });
  });

  test(`shelter staff move between their pages at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page, "shelter_member", [
      membership(shelterId, "Synthetic Shelter", "shelter"),
      membership(secondShelterId, "Second Shelter", "rescue"),
    ]);
    await page.goto("/shelter/dashboard");
    await page.getByRole("button", { name: /Pets to certify/ }).click();
    await expect(page.getByRole("link", { name: "Pepper" })).toHaveAttribute(
      "href",
      `/shelter/adoptions?shelter=${shelterId}&record=${petId}`,
    );
    await sound(page, "shelter-dashboard");

    const menu = page.getByRole("navigation", { name: "Shelter pages" });
    await menu.getByRole("button", { name: "Returns and rehoming" }).click();
    await expect(page.getByText("Reason: Moving abroad")).toBeVisible();
    await sound(page, "shelter-returns");
    await page.getByRole("button", { name: "Confirm return" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Tick the box to confirm.",
    );
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Confirm return" }).click();
    await expect(
      page.getByText("Pepper is back in your shelter’s care."),
    ).toBeVisible();
    expect(calls.filter((c) => c.name === "confirm_pet_move")).toHaveLength(1);

    // Starting a return asks the Guardian; the shelter cannot confirm yet.
    await page.getByRole("button", { name: "Start a return" }).click();
    await page.getByLabel("Pet", { exact: true }).selectOption(petId);
    await page.getByLabel("Reason").fill("Found as a stray");
    await sound(page, "shelter-start-return");
    await page.getByRole("button", { name: "Ask the Guardian" }).click();
    await expect(page.getByText("Waiting for the Guardian")).toBeVisible();
    await expect(page.getByText(/The Guardian has until/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Confirm return" }),
    ).toHaveCount(0);
    await sound(page, "shelter-return-waiting");

    // A dashboard link opens the pets of the shelter it names.
    await page.goto(`/shelter/adoptions?shelter=${secondShelterId}`);
    await expect(page.getByLabel("Shelter or rescue")).toHaveValue(
      secondShelterId,
    );
    await menu.getByRole("button", { name: "Dashboard" }).click();
    await expect(page).toHaveURL(/\/shelter\/dashboard$/);
  });

  test(`a business opens its monthly report at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page, "partner_admin", [
      membership(shopId, "Main Street Pet Supply", "pet_business"),
    ]);
    await page.goto("/business/reports");
    await expect(page.getByText(/^Ten dollars off food/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Submit December 2026/ }),
    ).toBeDisabled();
    await sound(page, "business-reports");
    await page.getByRole("button", { name: /^Confirm Ten/ }).click();
    await expect
      .poll(() => calls.find((c) => c.name === "answer_business_report_line"))
      .toMatchObject({
        args: { p_organization_id: shopId, p_answer: "confirmed" },
      });
  });
}
