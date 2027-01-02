// Issue 607, packet K: the CRM workspace kit on /administration (Partners) and
// /shelter/adoptions. Intercepted backend, synthetic data only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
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

const orgId = "16000000-0000-4000-8000-000000000607";
const shelterId = "16000000-0000-4000-8000-000000000608";
const shots = process.env.CRM_SHOTS;

const partner = (id: string, extra: Record<string, unknown>) => ({
  organization_id: id,
  public_name: "Synthetic Royal Oak Rescue",
  organization_kind: "rescue",
  is_business: false,
  status: "draft",
  verified_at: null,
  public_email: "rescue@example.invalid",
  public_phone: null,
  website_url: null,
  owner_name: "Synthetic Owner",
  owner_email: "owner@example.invalid",
  terms_version: null,
  terms_accepted_at: null,
  live_offers: 0,
  created_at: "2026-12-27T12:00:00Z",
  total_count: 2,
  ...extra,
});
const shop = partner(orgId, {
  public_name: "Main Street Pet Supply",
  organization_kind: "pet_business",
  is_business: true,
  status: "active",
  terms_version: "2027-01",
  terms_accepted_at: "2026-12-28T12:00:00Z",
  live_offers: 3,
  created_at: "2026-12-29T12:00:00Z",
});

const pet = (
  id: string,
  name: string,
  extra: Record<string, unknown> = {},
) => ({
  shelter_pet_id: id,
  pet_id: id,
  pet_status: "waiting_for_guardian",
  invite_status: "code_issued",
  pet_name: name,
  species: "dog",
  breed: "Terrier mix",
  sex: "female",
  microchip_number: null,
  adopter_name: "Pat Adopter",
  adopter_email: "pat@example.invalid",
  adoption_date: "2026-12-15",
  activation_id: id,
  report_card: { personality: "Loves fetch" },
  needs_recertify: false,
  signup_code: "ABCDE23456",
  expires_at: "2099-01-14T12:00:00Z",
  can_issue_code: true,
  can_edit: true,
  can_withdraw_invite: true,
  can_withdraw_pet: true,
  created_at: "2026-12-16T12:00:00Z",
  total_count: 2,
  ...extra,
});

type Calls = { name: string; args: Record<string, unknown> }[];

const offerId = "16000000-0000-4000-8000-000000000609";
const offer = (held: boolean) => ({
  offer_id: offerId,
  organization_id: orgId,
  business_name: "Main Street Pet Supply",
  organization_status: "active",
  title: "Ten dollars off food",
  state: held ? "on_hold" : "live",
  starts_at: null,
  ends_at: "2099-01-31T12:00:00Z",
  published_at: "2026-12-29T12:00:00Z",
  hold_reason: held ? "Check the price" : null,
  held_at: held ? "2026-12-30T12:00:00Z" : null,
  held_by_name: held ? "Synthetic Founder" : null,
  review_hold_id: null,
  claimed_count: 1,
  redeemed_count: 1,
  remaining_count: null,
  summary: "Any bag of food.",
  details: null,
  terms: "One per visit.",
  redemption_instructions: "Show your code.",
  disclosure: null,
  destination_url: null,
  image_path: null,
  scope_names: ["Food"],
  standard_benefit: null,
  certified_benefit: null,
  created_at: "2026-12-29T12:00:00Z",
  total_count: 1,
});
const transaction = (reversed: boolean) => ({
  claim_id: "16000000-0000-4000-8000-000000000610",
  redemption_id: "16000000-0000-4000-8000-000000000611",
  offer_id: offerId,
  offer_title: "Ten dollars off food",
  organization_id: orgId,
  business_name: "Main Street Pet Supply",
  member_id: userId,
  member_name: "Pat Guardian",
  pet_name: "Pepper",
  state: reversed ? "reversed" : "redeemed",
  claimed_at: "2026-12-29T12:00:00Z",
  expires_at: null,
  redeemed_at: "2026-12-30T12:00:00Z",
  redeemed_by_name: "Shop Owner",
  retail_amount_minor: 4000,
  paid_amount_minor: 3000,
  reversed_at: reversed ? "2026-12-31T12:00:00Z" : null,
  reversal_reason: reversed ? "Wrong customer" : null,
  can_reverse: !reversed,
  total_count: 1,
});

async function install(page: Page): Promise<Calls> {
  const calls: Calls = [];
  let rescueStatus = "draft";
  let stage = "new";
  let followUp: string | null = "2026-12-01";
  let held = false;
  let reversed = false;
  const notes: Record<string, unknown>[] = [];
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (method === "GET") {
      if (name === "user_roles") {
        await json(route, [{ role_code: "platform_admin", user_id: userId }]);
        return true;
      }
      if (name === "organization_memberships") {
        await json(route, [
          {
            organization_id: shelterId,
            organizations: {
              public_name: "Synthetic Royal Oak Shelter",
              organization_type_code: "shelter",
              status: "active",
            },
          },
        ]);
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
      case "company_fee_report":
        await json(route, [
          {
            organization_id: shelterId,
            business_name: "Synthetic Diner",
            charge_count: 40,
            charged_minor: 4000,
            credit_count: 2,
            credited_minor: 200,
            net_minor: 3800,
          },
        ]);
        return true;
      case "adoption_paperwork":
        await json(route, [
          {
            paperwork_path: `shelter/${shelterId}/fixture/contract.pdf`,
            uploaded_at: "2026-12-15T12:00:00Z",
            can_change: true,
          },
        ]);
        return true;
      case "platform_organizations":
        await json(route, [shop, partner(shelterId, { status: rescueStatus })]);
        return true;
      case "platform_set_organization_status":
        rescueStatus = "active";
        await json(route, [{ organization_id: shelterId, status: "active" }]);
        return true;
      case "platform_offers":
        await json(route, [offer(held)]);
        return true;
      case "platform_hold_offer":
      case "platform_release_offer_hold":
        held = name === "platform_hold_offer";
        await json(route, []);
        return true;
      case "platform_transactions": {
        const shelterClaim = {
          ...transaction(false),
          claim_id: "16000000-0000-4000-8000-000000000612",
          redemption_id: null,
          offer_title: "Free nail trim",
          member_id: null,
          member_name: null,
          shelter_name: "Synthetic Royal Oak Shelter",
          state: "claimed",
          redeemed_at: null,
          can_reverse: false,
          total_count: 2,
        };
        await json(route, [
          { ...transaction(reversed), total_count: 2 },
          shelterClaim,
        ]);
        return true;
      }
      case "reverse_redemption":
        reversed = true;
        await json(route, []);
        return true;
      case "platform_partner_tracking":
        await json(route, [
          {
            organization_id: shelterId,
            stage,
            next_follow_up_on: followUp,
            last_contact_on: null,
            last_contact_kind: null,
            total_count: 1,
          },
        ]);
        return true;
      case "platform_set_partner_tracking":
        stage = args.p_stage;
        followUp = args.p_next_follow_up_on;
        await json(route, []);
        return true;
      case "platform_partner_notes":
        await json(route, notes);
        return true;
      case "platform_add_partner_note":
        notes.unshift({
          note_id: "note-1",
          kind: args.p_kind,
          body: args.p_body,
          occurred_on: args.p_occurred_on,
          author_name: "Synthetic Founder",
          total_count: 1,
        });
        await json(route, "note-1");
        return true;
      case "platform_partner_history":
        await json(route, [
          {
            event_id: 1,
            action: "partner_tracking.update",
            actor_name: "Synthetic Founder",
            details: { from: "new", to: "at_risk" },
            created_at: "2026-12-29T12:00:00Z",
            total_count: 1,
          },
        ]);
        return true;
      case "platform_support_cases":
      case "platform_organization_members":
        await json(route, []);
        return true;
      case "shelter_pet_fosters":
        await json(route, []);
        return true;
      case "list_shelter_pets":
        await json(route, [
          pet("50000000-0000-4000-8000-000000000001", "Pepper"),
          pet("50000000-0000-4000-8000-000000000002", "Biscuit", {
            pet_status: "adopted",
            invite_status: "accepted",
            signup_code: null,
            can_issue_code: false,
            can_edit: false,
            can_withdraw_invite: false,
            can_withdraw_pet: false,
            created_at: "2026-12-20T12:00:00Z",
          }),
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
  test(`partners list, panel and record at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page);
    await page.goto("/administration");
    // The queues are still the arrival view.
    await expect(
      page.getByRole("heading", { name: "Organizations and offers" }),
    ).toBeVisible();
    const menu = page.getByRole("navigation", { name: "Administration pages" });
    await openFold(page, "menu");
    await menu.getByRole("button", { name: "Partners" }).click();

    const table = page.getByRole("table", { name: "Partners" });
    await expect(table.getByRole("row")).toHaveCount(3);
    await expect(
      page.getByRole("button", { name: "Waiting for approval 1" }),
    ).toBeVisible();
    await sound(page);
    await touchable(page);
    await shot(page, `partners-${width}`);

    // Sorting: the heading on wide screens, a select on phones.
    if (width < 768) {
      await openFold(page, "filters");
      await page.getByLabel("Sort by").selectOption("name:ascending");
    } else {
      const header = page.getByRole("columnheader", { name: "Name" });
      await header.getByRole("button").press("Enter");
      await expect(header).toHaveAttribute("aria-sort", "ascending");
    }
    await expect(table.getByRole("row").nth(1)).toContainText(
      "Main Street Pet Supply",
    );

    const search = page.getByLabel("Search", { exact: true });
    await search.fill("rescue");
    await expect(table.getByRole("row")).toHaveCount(2);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    const csv = readFileSync(await (await download).path(), "utf8");
    expect(csv).toContain(
      '"Name","Type","Status","Stage","Follow-up","Live offers","Added"',
    );
    expect(csv).toContain('"Synthetic Royal Oak Rescue","Rescue"');
    expect(csv).not.toContain("Main Street");
    await search.fill("");

    await page.getByText("Columns", { exact: true }).click();
    await page.getByRole("checkbox", { name: "Owner email" }).check();
    await expect(table).toContainText("owner@example.invalid");
    await page.getByText("Columns", { exact: true }).click();

    // Keyboard: preview opens the panel, Escape returns to the row.
    const preview = page.getByRole("button", {
      name: "Preview Synthetic Royal Oak Rescue",
    });
    await preview.press("Enter");
    const panel = page.getByRole("region", {
      name: "Synthetic Royal Oak Rescue",
    });
    await expect(panel.getByRole("heading")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(preview).toBeFocused();

    // Changing the saved view clears the panel.
    await preview.click();
    await panel.getByRole("button", { name: "Close panel" }).click();
    if (width >= 1200) {
      await preview.click();
      await page.getByRole("button", { name: "All 2" }).click();
      await expect(panel).toHaveCount(0);
    }

    // A row click opens the panel; the confirmation stays visible in it.
    await table
      .locator(`td[data-label="Type"]`, { hasText: /^Rescue$/ })
      .click();
    await panel.getByRole("button", { name: /^Approve/ }).click();
    await panel.getByLabel("Reason").fill("Checked by phone");
    await sound(page);
    await shot(page, `partners-panel-${width}`);
    await panel.getByRole("button", { name: "Approve" }).click();
    await expect(panel.getByRole("status")).toHaveText(
      "Synthetic Royal Oak Rescue is live.",
    );
    expect(
      calls.find((c) => c.name === "platform_set_organization_status")?.args,
    ).toEqual({
      p_organization_id: shelterId,
      p_action: "approve",
      p_reason: "Checked by phone",
    });
    await panel.getByRole("button", { name: "Close panel" }).click();

    // The name opens the record; focus moves to it and back to the row.
    const name = table.getByRole("button", {
      name: "Synthetic Royal Oak Rescue",
      exact: true,
    });
    await name.press("Enter");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Synthetic Royal Oak Rescue",
      }),
    ).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`record=${shelterId}`));
    await expect(page.getByRole("tab", { name: "Activity" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Log a contact, then set the stage and follow-up.
    await page.getByLabel("What happened").fill("Spoke with the manager");
    await page.getByRole("button", { name: "Log it" }).click();
    await expect(
      page.getByRole("list", { name: "Contacts and notes" }),
    ).toContainText("Spoke with the manager");
    expect(
      calls.find((c) => c.name === "platform_add_partner_note")?.args,
    ).toMatchObject({
      p_organization_id: shelterId,
      p_kind: "call",
      p_body: "Spoke with the manager",
    });
    await page.getByRole("button", { name: "Edit" }).click();
    await page
      .getByRole("form", { name: "Stage and follow-up" })
      .getByRole("combobox", { name: "Stage" })
      .selectOption("onboarding");
    await page.getByLabel("Next follow-up").fill("2099-01-05");
    await sound(page);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("region", { name: "Details" })).toContainText(
      "Onboarding",
    );
    expect(
      calls.find((c) => c.name === "platform_set_partner_tracking")?.args,
    ).toEqual({
      p_organization_id: shelterId,
      p_stage: "onboarding",
      p_next_follow_up_on: "2099-01-05",
    });
    await page.getByRole("tab", { name: "History" }).click();
    await expect(page.getByRole("list", { name: "History" })).toContainText(
      "New to At risk",
    );
    await page.getByRole("tab", { name: "People" }).click();
    const tabs = (await page.getByRole("tablist").boundingBox())!;
    const details = (await page
      .getByRole("region", { name: "Details" })
      .boundingBox())!;
    if (width < 768) expect(tabs.y).toBeLessThan(details.y);
    await sound(page);
    await touchable(page);
    await shot(page, `partners-record-${width}`);
    await page.getByRole("button", { name: "Back to partners" }).click();
    await expect(name).toBeFocused();

    // Search does not carry to another page.
    await search.fill("rescue");
    await openFold(page, "menu");
    await menu.getByRole("button", { name: "Work queues" }).click();
    await openFold(page, "menu");
    await menu.getByRole("button", { name: "Partners" }).click();
    await expect(search).toHaveValue("");
  });

  test(`offers and transactions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page);
    await page.goto("/administration?page=offers");
    await page
      .getByRole("button", { name: "Preview Ten dollars off food" })
      .click();
    const panel = page.getByRole("region", { name: "Ten dollars off food" });
    await expect(panel).toContainText("One per visit.");
    await panel.getByRole("button", { name: /^Put on hold/ }).click();
    await panel.getByLabel("Reason").fill("Check the price");
    await sound(page);
    await panel.getByRole("button", { name: "Put on hold" }).click();
    await expect(panel.getByRole("status")).toHaveText(
      "“Ten dollars off food” is on hold.",
    );
    await expect(panel).toContainText("Check the price");
    await expect(
      panel.getByRole("button", { name: /^Release hold/ }),
    ).toBeVisible();
    expect(calls.find((c) => c.name === "platform_hold_offer")?.args).toEqual({
      p_offer_id: offerId,
      p_reason: "Check the price",
    });
    await shot(page, `offers-panel-${width}`);
    await panel.getByRole("button", { name: "View record" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Ten dollars off food" }),
    ).toBeFocused();
    await sound(page);
    await touchable(page);
    await shot(page, `offers-record-${width}`);

    await page.getByRole("tab", { name: "Transactions" }).click();
    const list = page.getByRole("list", { name: "Transactions" });
    await expect(list).toContainText("Pat Guardian");
    await list.getByRole("button", { name: /^Reverse redemption/ }).click();
    await list.getByLabel("Reason").fill("Wrong customer");
    await list.getByRole("button", { name: "Reverse redemption" }).click();
    await expect(list).toContainText("Reversed: Wrong customer");

    await openFold(page, "menu");
    await page
      .getByRole("navigation", { name: "Administration pages" })
      .getByRole("button", { name: "Transactions" })
      .click();
    const table = page.getByRole("table", { name: "Transactions" });
    await expect(table).toContainText("Reversed");
    await expect(table).toContainText("Synthetic Royal Oak Shelter");
    await sound(page);
    await touchable(page);
    await shot(page, `transactions-${width}`);
    await table
      .getByRole("button", { name: "Ten dollars off food", exact: true })
      .click();
    await expect(page.getByRole("tabpanel")).toContainText("$30.00");
    await sound(page);
    await shot(page, `transactions-record-${width}`);
  });

  test(`shelter pet grid and record at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await install(page);
    await page.goto("/shelter/adoptions");
    const table = page.getByRole("table", { name: "Pets" });
    await expect(table.getByRole("row")).toHaveCount(3);
    await sound(page);
    await touchable(page);
    await shot(page, `pets-${width}`);

    await page.getByRole("button", { name: "Preview Pepper" }).click();
    const panel = page.getByRole("region", { name: "Pepper" });
    await expect(panel).toContainText("ABCDE-23456");
    await sound(page);
    await shot(page, `pets-panel-${width}`);
    await panel.getByRole("button", { name: "View record" }).click();

    const heading = page.getByRole("heading", { level: 1, name: "Pepper" });
    await expect(heading).toBeFocused();
    for (const action of ["Show QR code", "Replace code", /^Withdraw pet/])
      await expect(page.getByRole("button", { name: action })).toBeVisible();
    await page.getByRole("button", { name: "Show QR code" }).click();
    await expect(page.getByTestId("signup-code")).toBeVisible();
    await sound(page);
    await shot(page, `pets-record-${width}`);
    await page.getByRole("tab", { name: "Report card" }).click();
    await expect(page.getByRole("tabpanel")).toContainText("Loves fetch");

    // Browser Back closes the record and returns to the row.
    await page.goBack();
    await expect(
      table.getByRole("button", { name: "Pepper", exact: true }),
    ).toBeFocused();
  });
}

for (const width of [390, 768, 1280]) {
  test(`the other admin tools are menu pages at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await install(page);
    await page.goto("/administration");
    const menu = page.getByRole("navigation", { name: "Administration pages" });
    for (const [item, heading] of [
      ["Claims", "Listing claims"],
      ["Access", "Access requests"],
      ["Store", "Store requests"],
      ["Reports", "Monthly redemptions"],
    ]) {
      await openFold(page, "menu");
      await menu.getByRole("button", { name: item, exact: true }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: item }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { level: 2, name: heading }),
      ).toBeVisible();
      if (item === "Reports")
        await expect(
          page.getByRole("region", { name: "Platform fees table" }),
        ).toContainText("$38");
      await sound(page);
      await shot(page, `${item.toLowerCase()}-${width}`);
    }
    // Links saved while these were sections of the queues page.
    for (const [anchor, item] of [
      ["claim-review", "Claims"],
      ["store-requests", "Store"],
      ["admin-support", "Support"],
    ]) {
      await page.goto(`/administration#${anchor}`);
      await expect(
        page.getByRole("heading", { level: 1, name: item }),
      ).toBeVisible();
    }
    // The waiting counts open the page the work is on.
    await openFold(page, "menu");
    await menu.getByRole("button", { name: "Work queues" }).click();
    await page
      .getByRole("navigation", { name: "Waiting on you" })
      .getByRole("link", { name: /support request/ })
      .click();
    await expect(page).toHaveURL(/page=support/);
  });
}
