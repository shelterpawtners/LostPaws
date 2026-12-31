// GB-2 (issue 583): the "Gives back" badge and disclosed giving-first placement
// on /marketplace and the Royal Oak book, and a Pawtner's own pledges with the
// ending-soon notice in Manage offers. Intercepted backend, synthetic data;
// the flag is on only through the dev-server browser switch.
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

const programId = "20000000-0000-4000-8000-000000000583";
const org = {
  id: "16000000-0000-4000-8000-000000000583",
  public_name: "Main Street Pet Supply",
  organization_type: "pet_business",
  status: "active",
};
const pct = (bps: number) => ({ kind: "percent_off", percent_bps: bps });
function row(n: number, business: string, title: string, ends: string) {
  const id = `30000000-0000-4000-8000-00000000058${n}`;
  return {
    offer_id: id,
    offer_version_id: id,
    version_number: 1,
    organization_id: `40000000-0000-4000-8000-00000000058${n}`,
    business_name: business,
    business_logo_path: null,
    market_side: "pets",
    title,
    summary: null,
    details: null,
    terms: "Show your code before paying.",
    redemption_instructions: null,
    disclosure: null,
    destination_url: null,
    event_id: null,
    event_title: null,
    image_path: null,
    applicability: ["all_organization_locations"],
    starts_at: null,
    ends_at: ends,
    open_ended: false,
    published_at: "2026-12-01T12:00:00Z",
    scope_kind: "all",
    scope_group_name: null,
    scope_item_names: [],
    reward_form: "greater_value",
    standard_benefit: pct(1000),
    certified_benefit: pct(2000),
    per_guardian_limit: null,
    per_pet_limit: 1,
    availability_limit: null,
  };
}
// Sorted by "Ending soon", the cafe comes first; only the grooming shop gives back.
const cafe = row(1, "Synthetic Cafe", "Pup cup", "2097-01-31T12:00:00Z");
const groom = row(
  2,
  "Synthetic Grooming Co",
  "Full groom",
  "2098-06-30T12:00:00Z",
);
const offers = [cafe, groom];
const pledge = {
  commitment_id: "19000000-0000-4000-8000-000000000583",
  offer_id: "17000000-0000-4000-8000-000000000583",
  offer_title: "20% off grooming",
  amount_minor: 300,
  monthly_cap_minor: 6000,
  pledge_percent_bps: 500,
  typical_sale_minor: 6000,
  starts_on: "2026-12-01",
  ends_on: "2027-01-05",
  days_left: 12,
  recipient_name: "Royal Oak Civic Foundation",
  used_minor: 6000,
  remaining_minor: 0,
  budget_state: "paused",
};
const managedOffer = {
  id: pledge.offer_id,
  title: "20% off grooming",
  status: "active",
  image_path: null,
  current_version_id: "18000000-0000-4000-8000-000000000583",
  market_side: "pets",
  versions: [
    {
      id: "18000000-0000-4000-8000-000000000583",
      title: "20% off grooming",
      version_number: 1,
      status: "published",
      ends_at: null,
    },
  ],
  scopes: [{ scope_kind: "all" }],
};

async function install(page: Page, { flag = true, pledged = true } = {}) {
  const calls: { name: string; args: unknown }[] = [];
  if (flag)
    await page.addInitScript(() => localStorage.setItem("sp-qa-giving", "on"));
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (method === "POST" && path.startsWith("/rest/v1/rpc/"))
      calls.push({ name, args: route.request().postDataJSON() });
    if (name === "public_community_programs") {
      await json(route, [
        { program_id: programId, slug: "royal-oak", name: "Royal Oak" },
      ]);
    } else if (name === "public_structured_offers") {
      await json(route, offers);
    } else if (name === "public_giving_back_offer_ids") {
      await json(route, [{ offer_id: groom.offer_id }]);
    } else if (name === "partner_giveback_pledges") {
      await json(
        route,
        pledged || calls.some((call) => call.name === "set_offer_pledge")
          ? [pledge]
          : [],
      );
    } else if (name === "list_giveback_recipients") {
      await json(route, [
        {
          id: "r1",
          public_name: "Royal Oak Civic Foundation",
          designation: null,
        },
      ]);
    } else if (name === "set_offer_pledge") {
      await json(route, [{ commitment_id: "c1", pledge_status: "active" }]);
    } else if (method === "GET" && name === "organization_memberships") {
      await json(route, [{ role: "owner", organizations: org }]);
    } else if (method === "GET" && name === "organization_market_sides") {
      await json(route, [{ market_side: "pets", status: "active" }]);
    } else if (method === "GET" && name === "offers") {
      await json(route, [managedOffer]);
    } else if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(
        route,
        route.request().headers().accept?.includes("vnd.pgrst.object")
          ? null
          : [],
      );
    } else if (method === "POST" && path.startsWith("/rest/v1/rpc/")) {
      await json(route, []);
    } else return false;
    return true;
  });
  return { calls };
}

async function expectAccessible(page: Page, selector: string) {
  const results = await new AxeBuilder({ page }).include(selector).analyze();
  expect(results.violations).toEqual([]);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`marketplace shows giving offers first, disclosed, with a badge at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const backend = await install(page);
    await page.goto("/marketplace");
    const group = page.getByRole("region", { name: "Pawtner offers" });
    await expect(
      group.getByText(
        "Every offer carries a shelter pledge. Offers that give back to shelters are shown first.",
      ),
    ).toBeVisible();
    const cards = group.locator("article");
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText("Full groom");
    await expect(cards.nth(0)).toContainText("Gives back");
    await expect(cards.nth(1)).toContainText("Pup cup");
    await expect(cards.nth(1)).not.toContainText("Gives back");
    expect(
      backend.calls.find(({ name }) => name === "public_giving_back_offer_ids")
        ?.args,
    ).toEqual({ p_offer_ids: [cafe.offer_id, groom.offer_id].sort() });
    await expectAccessible(page, "#market-partner-offers + *");
    await group.screenshot({
      path: `test-results/giveback-marketplace-${width}.png`,
    });
  });

  test(`Royal Oak book shows giving offers first, disclosed, with a badge at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await install(page);
    await page.goto("/royal-oak/book#offers");
    const notice = page.getByText(
      "Offers that give back to shelters are shown first.",
    );
    await expect(notice).toBeVisible();
    const coupons = page.locator(".scbCoupons article");
    await expect(coupons.nth(0)).toContainText("Synthetic Grooming Co");
    await expect(coupons.nth(0)).toContainText("Gives back");
    await expect(coupons.nth(1)).not.toContainText("Gives back");
    await expectAccessible(page, ".scbOffers");
    await page
      .locator(".scbOffers")
      .screenshot({ path: `test-results/giveback-book-${width}.png` });
  });

  test(`Manage offers shows the pledge and the ending-soon notice at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const backend = await install(page);
    await page.goto("/partner/offers");
    const notice = page.getByRole("region", {
      name: "A shelter donation pledge ends soon",
    });
    await expect(notice).toContainText(
      "20% off grooming: your pledge with Royal Oak Civic Foundation as backup ends in 12 days (Jan 5, 2027).",
    );
    // The pause shows without opening the offer's details.
    await expect(
      page
        .getByRole("region", { name: "Pledge budgets" })
        .getByText("Offer paused: out of pledge budget."),
    ).toBeVisible();
    const card = page.locator(".managedOfferCard").first();
    await expect(card).toContainText("Gives back");
    await expect(card).toContainText(
      "Shelter donation, backup Royal Oak Civic Foundation: 5% of a $60 sale: $3.00 for each reward used, up to $60 a month, until Jan 5, 2027.",
    );
    await expect(card).toContainText(
      "Pledged. Collection starts when the rescue confirms.",
    );
    await expect(card).toContainText("This month: $60 used, $0 of $60 left.");
    await expect(card).toContainText("Offer paused: out of pledge budget.");
    await expect(page.locator("main")).not.toContainText(/donated|tax/i);
    expect(
      backend.calls.find(({ name }) => name === "partner_giveback_pledges")
        ?.args,
    ).toEqual({ p_organization_id: org.id });
    await expectAccessible(page, ".structuredOfferPanel");
    await page
      .locator(".structuredOfferPanel")
      .first()
      .screenshot({ path: `test-results/giveback-business-${width}.png` });
  });
}

for (const width of [390, 1280]) {
  test(`a live offer without a pledge says so and takes one at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const backend = await install(page, { pledged: false });
    await page.goto("/partner/offers");
    const card = page.locator(".managedOfferCard").first();
    await expect(card).toContainText(
      "Guardians can’t see the offer without one.",
    );
    await card.getByRole("button", { name: /^Add pledge for/ }).click();
    const dialog = page.getByRole("dialog", { name: /^Add pledge/ });
    await dialog.getByRole("textbox", { name: "Typical sale" }).fill("60");
    await expect(dialog.getByLabel("Monthly cap")).toHaveValue("60");
    await expectAccessible(page, ".pledgeDialog[open]");
    await page.screenshot({ path: `test-results/pledge-dialog-${width}.png` });
    await dialog.getByRole("button", { name: "Save pledge" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Shelter pledge saved.")).toBeVisible();
    expect(
      backend.calls.find(({ name }) => name === "set_offer_pledge")?.args,
    ).toMatchObject({
      p_offer_id: managedOffer.id,
      p_terms: { recipient_by_guardian: true, amount_minor: 300 },
    });
    await expect(card).not.toContainText("can’t see the offer without one");
  });
}

test("with the flag off, nothing is reordered, badged or read", async ({
  page,
}) => {
  const backend = await install(page, { flag: false });
  await page.goto("/marketplace");
  const cards = page
    .getByRole("region", { name: "Pawtner offers" })
    .locator("article");
  await expect(cards.nth(0)).toContainText("Pup cup");
  await expect(page.getByText("Gives back")).toHaveCount(0);
  await expect(
    page.getByText("Offers that give back to shelters are shown first."),
  ).toHaveCount(0);
  expect(backend.calls.map(({ name }) => name)).not.toContain(
    "public_giving_back_offer_ids",
  );
});
