// GB-2 (#581, #583): Reward builder step 5 "Shelter donation" with the give-back flag on
// (dev-only browser switch), against an intercepted backend. Flag off is
// covered by structured-offer.spec.ts ("Coming soon").
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { StructuredDraft } from "../src/lib/structured-offer";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

const org = {
  id: "16000000-0000-4000-8000-000000000581",
  public_name: "Main Street Pet Supply",
  organization_type: "pet_business",
  status: "active",
};
const offerId = "17000000-0000-4000-8000-000000000581";
const versionId = "18000000-0000-4000-8000-000000000581";
const commitmentId = "19000000-0000-4000-8000-000000000581";
const rocf = {
  id: "1a000000-0000-4000-8000-000000000581",
  public_name: "Royal Oak Civic Foundation",
  designation: "for the Royal Oak Animal Shelter",
};

async function install(
  page: Page,
  {
    recipients = [rocf],
    fallback = null as (typeof rocf & { listing_id: string | null }) | null,
    pledges = [] as Record<string, unknown>[],
    refusePledge = false,
  } = {},
) {
  let draft: StructuredDraft = {};
  let revision = 0;
  let acknowledged = false;
  const calls: { name: string; args: unknown }[] = [];
  await page.addInitScript(() => localStorage.setItem("sp-qa-giving", "on"));
  await mockBackend(page, async (route, url, method) => {
    const resource = url.split("/").at(-1);
    if (method === "GET") {
      switch (resource) {
        case "organization_memberships":
          await json(route, [{ role: "owner", organizations: org }]);
          return true;
        case "organization_market_sides":
          await json(route, [{ market_side: "pets", status: "active" }]);
          return true;
        case "catalog_item_groups":
        case "catalog_items":
        case "offers":
        case "events":
          await json(route, []);
          return true;
        default:
          return false;
      }
    }
    if (method !== "POST" || !url.startsWith("/rest/v1/rpc/")) return false;
    const args = route.request().postDataJSON();
    calls.push({ name: resource ?? "", args });
    switch (resource) {
      case "list_giveback_recipients":
        await json(route, recipients);
        return true;
      case "partner_default_recipient":
        await json(
          route,
          fallback ? [{ ...fallback, is_authorized: true }] : [],
        );
        return true;
      case "set_partner_default_recipient":
        await json(route, args.p_recipient_id);
        return true;
      case "partner_giveback_pledges":
        await json(route, pledges);
        return true;
      case "create_structured_offer":
        draft = args.p_draft;
        revision = 1;
        await json(route, [
          {
            offer_id: offerId,
            offer_version_id: versionId,
            version_number: 1,
            draft_revision: revision,
            changed: true,
          },
        ]);
        return true;
      case "save_structured_offer_draft":
        draft = args.p_draft;
        acknowledged = false;
        await json(route, [
          {
            draft_revision: ++revision,
            issues: ["merchant_terms_not_acknowledged"],
          },
        ]);
        return true;
      case "preview_structured_offer":
        await json(route, [
          {
            ready: acknowledged,
            issues: acknowledged ? [] : ["merchant_terms_not_acknowledged"],
            offer: {
              offer_id: offerId,
              offer_version_id: versionId,
              version_number: 1,
              organization_id: org.id,
              business_name: org.public_name,
              market_side: "pets",
              title: draft.title ?? "",
              summary: draft.summary ?? null,
              details: null,
              terms: draft.terms ?? null,
              per_guardian_limit: draft.per_guardian_limit ?? null,
              per_pet_limit: draft.per_pet_limit ?? null,
              availability_limit: draft.availability_limit ?? null,
              redemption_instructions: draft.redemption_instructions ?? null,
              disclosure: null,
              destination_url: null,
              image_path: null,
              applicability: [draft.applicability ?? "online"],
              starts_at: null,
              ends_at: null,
              published_at: null,
              scope_kind: "all",
              scope_group_name: null,
              scope_item_names: [],
              reward_form: draft.reward_form ?? null,
              standard_benefit: {
                kind: "percent_off",
                amount_minor: null,
                currency_code: null,
                percent_bps: 1000,
                buy_quantity: null,
              },
              certified_benefit: {
                kind: "percent_off",
                amount_minor: null,
                currency_code: null,
                percent_bps: 2000,
                buy_quantity: null,
              },
            },
          },
        ]);
        return true;
      case "acknowledge_structured_offer_terms":
        acknowledged = true;
        await json(route, [
          { draft_revision: revision, acknowledged_at: "2026-12-15T12:00:00Z" },
        ]);
        return true;
      case "publish_structured_offer":
        await json(route, [
          {
            offer_id: offerId,
            offer_version_id: versionId,
            version_number: 1,
            version_status: "published",
            published_at: "2026-12-15T12:00:00Z",
          },
        ]);
        return true;
      case "public_structured_offers":
        await json(route, [{ offer_id: offerId, offer_version_id: versionId }]);
        return true;
      case "set_offer_pledge":
        if (refusePledge)
          await json(
            route,
            {
              code: "23514",
              message: "Shelter pledges are not open yet",
              details: null,
              hint: null,
            },
            400,
          );
        else
          await json(route, [
            { commitment_id: commitmentId, pledge_status: "draft" },
          ]);
        return true;
      default:
        return false;
    }
  });
  return { calls };
}

const next = (page: Page) =>
  page.getByRole("button", { name: /^(Continue|Confirm and continue)$/ });

async function toGiveBackStep(page: Page) {
  await page.goto("/partner/offers");
  await page.getByRole("button", { name: "Create structured offer" }).click();
  await page.getByRole("radio", { name: "Pet care and products" }).check();
  await page
    .getByRole("group", { name: "What does it cover?" })
    .getByRole("radio", { name: "Everything I sell" })
    .check();
  await next(page).click();
  await page.getByRole("radio", { name: "% off" }).check();
  await page.getByLabel("Shelter pet Guardian discount (%)").fill("20");
  await page.getByLabel("Everyone else discount (%)").fill("10");
  await page.getByLabel("Offer title").fill("20% off grooming");
  await page.getByLabel("Summary", { exact: true }).fill("Save on grooming.");
  await page.locator('input[name="standardPrice"]').fill("45.00");
  await next(page).click();
  await page
    .getByRole("group", { name: "When does it end?" })
    .getByRole("radio", { name: "No expiration" })
    .check();
  await next(page).click();
  await page
    .getByRole("textbox", { name: "Merchant terms" })
    .fill("Once per visit.");
  await page
    .getByLabel("Redemption instructions", { exact: true })
    .fill("Show the code.");
  await next(page).click();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Shelter pledge",
      exact: true,
    }),
  ).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => {
  expect(blocked).toEqual([]);
});

for (const width of [390, 768, 1280]) {
  test(`step 5 tiles, impact line and disclosure are keyboard-usable and accessible at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await install(page);
    await toGiveBackStep(page);
    // Keyboard only from here.
    const typical = page.getByRole("textbox", { name: "Typical sale" });
    await expect(typical).toHaveValue("45.00");
    await typical.focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("60");
    const tiles = page.getByRole("group", {
      name: "Pledge for each reward used",
    });
    await expect(tiles.getByRole("radio", { name: /^5%/ })).toBeChecked();
    await expect(tiles).toContainText("2%$1.20 per reward");
    await expect(tiles).toContainText("5%$3.00 per rewardSuggested");
    await expect(tiles).toContainText(
      "Hero$5 or 5%, whichever is more: $5.00 per reward",
    );
    await expect(tiles).toContainText("10%$6.00 per reward");
    await page.keyboard.press("Tab");
    await expect(tiles.getByRole("radio", { name: /^5%/ })).toBeFocused();
    await page.getByLabel("Shelter or rescue").selectOption(rocf.id);
    await expect(page.getByLabel("Monthly cap")).toHaveValue("60");
    await expect(page.locator(".sdImpact")).toHaveText(
      "At 20 rewards a month, about $60 a month pledged. It goes to the shelter on each pet’s ShelterCARD, or to Royal Oak Civic Foundation when a card has none.",
    );
    await page.getByLabel("Starts").fill("2026-12-01");
    await page.getByLabel("Ends").fill("2027-05-31");
    const preview = page.getByRole("region", {
      name: "What Guardians will read",
    });
    await expect(preview.locator("strong")).toHaveText(
      "Main Street Pet Supply gives $3 for each ShelterCARD reward used, up to $60 a month, from Dec 1, 2026 to May 31, 2027.",
    );
    await expect(preview).toContainText(
      "Pledged. Collection starts when the rescue confirms.",
    );
    await expect(preview).not.toContainText(
      /100%|tax-deductible|goes to|donated/i,
    );
    const results = await new AxeBuilder({ page })
      .include("[data-form-step='give']")
      .analyze();
    expect(results.violations).toEqual([]);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page
      .locator("[data-form-step='give']")
      .screenshot({ path: `test-results/giveback-step5-${width}.png` });
  });
}

test("publishing saves 5% of a typical sale as whole cents per reward, with its basis", async ({
  page,
}) => {
  const backend = await install(page);
  await toGiveBackStep(page);
  await page.getByRole("textbox", { name: "Typical sale" }).fill("42.50");
  await page.getByLabel("Shelter or rescue").selectOption(rocf.id);
  await page.getByLabel("Monthly cap").fill("100");
  await page.getByLabel("Starts").fill("2026-12-01");
  await page.getByLabel("Ends").fill("2026-12-31");
  await next(page).click();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
  await expect(
    page.getByRole("heading", { name: "Offer published" }),
  ).toBeVisible();
  await expect(
    page.getByText("Pledged. Collection starts when the rescue confirms."),
  ).toBeVisible();
  const names = backend.calls.map(({ name }) => name);
  // The pledge is saved first: an offer can't go live without one.
  expect(names.indexOf("set_offer_pledge")).toBeGreaterThan(-1);
  expect(names.indexOf("set_offer_pledge")).toBeLessThan(
    names.indexOf("publish_structured_offer"),
  );
  expect(
    backend.calls.find(({ name }) => name === "set_offer_pledge")?.args,
  ).toEqual({
    p_offer_id: offerId,
    p_terms: {
      donation_recipient_id: rocf.id,
      // 5% of $42.50 = $2.125, rounded half up to the cent.
      amount_minor: 213,
      monthly_cap_minor: 10000,
      starts_on: "2026-12-01",
      ends_on: "2026-12-31",
      pledge_percent_bps: 500,
      typical_sale_minor: 4250,
      pledge_level: "standard",
    },
  });
});

test("the pledge can't be skipped, and the Guardian may pick the shelter", async ({
  page,
}) => {
  const backend = await install(page, { recipients: [] });
  await toGiveBackStep(page);
  const typical = page.getByRole("textbox", { name: "Typical sale" });
  await typical.fill("");
  await next(page).click();
  await expect(
    page.getByText("Enter a typical sale from $1 to $10,000.").first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Shelter pledge" }),
  ).toBeVisible();
  await typical.fill("60");
  await page.getByRole("radio", { name: /^Hero Pawtner/ }).check();
  await expect(page.getByLabel("Shelter or rescue")).toHaveValue("");
  await next(page).click();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
  await expect(
    page.getByRole("heading", { name: "Offer published" }),
  ).toBeVisible();
  expect(
    backend.calls.find(({ name }) => name === "set_offer_pledge")?.args,
  ).toMatchObject({
    p_terms: {
      recipient_by_guardian: true,
      amount_minor: 500,
      pledge_level: "hero",
    },
  });
});

test("a refused pledge stops publishing and says why", async ({ page }) => {
  const backend = await install(page, { refusePledge: true });
  await toGiveBackStep(page);
  await next(page).click();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
  await expect(
    page.getByText("Shelter pledges are not open yet.").first(),
  ).toBeVisible();
  expect(
    backend.calls.some(({ name }) => name === "publish_structured_offer"),
  ).toBe(false);
});

test("a pledge for all rewards covers a new offer", async ({ page }) => {
  const backend = await install(page, {
    pledges: [
      {
        commitment_id: commitmentId,
        offer_id: null,
        offer_title: null,
        amount_minor: 100,
        monthly_cap_minor: 5000,
        pledge_percent_bps: null,
        typical_sale_minor: null,
        starts_on: "2026-12-01",
        ends_on: "2027-11-30",
        days_left: 300,
        recipient_name: rocf.public_name,
        used_minor: 0,
        remaining_minor: 5000,
        budget_state: "open",
        pledge_level: "standard",
      },
    ],
  });
  await toGiveBackStep(page);
  await expect(
    page.getByText("Your pledge for all rewards covers this offer"),
  ).toBeVisible();
  await next(page).click();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
  await expect(
    page.getByRole("heading", { name: "Offer published" }),
  ).toBeVisible();
  expect(backend.calls.some(({ name }) => name === "set_offer_pledge")).toBe(
    false,
  );
});

test("the account default shelter is pre-selected and confirmed per reward; another can become the default (issue 695)", async ({
  page,
}) => {
  const other = {
    id: "aar",
    public_name: "Another Animal Rescue",
    designation: null,
  };
  const backend = await install(page, {
    recipients: [rocf, other],
    fallback: { ...rocf, listing_id: null },
  });
  await toGiveBackStep(page);
  const where = page.getByRole("group", {
    name: "Backup shelter for a pet whose card has none",
  });
  await expect(
    where.getByRole("radio", {
      name: /Your default: Royal Oak Civic Foundation/,
    }),
  ).toBeChecked();
  await where
    .getByRole("radio", { name: /A different shelter or rescue/ })
    .check();
  await page
    .getByLabel("Choose the backup shelter or rescue")
    .selectOption(other.id);
  await page
    .getByRole("checkbox", {
      name: "Make this my default shelter for future rewards",
    })
    .check();
  await page.getByRole("textbox", { name: "Typical sale" }).fill("40");
  await page.getByLabel("Monthly cap").fill("100");
  await page.getByLabel("Starts").fill("2026-12-01");
  await page.getByLabel("Ends").fill("2026-12-31");
  await next(page).click();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
  await expect(
    page.getByRole("heading", { name: "Offer published" }),
  ).toBeVisible();
  expect(
    backend.calls.find(({ name }) => name === "set_partner_default_recipient")
      ?.args,
  ).toEqual({ p_organization_id: org.id, p_recipient_id: other.id });
  expect(
    (
      backend.calls.find(({ name }) => name === "set_offer_pledge")?.args as {
        p_terms: { donation_recipient_id: string };
      }
    ).p_terms.donation_recipient_id,
  ).toBe(other.id);
});
