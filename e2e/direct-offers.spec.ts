// Issue 862: the direct offer screens, off and on. Intercepted backend,
// synthetic data only.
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

const shots = process.env.PET_DIRECTORY_SHOTS;
const petId = "16000000-0000-4000-8000-000000000862";
const orgId = "16000000-0000-4000-8000-000000000864";
const offerId = "16000000-0000-4000-8000-000000000865";

const offer = {
  delivery_id: "16000000-0000-4000-8000-000000000866",
  organization_id: orgId,
  business_name: "Main Street Bakery",
  offer_id: offerId,
  title: "A free dog treat",
  summary: "One house-made treat for your dog.",
  ends_at: "2027-03-01T17:00:00Z",
  benefit: { kind: "percent_off", percent_bps: 1500 },
  claimable: true,
  open_claim_id: null,
};

type Calls = { name: string; args: Record<string, unknown> }[];

async function backend(page: Page, open: boolean) {
  const calls: Calls = [];
  let noticed = false;
  let stopped = false;
  const sends: unknown[] = [];
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    if (path.startsWith("/rest/v1/rpc/")) {
      const name = path.slice("/rest/v1/rpc/".length);
      const args = route.request().postDataJSON() ?? {};
      const answers: Record<string, () => unknown> = {
        direct_offers_open: () => open,
        pet_directory_open: () => open,
        pet_directory_notice_due: () => false,
        my_direct_offer_notice: () =>
          noticed
            ? []
            : [
                {
                  pet_id: petId,
                  pet_name: "Biscuit",
                  offer_count: 1,
                  business_names: [offer.business_name],
                },
              ],
        mark_direct_offer_notice_seen: () => {
          noticed = true;
          return null;
        },
        my_direct_offers: () => (stopped ? [] : [offer]),
        my_stopped_direct_offer_businesses: () => (stopped ? [offer] : []),
        set_direct_offers_from: () => {
          stopped = !args.p_allowed;
          return args.p_allowed;
        },
        report_direct_offer: () => "SP-SYNTHETIC1",
        pawsport_view: () => ({
          pet_id: petId,
          edition: "standard",
          identity: { name: "Biscuit", species: "dog" },
          certification: null,
          offers: { summary: { open_claims: 0, redeemed: 0 }, claims: [] },
        }),
        business_direct_offers_status: () => [{ can_send: true, reason: null }],
        business_direct_offer_sends: () => sends,
        business_offer_counts: () => [],
        public_pet_directory_cities: () => [{ city: "Royal Oak" }],
        direct_offer_reach: () => [{ reached: 31, fewer_than_five: false }],
        send_direct_offer: () => {
          sends.push({
            send_id: "s1",
            offer_title: offer.title,
            target_name: null,
            one_pet: false,
            pet_type: "dog",
            city: "Royal Oak",
            sent_at: "2026-12-31T15:00:00Z",
            reached: 31,
            opened: null,
            claimed: 0,
            used: 0,
          });
          return [{ send_id: "s1", reached: 31, fewer_than_five: false }];
        },
      };
      if (!(name in answers)) return false;
      calls.push({ name, args });
      await json(route, answers[name]());
      return true;
    }
    if (method === "GET" && path === "/rest/v1/organization_memberships") {
      await json(route, [
        {
          role: "owner",
          organizations: {
            id: orgId,
            public_name: offer.business_name,
            organization_type: "pet_business",
            status: "active",
          },
        },
      ]);
      return true;
    }
    if (method === "GET" && path === "/rest/v1/offers") {
      await json(route, [
        {
          id: offerId,
          title: offer.title,
          status: "active",
          image_path: null,
          current_version_id: "v1",
          market_side: "pets",
          versions: [{ id: "v1", title: offer.title }],
          scopes: [{ scope_kind: "all" }],
        },
      ]);
      return true;
    }
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(
        route,
        route.request().headers().accept?.includes("vnd.pgrst.object")
          ? null
          : [],
      );
      return true;
    }
    return false;
  });
  return calls;
}

async function check(page: Page, name: string, include: string) {
  await expect(page.locator(include)).toBeVisible();
  const widths = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  const axe = await new AxeBuilder({ page }).include(include).analyze();
  expect(axe.violations).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
  if (shots)
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

test("closed: no send screen", async ({ page }) => {
  const calls = await backend(page, false);
  await page.goto("/business/direct-offers");
  await expect(
    page.getByRole("heading", { level: 1, name: /That trail does not lead/ }),
  ).toBeVisible();
  expect(calls.map((call) => call.name)).not.toContain("my_direct_offers");
});

for (const width of [390, 1280]) {
  test(`open at ${width}: a Guardian sees, stops and reports`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const calls = await backend(page, true);
    await page.goto(`/pets/${petId}/card`);
    await expect(page.getByText("New offer for Biscuit")).toBeVisible();
    await expect(page.getByText("A free dog treat")).toBeVisible();
    await check(page, `guardian-offers-${width}`, "#direct-offers");
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByText("New offer for Biscuit")).toHaveCount(0);
    await page.getByText("Report", { exact: true }).click();
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText("SP-SYNTHETIC1")).toBeVisible();
    await page
      .getByRole("button", { name: "Stop offers from this business" })
      .click();
    await expect(page.getByText("Businesses you stopped (1)")).toBeVisible();
    expect(
      calls.find((call) => call.name === "set_direct_offers_from")?.args,
    ).toEqual({ p_organization_id: orgId, p_allowed: false });
  });

  test(`open at ${width}: a business sends to a group`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const calls = await backend(page, true);
    await page.goto("/business/direct-offers");
    await page.getByLabel("Type of pet").selectOption("dog");
    await page.getByLabel("City").selectOption("Royal Oak");
    await expect(page.getByText("This would go to 31 pets.")).toBeVisible();
    await page.getByRole("button", { name: "Send offer" }).click();
    await expect(page.getByText("We passed this on.")).toBeVisible();
    await expect(page.getByText("To dogs in Royal Oak")).toBeVisible();
    await check(page, `business-send-${width}`, ".directOfferPage");
    expect(
      calls.find((call) => call.name === "send_direct_offer")?.args.p_target,
    ).toEqual({ pet_type: "dog", city: "Royal Oak" });
  });
}
