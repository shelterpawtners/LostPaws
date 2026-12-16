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

// #607 boulder 3 (W-053, W-075): the shelter dashboard's Adopted out card
// counts unused sign-up codes, and the Pawtner home shows claims and uses per
// offer. Synthetic data only; every backend call is answered in the browser.
const shelterId = "40000000-0000-4000-8000-000000000053";
const businessId = "40000000-0000-4000-8000-000000000075";
const offerA = "70000000-0000-4000-8000-00000000075a";
const offerB = "70000000-0000-4000-8000-00000000075b";

const adoption = (status: string, signup_code: string | null) => ({
  activation_id: crypto.randomUUID(),
  status,
  signup_code,
  pet_name: "Synthetic pet",
});

type Calls = Record<string, unknown[]>;

async function install(
  page: Page,
  role: string,
  organization: { id: string; type: string; name: string },
  calls: Calls,
  { failList = false } = {},
) {
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    const url = new URL(route.request().url());
    (calls[name] ??= []).push(
      method === "POST" ? route.request().postDataJSON() : url.search,
    );
    if (name === "user_roles") {
      await json(route, [{ role_code: role }]);
      return true;
    }
    if (method === "GET" && name === "organization_memberships") {
      await json(route, [
        {
          organization_id: organization.id,
          role: "owner",
          organizations: {
            id: organization.id,
            public_name: organization.name,
            organization_type: organization.type,
            organization_type_code: organization.type,
            status: "active",
          },
        },
      ]);
      return true;
    }
    if (name === "list_adopted_out_pets") {
      if (failList) await json(route, { message: "unavailable" }, 500);
      else
        await json(route, [
          adoption("invited", "ABCDE23456"),
          adoption("invited", "FGHJK23456"),
          adoption("invited", null),
          adoption("accepted", null),
          adoption("expired", null),
        ]);
      return true;
    }
    if (name === "public_structured_offers") {
      await json(route, []);
      return true;
    }
    if (method === "GET" && name === "offers") {
      await json(route, [
        {
          id: offerA,
          title: "Spa bath for shelter pets",
          status: "published",
          image_path: null,
          current_version_id: offerA,
          market_side: "pets",
          versions: [],
          scopes: [{ scope_kind: "all" }],
        },
        {
          id: offerB,
          title: "Puppy class with a very long title that wraps on a phone",
          status: "paused",
          image_path: null,
          current_version_id: offerB,
          market_side: "pets",
          versions: [],
          scopes: [{ scope_kind: "all" }],
        },
        {
          id: "draft-offer",
          title: "Draft offer",
          status: "draft",
          image_path: null,
          current_version_id: null,
          market_side: "pets",
          versions: [],
          scopes: [{ scope_kind: "all" }],
        },
      ]);
      return true;
    }
    if (method === "GET" && name === "offer_claims") {
      await json(route, [
        { offer_id: offerA, status: "claimed", is_demo: false },
        { offer_id: offerA, status: "utilized", is_demo: false },
        { offer_id: offerA, status: "utilized", is_demo: false },
        { offer_id: offerA, status: "cancelled", is_demo: false },
      ]);
      return true;
    }
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
      return true;
    }
    return false;
  });
}

async function expectAccessible(page: Page, scope: string) {
  const axe = await new AxeBuilder({ page })
    .include(scope)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    axe.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
    ),
  ).toEqual([]);
}

async function expectNoOverflow(page: Page) {
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(scroll).toBeLessThanOrEqual(client);
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`shelter dashboard counts unused sign-up codes at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const calls: Calls = {};
    await install(
      page,
      "shelter_member",
      { id: shelterId, type: "shelter", name: "Synthetic Shelter" },
      calls,
    );
    await page.goto("/dashboard");
    const card = page.getByTestId("adopted-out-card");
    await expect(card).toHaveAttribute("href", "/shelter/adoptions");
    await expect(card).toContainText("Adopted out");
    await expect(card).toContainText("2 sign-up codes not used yet");
    expect(calls.list_adopted_out_pets?.[0]).toEqual({
      p_shelter_organization_id: shelterId,
    });

    // Keyboard: the card is reachable and opens the adopted-out list.
    for (let step = 0; step < 40; step++) {
      await page.keyboard.press("Tab");
      if (await card.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(card).toBeFocused();
    await expectNoOverflow(page);
    await expectAccessible(page, ".shelterDashboard");
    await page.screenshot({
      path: info.outputPath(`shelter-dashboard-${width}.png`),
    });
  });
}

test("the Adopted out card still links when the count cannot load", async ({
  page,
}) => {
  await install(
    page,
    "shelter_member",
    { id: shelterId, type: "shelter", name: "Synthetic Shelter" },
    {},
    { failList: true },
  );
  await page.goto("/dashboard");
  const card = page.getByTestId("adopted-out-card");
  await expect(card).toContainText("Open the list to see sign-up codes.");
  await expect(card).toHaveAttribute("href", "/shelter/adoptions");
});

for (const width of [390, 768, 1280]) {
  test(`Pawtner home shows claims and uses per offer at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const calls: Calls = {};
    await install(
      page,
      "partner_admin",
      { id: businessId, type: "pet_business", name: "Synthetic Grooming" },
      calls,
    );
    await page.goto("/dashboard");
    const activity = page.getByRole("region", { name: "Offer activity" });
    const spa = activity
      .getByRole("listitem")
      .filter({ hasText: "Spa bath for shelter pets" });
    await expect(spa).toContainText("Live");
    await expect(spa.getByRole("definition").first()).toHaveText("3");
    await expect(spa.getByRole("definition").last()).toHaveText("2");
    const puppy = activity
      .getByRole("listitem")
      .filter({ hasText: "Puppy class" });
    await expect(puppy).toContainText("Paused");
    await expect(puppy.getByRole("definition").first()).toHaveText("0");
    await expect(activity.getByText("Draft offer")).toHaveCount(0);

    // Only non-demo claims of the business's own non-draft offers are read.
    const query = String(calls.offer_claims?.[0]);
    expect(query).toContain("select=offer_id%2Cstatus%2Cis_demo");
    expect(query).toContain("is_demo=eq.false");
    expect(query).toContain(offerA);
    expect(query).not.toContain("draft-offer");

    await expectNoOverflow(page);
    await expectAccessible(page, ".pawtnerChecklist");
    await page.getByRole("region", { name: "Business setup" }).screenshot({
      path: info.outputPath(`pawtner-activity-${width}.png`),
    });
  });
}
