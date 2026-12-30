import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  shopLocation,
} from "./helpers/intercepted-harness";

// Issue 607: a Guardian can always find the shop. The offer builder's address
// step is covered in structured-offer.spec.ts.
const orgId = "20000000-0000-4000-8000-000000000607";
const storeId = "30000000-0000-4000-8000-000000000607";
const onlineId = "30000000-0000-4000-8000-000000000608";
const petId = "10000000-0000-4000-8000-000000000607";
const claimId = "40000000-0000-4000-8000-000000000607";
const shopName = "Main Street Pet Supply";
const directions = `Get directions to ${shopName}, 215 S Main St`;
const benefit = { kind: "percent_off", percent_bps: 1000 };
/** Set SA1_SHOTS to a folder to keep the review screenshots. */
const shots = process.env.SA1_SHOTS;

test.beforeEach(requireInterceptedConfig);
test.beforeEach(async ({ page }) => {
  resetBlocked();
  await blockEverythingElse(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
});
test.afterEach(() => {
  expect(blocked, "unexpected requests were attempted").toEqual([]);
});

async function sound(page: Page, include: string, name: string) {
  const audit = await new AxeBuilder({ page })
    .include(include)
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  if (shots)
    await page.screenshot({ path: `${shots}/${name}-390.png`, fullPage: true });
}

const listed = (id: string, title: string, applicability: string) => ({
  offer_id: id,
  offer_version_id: id,
  organization_id: orgId,
  business_name: shopName,
  market_side: "pets",
  title,
  summary: "Save on your next visit.",
  terms: "One per visit.",
  applicability: [applicability],
  scope_kind: "all",
  scope_item_names: [],
  reward_form: "greater_value",
  open_ended: true,
  standard_benefit: benefit,
  certified_benefit: { kind: "percent_off", percent_bps: 2000 },
});

async function installGuardian(page: Page) {
  const asked: string[][] = [];
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1);
    if (name === "offer_shop_addresses") {
      const { p_offer_ids } = route.request().postDataJSON();
      asked.push(p_offer_ids);
      await json(
        route,
        p_offer_ids.includes(storeId)
          ? [
              {
                offer_id: storeId,
                location_id: shopLocation.id,
                street_address_1: shopLocation.street_address_1,
                street_address_2: null,
                city: shopLocation.city,
                state: shopLocation.state_province,
                postal_code: shopLocation.postal_code,
              },
            ]
          : [],
      );
    } else if (name === "public_structured_offers") {
      await json(route, [
        listed(storeId, "10% off your visit", "all_organization_locations"),
        listed(onlineId, "10% off online orders", "online"),
      ]);
    } else if (name === "preview_offer_claim") {
      await json(route, [
        {
          pet_id: petId,
          offer_version_id: storeId,
          tier: "standard",
          claimable: true,
          reason: "standard",
          benefit,
        },
      ]);
    } else if (name === "claim_structured_offer") {
      await json(route, [
        {
          claim_id: claimId,
          tier_applied: "standard",
          benefit,
          redeem_code: "K7QF-9M2X",
          pet_name: "Juniper",
          offer_open_ended: true,
        },
      ]);
    } else if (name === "pawsport_claim") {
      await json(route, [
        {
          claim_id: claimId,
          offer_id: storeId,
          claim_code: "SPX-607",
          display_state: "claimed",
          claimed_at: "2026-12-31T12:00:00Z",
          available_until: "2098-06-30T12:00:00Z",
          offer_title: "10% off your visit",
          business_name: shopName,
          offer_terms: "One per visit.",
          tier_applied: "standard",
          benefit,
        },
      ]);
    } else if (name === "public_partner_profile_details") {
      await json(route, {
        business_name: shopName,
        description: "Food, toys and grooming.",
        business_model: "physical",
        participation_state: "Registered",
        social_links: [],
        hours: [],
        locations: [
          {
            type: "physical",
            city: "Royal Oak",
            state: "MI",
            postal: "48067",
            street: "215 S Main St",
            street2: null,
          },
        ],
      });
    } else if (name === "public_partner_impact_summary") {
      await json(route, null);
    } else if (name === "guardianships") {
      await json(route, [
        { relationship: "primary", pets: { id: petId, name: "Juniper" } },
      ]);
    } else if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
    } else return false;
    return true;
  });
  return asked;
}

test("a Guardian finds the shop on the offer, the code and the claim", async ({
  page,
}) => {
  await installGuardian(page);
  await page.goto(`/offers/structured/${storeId}`);
  const place = page.getByRole("region", { name: "Where to use it" });
  await expect(place).toContainText("215 S Main St");
  await expect(place).toContainText("Royal Oak, MI 48067");
  await expect(place.getByRole("link", { name: directions })).toHaveAttribute(
    "href",
    /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=Main%20Street.*215%20S%20Main%20St/,
  );
  await sound(page, "main", "offer-page");

  await page.getByRole("button", { name: "Get my code" }).click();
  const code = page.getByRole("region", { name: "Your private code" });
  await expect(code.getByText("K7QF-9M2X")).toBeVisible();
  await expect(code.getByRole("link", { name: directions })).toBeVisible();
  await sound(page, "main", "claimed-code");

  await page.goto(`/pets/${petId}/offers/SPX-607`);
  await expect(page.locator(".ppClaim")).toContainText("Royal Oak, MI 48067");
  await expect(page.getByRole("link", { name: directions })).toBeVisible();
  await sound(page, ".ppClaim", "claim-page");
});

test("an online-only offer shows no address and asks for none", async ({
  page,
}) => {
  const asked = await installGuardian(page);
  await page.goto(`/offers/structured/${onlineId}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "10% off online orders" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Get directions/ })).toHaveCount(
    0,
  );
  expect(asked.flat()).not.toContain(onlineId);
});

test("the Marketplace card shows the city, the profile the address", async ({
  page,
}) => {
  await installGuardian(page);
  await page.goto("/marketplace");
  await expect(page.getByText("Royal Oak, MI", { exact: true })).toHaveCount(1);
  await sound(page, "main", "marketplace-card");

  await page.goto(`/partners/${orgId}`);
  await expect(page.getByRole("heading", { name: shopName })).toBeVisible();
  await expect(page.getByText("215 S Main St")).toBeVisible();
  await expect(page.getByRole("link", { name: directions })).toBeVisible();
  await sound(page, "main", "public-profile");
});

test("a business checks and shows its address in its profile", async ({
  page,
}) => {
  const saves: Record<string, unknown>[] = [];
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    const single = route
      .request()
      .headers()
      .accept?.includes("vnd.pgrst.object");
    const rows = (list: unknown[]) =>
      json(route, single ? (list[0] ?? null) : list);
    if (name === "save_business_address") {
      saves.push(route.request().postDataJSON());
      await json(route, [
        { location_id: shopLocation.id, confirmed_at: "2026-12-31T12:00:00Z" },
      ]);
    } else if (name === "public_partner_impact_summary") {
      await json(route, null);
    } else if (name === "organization_memberships") {
      await rows([
        {
          role: "owner",
          organizations: {
            id: orgId,
            public_name: shopName,
            organization_type: "pet_business",
            status: "active",
          },
        },
      ]);
    } else if (name === "organizations") {
      await rows([{ public_email: "contact@example.invalid" }]);
    } else if (name === "organization_locations") {
      // Typed at sign-up, never confirmed.
      await rows([
        {
          ...shopLocation,
          street_address_1: "9 Home Rd",
          address_confirmed_at: null,
        },
      ]);
    } else if (name === "organization_partner_profiles") {
      await rows([
        {
          public_description: "Food, toys and grooming.",
          publication_status: "draft",
          business_model: "physical",
          updated_at: "2026-12-30T12:00:00Z",
        },
      ]);
    } else if (method === "GET" && path.startsWith("/rest/v1/")) {
      await rows([]);
    } else return false;
    return true;
  });
  await page.goto(`/business?organization=${orgId}`);
  await expect(
    page.getByText("Guardians can’t see the street address yet."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Check and show address" }).click();
  const form = page.getByRole("group", { name: "Pawtner address" });
  await expect(form.getByLabel("Street address")).toHaveValue("9 Home Rd");
  await form.getByLabel("Street address").fill("215 S Main St");
  await form.getByLabel("ZIP code").fill("480");
  await form.getByRole("button", { name: "Save and show address" }).click();
  await expect(form.getByText("Enter a 5-digit ZIP code.")).toBeVisible();
  await expect(form.getByLabel("ZIP code")).toBeFocused();
  expect(saves).toEqual([]);
  await sound(page, ".shopAddressEditor", "profile-address-form");
  await form.getByLabel("ZIP code").fill("48067");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Address saved\./)).toBeVisible();
  await expect(page.getByText("215 S Main St")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Edit address" }),
  ).toBeVisible();
  expect(saves).toEqual([
    expect.objectContaining({
      p_organization_id: orgId,
      p_location_id: shopLocation.id,
      p_street_address_1: "215 S Main St",
      p_state: "MI",
      p_postal_code: "48067",
    }),
  ]);
  await sound(page, ".shopAddressEditor", "profile-address-saved");
});
