// Issue 607, packet A3: the Adoptions and Shelter Savers screens on
// /administration. Intercepted backend, synthetic data only.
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

const shelterId = "16000000-0000-4000-8000-000000000608";
const shots = process.env.CRM_SHOTS;

const adoption = (id: string, extra: Record<string, unknown>) => ({
  activation_id: id,
  shelter_organization_id: shelterId,
  status: "accepted",
  conflict_reason: null,
  adopter_name: "Pat Adopter",
  adopter_email: "pat@example.invalid",
  pet_name: "Pepper",
  species: "Dog",
  breed: "Terrier mix",
  microchip_number: null,
  adoption_date: "2026-12-15",
  invitation_delivery: "sent",
  reminder_delivery: null,
  invited_at: "2026-12-16T12:00:00Z",
  expires_at: "2099-01-14T12:00:00Z",
  accepted_at: null,
  created_at: "2026-12-16T12:00:00Z",
  ...extra,
});
const saver = {
  member_id: userId,
  full_name: "Pat Guardian",
  email: "pat@example.invalid",
  email_confirmed: true,
  joined_at: "2026-12-20T12:00:00Z",
  last_sign_in_at: "2026-12-30T12:00:00Z",
  is_admin: false,
  organization_names: [],
  pet_count: 1,
  sheltercard_count: 1,
  claimed_count: 0,
  redeemed_count: 0,
  total_count: 1,
};

type Calls = { name: string; args: Record<string, unknown> }[];

async function install(page: Page): Promise<Calls> {
  const calls: Calls = [];
  let status = "conflict";
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (method === "GET") {
      if (path.includes("/storage/v1/object/adoption-evidence/")) {
        await route.fulfill({
          contentType: "application/pdf",
          headers: { "access-control-allow-origin": "*" },
          body: "%PDF-1.4 synthetic",
        });
        return true;
      }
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
    if (method !== "POST") return false;
    if (name === "recover") {
      calls.push({ name, args: route.request().postDataJSON() });
      await json(route, {});
      return true;
    }
    if (!path.includes("/rpc/")) return false;
    const args = route.request().postDataJSON() ?? {};
    calls.push({ name, args });
    switch (name) {
      case "list_adoption_activations":
        await json(route, [
          adoption("a1", {
            pet_name: "Biscuit",
            status,
            conflict_reason: status === "conflict" ? "email_mismatch" : null,
          }),
          adoption("a2", { accepted_at: "2026-12-18T12:00:00Z" }),
        ]);
        return true;
      case "adoption_paperwork": {
        // Biscuit's shelter has not uploaded anything; Pepper's has.
        const uploaded = args.p_activation_id === "a2";
        await json(route, [
          {
            activation_id: args.p_activation_id,
            paperwork_path: uploaded ? "shelter/s/a2/paper.pdf" : null,
            uploaded_at: uploaded ? "2026-12-16T12:00:00Z" : null,
            uploaded_by_name: uploaded ? "Sam Shelter" : null,
            can_change: false,
          },
        ]);
        return true;
      }
      case "platform_organizations":
        await json(route, [
          {
            organization_id: shelterId,
            public_name: "Synthetic Royal Oak Shelter",
            total_count: 1,
          },
        ]);
        return true;
      case "platform_review_adoption_activation":
        status = "invited";
        await json(route, [{ activation_id: "a1", status }]);
        return true;
      case "platform_members":
        await json(route, [saver]);
        return true;
      case "platform_member_pets":
        await json(route, [
          {
            pet_id: "p1",
            pet_name: "Pepper",
            species: "dog",
            breed: "Terrier mix",
            relationship: "primary",
            guardian_since: "2026-12-18T12:00:00Z",
            life_status: "living",
            certificate_code: "SP-SYNTHETIC",
            shelter_name: "Synthetic Royal Oak Shelter",
            card_issued_at: "2026-12-18T12:00:00Z",
          },
        ]);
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
  test(`adoptions review and record at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page);
    await page.goto("/administration?page=adoptions");
    const table = page.getByRole("table", { name: "Adoptions" });
    await expect(table.getByRole("row")).toHaveCount(3);
    await expect(table).toContainText("Synthetic Royal Oak Shelter");
    await sound(page);
    await touchable(page);
    await shot(page, `adoptions-${width}`);

    await page.getByRole("button", { name: "Needs review 1" }).click();
    await page.getByRole("button", { name: "Preview Biscuit" }).click();
    await expect(
      page.getByText("The shelter has not uploaded the adoption paperwork."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Download paperwork" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Approve: Biscuit" }).click();
    // A note is required.
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText("Add a short note.")).toBeVisible();
    await page.getByLabel("Note").fill("Shelter confirmed by phone");
    await sound(page);
    await shot(page, `adoption-review-${width}`);
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(
      page.getByText("Approved. The invitation is open again."),
    ).toBeVisible();
    expect(
      calls.find((c) => c.name === "platform_review_adoption_activation")?.args,
    ).toEqual({
      p_activation_id: "a1",
      p_decision: "approve",
      p_note: "Shelter confirmed by phone",
    });
  });

  test(`adoption paperwork at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await install(page);
    await page.goto("/administration?page=adoptions&record=a2");
    await expect(page.getByText("by Sam Shelter")).toBeVisible();
    await expect(
      page.getByText("Synthetic Royal Oak Shelter recorded this adoption"),
    ).toBeVisible();
    await sound(page);
    await touchable(page);
    await shot(page, `adoption-proof-${width}`);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download paperwork" }).click();
    expect((await download).suggestedFilename()).toBe("adoption-evidence.pdf");
  });

  test(`shelter savers record at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page);
    await page.goto("/administration?page=savers");
    const table = page.getByRole("table", { name: "Shelter Savers" });
    await expect(table.getByRole("row")).toHaveCount(2);
    await sound(page);
    await shot(page, `savers-${width}`);

    await table
      .getByRole("button", { name: "Pat Guardian", exact: true })
      .click();
    await expect(page.getByText("Card SP-SYNTHETIC")).toBeVisible();
    await sound(page);
    await touchable(page);
    await shot(page, `saver-record-${width}`);

    // Nothing is sent until the second press.
    await page
      .getByRole("button", { name: "Reset password: Pat Guardian" })
      .click();
    expect(calls.some((c) => c.name === "recover")).toBe(false);
    await page
      .getByRole("button", { name: "Send email: Pat Guardian" })
      .click();
    await expect(
      page.getByText("Password reset email requested."),
    ).toBeVisible();
    expect(calls.find((c) => c.name === "recover")?.args).toMatchObject({
      email: "pat@example.invalid",
    });

    await page.getByRole("tab", { name: "Claims" }).click();
    await expect(page.getByText("No claims yet.")).toBeVisible();
    expect(
      calls.find((c) => c.name === "platform_transactions")?.args,
    ).toMatchObject({ p_member_id: userId });
  });
}
