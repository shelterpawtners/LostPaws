// Issue 607: who may receive shelter pledges, on /administration.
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
const waiting = "70000000-0000-4000-8000-000000000001";
const added = "70000000-0000-4000-8000-000000000002";
const shelter = "80000000-0000-4000-8000-000000000001";

type Calls = { name: string; args: Record<string, unknown> }[];

async function install(page: Page): Promise<Calls> {
  const calls: Calls = [];
  const records: Record<string, unknown>[] = [
    {
      id: waiting,
      organization_id: null,
      public_name: "Synthetic Rescue",
      designation: null,
      ein: null,
      provider_recipient_id: null,
      authorization_reference: null,
      authorized_at: null,
      ag_registration_checked_on: null,
      ag_registration_reference: null,
      eligibility_status: "pending",
    },
  ];
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (method === "GET") {
      if (name === "user_roles") {
        await json(route, [{ role_code: "platform_admin", user_id: userId }]);
        return true;
      }
      if (name === "donation_recipients") {
        await json(route, records);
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
      case "admin_giveback_recipients":
        await json(
          route,
          records.map((r) => ({
            recipient_id: r.id,
            can_receive: r.eligibility_status === "eligible",
            name_shared: false,
            pledged_minor: r.id === waiting ? 1250 : 0,
          })),
        );
        return true;
      case "platform_organizations":
        await json(route, [
          {
            organization_id: shelter,
            public_name: "Synthetic City Shelter",
            organization_kind: "shelter",
            total_count: 2,
          },
          {
            organization_id: "80000000-0000-4000-8000-000000000002",
            public_name: "Synthetic Cafe",
            organization_kind: "pet_business",
            total_count: 2,
          },
        ]);
        return true;
      case "record_giveback_recipient": {
        const id = (args.p_recipient_id as string | null) ?? added;
        const at = records.findIndex((r) => r.id === id);
        const next = { id, ...args.p_terms };
        if (at < 0) records.push(next);
        else records[at] = next;
        await json(route, id);
        return true;
      }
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
  test(`pledge recipients at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await install(page);
    await page.goto("/administration?page=recipients");
    const table = page.getByRole("table", { name: "Pledge recipients" });
    await expect(table).toContainText("Synthetic Rescue");
    await expect(table).toContainText("$12.50");
    await sound(page);
    await shot(page, `recipients-${width}`);

    await page.getByRole("button", { name: "Add a recipient" }).click();
    const form = page.getByRole("form", { name: "Add a pledge recipient" });
    await form.getByLabel("Public name").fill("Synthetic Civic Foundation");
    await form
      .getByLabel("What the gift is for")
      .fill("for the synthetic city shelter");
    // Businesses are not offered as the shelter.
    const select = form.getByLabel("Shelter it receives for");
    await expect(select.locator("option")).toHaveCount(2);
    await select.selectOption("Synthetic City Shelter");
    await form.getByLabel("Status").selectOption("Approved");
    await form.getByRole("button", { name: "Save recipient" }).click();
    await expect(
      form.getByText(/Still needed before you approve it: EIN/),
    ).toBeVisible();
    expect(calls.some((c) => c.name === "record_giveback_recipient")).toBe(
      false,
    );
    await sound(page);
    await shot(page, `recipients-add-${width}`);

    await form.getByLabel("EIN").fill("00-0000000");
    await form
      .getByLabel("Where the signed permission is kept")
      .fill("Synthetic letter");
    await form.getByLabel("Permission signed on").fill("2026-12-01");
    await form
      .getByLabel("Michigan charity registration checked on")
      .fill("2026-12-02");
    await form.getByRole("button", { name: "Save recipient" }).click();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Synthetic Civic Foundation",
      }),
    ).toBeVisible();
    await expect(page.getByText("The recipient is saved.")).toBeVisible();
    await expect(page.getByText("Can receive").first()).toBeVisible();
    expect(
      calls.find((c) => c.name === "record_giveback_recipient")?.args,
    ).toEqual({
      p_recipient_id: null,
      p_terms: {
        public_name: "Synthetic Civic Foundation",
        designation: "for the synthetic city shelter",
        organization_id: shelter,
        ein: "00-0000000",
        provider_recipient_id: "",
        authorization_reference: "Synthetic letter",
        authorized_at: "2026-12-01T12:00:00Z",
        ag_registration_checked_on: "2026-12-02",
        ag_registration_reference: "",
        eligibility_status: "eligible",
      },
    });
    await sound(page);
    await shot(page, `recipients-record-${width}`);

    // Pausing it keeps every other fact.
    await page.getByRole("tab", { name: "Edit" }).click();
    const edit = page.getByRole("form", {
      name: "Edit Synthetic Civic Foundation",
    });
    await edit.getByLabel("Status").selectOption("Paused");
    await edit.getByRole("button", { name: "Save recipient" }).click();
    await expect(page.getByText("Paused").first()).toBeVisible();
    expect(
      calls.filter((c) => c.name === "record_giveback_recipient")[1].args,
    ).toMatchObject({
      p_recipient_id: added,
      p_terms: {
        ein: "00-0000000",
        authorized_at: "2026-12-01T12:00:00Z",
        eligibility_status: "suspended",
      },
    });
  });
}
