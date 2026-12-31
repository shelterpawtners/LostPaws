import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { APP_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// W-018: a signed-in Guardian whose adoption is not confirmed learns why
// Certified Shelter Pet rewards are locked and where to go next. Signed-out
// visitors and certified Guardians see no banner.

const petId = "f5fa0000-0000-4000-8000-0000000018a1";
const offer = {
  offer_id: "f5fa0000-0000-4000-8000-0000000018b1",
  offer_version_id: "f5fa0000-0000-4000-8000-0000000018b1",
  business_name: "Juniper Wash Co.",
  market_side: "pets",
  title: "Certified wash",
  summary: "A wash for certified shelter pets",
  terms: "One per pet.",
  redemption_instructions: "Show eligibility at the counter.",
  applicability: ["all_organization_locations"],
  starts_at: "2026-01-01T12:00:00Z",
  ends_at: "2098-12-01T12:00:00Z",
  published_at: "2026-01-01T12:00:00Z",
  scope_kind: "items",
  scope_group_name: null,
  scope_item_names: ["Wash"],
  reward_form: "certified_only",
  standard_benefit: null,
  certified_benefit: {
    kind: "free_item",
    reward_quantity: 1,
    free_item_label: "Wash",
  },
};

function pet(adoption: string[]) {
  return {
    pets: {
      id: petId,
      record_status: "active",
      pet_adoption_records: adoption.map((record_status) => ({
        record_status,
      })),
    },
  };
}

async function install(
  page: Page,
  signedIn: boolean,
  guardianships: unknown[],
  roleCodes: string[] = [],
) {
  const reads: string[] = [];
  await mockBackend(
    page,
    async (route, path, method) => {
      if (
        method === "POST" &&
        path === "/rest/v1/rpc/public_structured_offers"
      ) {
        await json(route, [offer]);
        return true;
      }
      if (
        method === "POST" &&
        path === "/rest/v1/rpc/public_giving_back_offer_ids"
      ) {
        await json(route, []);
        return true;
      }
      if (
        roleCodes.length &&
        method === "GET" &&
        path === "/rest/v1/user_roles"
      ) {
        await json(
          route,
          roleCodes.map((role_code) => ({ role_code })),
        );
        return true;
      }
      if (method === "GET" && path === "/rest/v1/guardianships") {
        reads.push(new URL(route.request().url()).search);
        await json(route, guardianships);
        return true;
      }
      return false;
    },
    { mockPasswordSignIn: !signedIn },
  );
  return reads;
}

const banner = (page: Page) => page.getByTestId("certified-locked-notice");

test.beforeEach(requireInterceptedConfig);
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe(APP_ORIGIN);
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => expect(blocked, "unexpected requests").toEqual([]));

test("signed-out visitors see no locked banner and no guardianship read", async ({
  page,
}) => {
  const reads = await install(page, false, []);
  await page.goto("/marketplace?audience=certified");
  await expect(
    page.getByRole("heading", { name: "Certified wash" }),
  ).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  expect(reads).toEqual([]);
});

for (const width of [390, 768, 1280]) {
  test(`an unconfirmed Guardian sees why and the next step at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const reads = await install(page, true, [pet(["pending"])]);
    await page.goto("/marketplace?audience=certified");
    await expect(
      banner(page).getByRole("heading", {
        name: "Certified Shelter Pet rewards are locked",
      }),
    ).toBeVisible();
    expect(reads[0]).toContain("pet_adoption_records");
    const evidence = banner(page).getByRole("link", {
      name: "Confirm the adoption on your pet record",
    });
    await expect(evidence).toHaveAttribute(
      "href",
      "/pets/" + petId + "#passport-evidence",
    );
    await expect(
      banner(page).getByRole("link", { name: "Enter your adoption code" }),
    ).toHaveAttribute("href", "/adopted");
    // Keyboard: the next step is reachable and shows focus.
    await evidence.focus();
    await expect(evidence).toBeFocused();
    const box = await evidence.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    const axe = await new AxeBuilder({ page })
      .include('[data-testid="certified-locked-notice"]')
      .analyze();
    expect(axe.violations).toEqual([]);
  });
}

test("on a phone the first offer leads and the notice follows it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, true, [pet(["pending"])]);
  await page.goto("/marketplace");
  const title = page.getByRole("heading", { name: "Certified wash" });
  await expect(title).toBeInViewport();
  await expect(banner(page)).toHaveCount(1);
  const offerBox = await title.boundingBox();
  const noticeBox = await banner(page).boundingBox();
  expect(noticeBox?.y ?? 0).toBeGreaterThan(offerBox?.y ?? Infinity);
  // Asking for Certified rewards brings the reason back above the offers.
  await page
    .getByRole("button", { name: "Certified Shelter Pet rewards" })
    .click();
  await expect
    .poll(async () => (await banner(page).boundingBox())?.y ?? Infinity)
    .toBeLessThan((await title.boundingBox())?.y ?? 0);
});

test("a Guardian with no pet yet is pointed to the adoption code", async ({
  page,
}) => {
  await install(page, true, []);
  await page.goto("/marketplace");
  await expect(
    banner(page).getByRole("link", { name: "Enter your adoption code" }),
  ).toBeVisible();
  await expect(banner(page).getByRole("link")).toHaveCount(1);
});

test("a certified Guardian sees no locked banner", async ({ page }) => {
  const reads = await install(page, true, [pet(["verified"])]);
  await page.goto("/marketplace?audience=certified");
  await expect(
    page.getByRole("heading", { name: "Certified wash" }),
  ).toBeVisible();
  await expect.poll(() => reads.length).toBeGreaterThan(0);
  await expect(banner(page)).toHaveCount(0);
});

test("a Pawtner account without pets sees no locked banner", async ({
  page,
}) => {
  const reads = await install(page, true, [], ["partner_member"]);
  await page.goto("/marketplace");
  await expect(
    page.getByRole("heading", { name: "Certified wash" }),
  ).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  expect(reads, "no guardianship read for a Pawtner").toEqual([]);
});
