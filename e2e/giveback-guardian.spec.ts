// GB-3 (#581): the Guardian "Gives back" block on an offer and the admin
// settlement report, against an intercepted backend. The flag is on only
// through the dev-server browser switch; production builds ignore it.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  userId,
  resetBlocked,
} from "./helpers/intercepted-harness";

const offer = "10000000-0000-4000-8000-000000000581";
const benefit = { kind: "percent_off", percent_bps: 1000 };
const disclosureRow = {
  partner_name: "Main Street Pet Supply",
  amount_minor: 100,
  monthly_cap_minor: 10000,
  currency_code: "USD",
  starts_on: "2026-12-01",
  ends_on: "2026-12-31",
  recipient_name: "Royal Oak Civic Foundation",
  recipient_designation: "for the Royal Oak Animal Shelter",
  giving_partner_name: "Every.org",
};
const statement = [
  {
    partner_organization_id: "p1",
    partner_name: "Main Street Pet Supply",
    donation_recipient_id: "r1",
    recipient_name: "Royal Oak Civic Foundation",
    recipient_designation: "for the Royal Oak Animal Shelter",
    statement_month: "2026-11-01",
    accrued_minor: 10000,
    carried_in_minor: 0,
    statement_minor: 10000,
    settlement_status: "due",
    due_on: "2026-12-10",
    paid_minor: 0,
    outstanding_minor: 10000,
    currency_code: "USD",
  },
  {
    partner_organization_id: "p2",
    partner_name: "Washington Ave Cafe",
    donation_recipient_id: "r1",
    recipient_name: "Royal Oak Civic Foundation",
    recipient_designation: "for the Royal Oak Animal Shelter",
    statement_month: "2026-11-01",
    accrued_minor: 1200,
    carried_in_minor: 0,
    statement_minor: 1200,
    settlement_status: "due",
    due_on: "2026-12-10",
    paid_minor: 0,
    outstanding_minor: 1200,
    currency_code: "USD",
  },
];

async function install(page: Page, { flag = true, admin = false } = {}) {
  const calls: string[] = [];
  if (flag)
    await page.addInitScript(() => localStorage.setItem("sp-qa-giving", "on"));
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (path.startsWith("/rest/v1/rpc/")) calls.push(name);
    if (admin && name === "user_roles") {
      await json(route, [{ role_code: "platform_admin", user_id: userId }]);
    } else if (name === "public_structured_offers") {
      await json(route, [
        {
          offer_id: offer,
          offer_version_id: offer,
          market_side: "pets",
          business_name: "Main Street Pet Supply",
          title: "10% off grooming",
          terms: "Show the private code.",
          scope_kind: "all",
          applicability: ["all_organization_locations"],
          reward_form: "greater_value",
          standard_benefit: benefit,
          certified_benefit: benefit,
          open_ended: true,
        },
      ]);
    } else if (name === "public_offer_giveback") {
      expect(route.request().postDataJSON()).toEqual({ p_offer_id: offer });
      await json(route, [disclosureRow]);
    } else if (name === "giveback_settlement_report") {
      await json(route, statement);
    } else if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
    } else if (method === "POST" && path.startsWith("/rest/v1/rpc/")) {
      await json(route, []);
    } else return false;
    return true;
  });
  return { calls };
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`an offer shows the full give-back disclosure before claiming at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await install(page);
    await page.goto("/offers/structured/" + offer);
    const block = page.getByRole("region", { name: "Gives back" });
    await expect(block.locator("strong")).toHaveText(
      "Main Street Pet Supply gives $1 for each ShelterCARD reward used, up to $100 a month, from Dec 1 to Dec 31, 2026.",
    );
    await expect(block).toContainText(
      "Your purchase and your discount are not donations. ShelterPawtners does not handle or keep any of this money.",
    );
    await expect(block).not.toContainText(/100%|tax-deductible|goes to/i);
    const results = await new AxeBuilder({ page })
      .include("section.offerGiveBack")
      .analyze();
    expect(results.violations).toEqual([]);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: `test-results/giveback-offer-${width}.png`,
      fullPage: true,
    });
  });
}

for (const width of [390, 1280]) {
  test(`a Guardian picks the shelter once, then gets the code, at ${width}px`, async ({
    page,
  }) => {
    const pet = "20000000-0000-4000-8000-000000000581";
    let picked: unknown = null;
    let claims = 0;
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await install(page);
    await page.route("**/rest/v1/**", async (route) => {
      const name = new URL(route.request().url()).pathname.split("/").at(-1);
      if (route.request().method() === "OPTIONS") return route.fallback();
      if (name === "guardianships")
        return json(route, [
          { relationship: "primary", pets: { id: pet, name: "Juniper" } },
        ]);
      if (name === "preview_offer_claim")
        return json(route, [
          {
            pet_id: pet,
            offer_version_id: offer,
            tier: "standard",
            claimable: true,
            reason: "standard",
            benefit,
          },
        ]);
      if (name === "list_giveback_recipients")
        return json(route, [
          { id: "r1", public_name: "Royal Oak Rescue", designation: null },
        ]);
      if (name === "choose_pledge_shelter") {
        picked = route.request().postDataJSON();
        return json(route, null);
      }
      if (name === "claim_structured_offer") {
        claims += 1;
        return picked
          ? json(route, [
              {
                claim_id: "fixture",
                tier_applied: "standard",
                benefit,
                redeem_code: "K7QF-9M2X",
                pet_name: "Juniper",
                offer_open_ended: true,
              },
            ])
          : json(
              route,
              {
                code: "23514",
                hint: "shelter_choice",
                message: "Pick the shelter that receives this offer's pledge",
              },
              400,
            );
      }
      return route.fallback();
    });
    await page.goto("/offers/structured/" + offer);
    await page.getByRole("button", { name: "Get my code" }).click();
    const choice = page.getByRole("region", { name: "Pick a shelter" });
    const save = choice.getByRole("button", { name: "Save and get my code" });
    await expect(save).toBeDisabled();
    await choice.getByLabel("Shelter or rescue").selectOption("r1");
    const results = await new AxeBuilder({ page })
      .include(".pledgeShelterChoice")
      .analyze();
    expect(results.violations).toEqual([]);
    await choice.screenshot({
      path: `test-results/pledge-shelter-${width}.png`,
    });
    await save.click();
    await expect(page.getByText("K7QF-9M2X").first()).toBeVisible();
    expect(picked).toEqual({ p_recipient_id: "r1" });
    expect(claims).toBe(2);
  });
}

test("with the flag off, an offer asks for nothing and shows no give-back", async ({
  page,
}) => {
  const backend = await install(page, { flag: false });
  await page.goto("/offers/structured/" + offer);
  await expect(
    page.getByRole("heading", { name: "10% off grooming" }).first(),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Gives back" })).toHaveCount(0);
  expect(backend.calls).not.toContain("public_offer_giveback");
});

for (const width of [390, 1280]) {
  test(`admin settlement report lists who owes what and exports CSV at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await install(page, { admin: true });
    await page.goto("/administration?page=reports");
    const report = page.getByRole("region", { name: "Give-back settlement" });
    const table = report.getByRole("table", {
      name: "Monthly give-back statement",
    });
    await expect(
      table.getByRole("row", { name: /Main Street Pet Supply/ }),
    ).toContainText("Due");
    await expect(
      table.getByRole("row", { name: /Washington Ave Cafe/ }),
    ).toContainText("Due2026-12-10$12");
    await report.getByLabel("Statement month").focus();
    const download = page.waitForEvent("download");
    await report.getByRole("button", { name: "Download CSV" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(
      /^give-back-statement-\d{4}-\d{2}\.csv$/,
    );
    const results = await new AxeBuilder({ page })
      .include("section.giveBackReport")
      .analyze();
    expect(results.violations).toEqual([]);
    await page.screenshot({
      path: `test-results/giveback-report-${width}.png`,
      fullPage: true,
    });
  });
}
