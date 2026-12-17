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

// #507 P5: shelters and rescues as one category with a type filter, and the
// "Listed from public sources" state with a Claim this page call to action.
const id = (n: number) => `20000000-0000-4000-8000-0000000001${n}0`;
const row = (n: number, name: string, extra: object = {}) => ({
  listing_id: id(n),
  display_name: name,
  category: "Animal welfare",
  city: "Royal Oak",
  state_province: "MI",
  postal_code: "48067",
  website_url: "https://example.invalid/" + n,
  listing_status: "unclaimed",
  is_participating: false,
  ...extra,
});
const rows = [
  row(1, "Fern Animal Shelter"),
  row(2, "Oak Street Rescue", { website_url: "" }),
  row(3, "Fern Pet Services"),
  row(4, "Maple County Shelter", { listing_status: "claim_pending" }),
];
const types: Record<string, string> = {
  [id(1)]: "shelter",
  [id(2)]: "rescue",
  [id(3)]: "pet_business",
  [id(4)]: "shelter",
};

async function install(page: Page, list = rows, kinds = types) {
  await mockBackend(page, async (route, routePath) => {
    if (routePath.endsWith("/public_directory_listings")) {
      // Mirror PD-4: type filter, per-type counts over the match, totals
      // after the filter, then offset and limit.
      const body = route.request().postDataJSON() ?? {};
      const wanted: string[] | null = body.p_organization_types ?? null;
      const typed = list.map((r) => ({
        ...r,
        organization_type_code: kinds[r.listing_id],
      }));
      const count = (code: string) =>
        typed.filter((r) => r.organization_type_code === code).length;
      const filtered = wanted
        ? typed.filter((r) => wanted.includes(r.organization_type_code))
        : typed;
      const offset = Math.max(0, body.p_offset ?? 0);
      const limit = Math.max(1, Math.min(body.p_limit ?? 50, 100));
      await json(
        route,
        filtered.slice(offset, offset + limit).map((r) => ({
          ...r,
          total_count: filtered.length,
          shelter_count: count("shelter"),
          rescue_count: count("rescue"),
        })),
      );
      return true;
    }
    if (routePath.endsWith("/public_directory_listing")) {
      const { p_listing_id } = route.request().postDataJSON();
      const found = rows.find((r) => r.listing_id === p_listing_id);
      await json(
        route,
        found
          ? [{ ...found, organization_type_code: types[p_listing_id] }]
          : [],
      );
      return true;
    }
    return false;
  });
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});

for (const width of [390, 768, 1280]) {
  for (const route of ["/shelters", "/directory?category=shelters-rescues"]) {
    test(`${route} separates shelters and rescues at ${width}px`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await install(page);
      await page.goto(route);

      const status = page.getByRole("status").first();
      await expect(status).toHaveText("3 shelters and rescues");
      const list = page.locator(".dirWelfareView");
      // Businesses are not shelters or rescues.
      await expect(list).not.toContainText("Fern Pet Services");

      const group = page.getByRole("group", { name: "Organization type" });
      const all = group.getByRole("button", { name: /^All/ });
      const shelters = group.getByRole("button", { name: /^Shelters/ });
      const rescues = group.getByRole("button", { name: /^Rescues/ });
      await expect(shelters).toHaveText("Shelters (2)");
      await expect(all).toHaveAttribute("aria-pressed", "true");

      await page.getByRole("searchbox", { name: "Search by name" }).focus();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("searchbox", { name: "City" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(all).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(shelters).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(rescues).toBeFocused();
      await page.keyboard.press("Space");
      await expect(status).toHaveText("1 rescue");
      await expect(rescues).toBeFocused();
      await expect(rescues).toHaveAttribute("aria-pressed", "true");
      await expect(list).toContainText("Oak Street Rescue");
      await expect(list).not.toContainText("Fern Animal Shelter");
      await expect(page).toHaveURL(/kind=rescue/);
      await page.keyboard.press("Shift+Tab");
      await expect(shelters).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(status).toHaveText("2 shelters");
      await expect(shelters).toHaveAttribute("aria-pressed", "true");
      await expect(rescues).toHaveAttribute("aria-pressed", "false");

      // Unclaimed: public-source state and a claim call to action.
      const card = list.locator("li", { hasText: "Fern Animal Shelter" });
      await expect(card).toContainText("Listed from public sources");
      await expect(card).toContainText("Shelter");
      const claim = card.getByRole("link", {
        name: "Claim this page for Fern Animal Shelter",
      });
      await expect(claim).toHaveAttribute(
        "href",
        `/directory?browse=listings&listing=${id(1)}&claim=${id(1)}`,
      );
      // Pending: no claim button, a review note instead.
      const pending = list.locator("li", { hasText: "Maple County Shelter" });
      await expect(pending).toContainText(
        "A claim on this page is being reviewed",
      );
      await expect(
        pending.getByRole("link", { name: /Claim this page/ }),
      ).toHaveCount(0);
      // Copy rule: never imply the organizations have joined.
      await expect(list).not.toContainText(
        /\b(partner|member|joined|participating|certified|verified|approved|endorsed)\b/i,
      );

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`shelters-${width}.png`),
        fullPage: true,
      });

      // Keyboard: the claim link is reachable and opens the claim flow.
      await claim.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`claim=${id(1)}`));
      expect(blocked).toEqual([]);
    });
  }
}

test("the directory category switch moves between businesses and shelters", async ({
  page,
}) => {
  await install(page);
  await page.route("**/rest/v1/rpc/public_partner_directory", (route) =>
    json(route, []),
  );
  await page.goto("/directory");
  const nav = page.getByRole("navigation", { name: "Directory category" });
  await expect(nav.getByRole("link", { name: "Businesses" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await nav.getByRole("link", { name: "Shelters and rescues" }).click();
  await expect(page).toHaveURL(/category=shelters-rescues/);
  await expect(page.getByRole("status").first()).toHaveText(
    "3 shelters and rescues",
  );
  await expect(
    nav.getByRole("link", { name: "Shelters and rescues" }),
  ).toHaveAttribute("aria-current", "page");
});

test("Show more pages through every listing and moves focus to the new ones", async ({
  page,
}) => {
  const many = Array.from({ length: 70 }, (_, i) =>
    row(i, `Shelter ${String(i).padStart(2, "0")}`, {
      listing_id: `20000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    }),
  );
  const kinds = Object.fromEntries(
    many.map((r, i) => [r.listing_id, i < 50 ? "shelter" : "rescue"]),
  );
  await install(page, many, kinds);
  await page.goto("/shelters");

  const status = page.getByRole("status").first();
  await expect(status).toHaveText("Showing 60 of 70 shelters and rescues");
  const group = page.getByRole("group", { name: "Organization type" });
  await expect(group.getByRole("button", { name: /^Shelters/ })).toHaveText(
    "Shelters (50)",
  );
  await expect(group.getByRole("button", { name: /^Rescues/ })).toHaveText(
    "Rescues (20)",
  );
  const cards = page.locator(".dirWelfareView [data-listing]");
  await expect(cards).toHaveCount(60);

  await page.getByRole("button", { name: "Show 10 more" }).click();
  await expect(status).toHaveText("70 shelters and rescues");
  await expect(cards).toHaveCount(70);
  await expect(
    page.getByRole("button", { name: /^Show \d+ more/ }),
  ).toHaveCount(0);
  await expect(cards.nth(60).locator(".dirStretch")).toBeFocused();
  expect(blocked).toEqual([]);
});

for (const width of [390, 768, 1280]) {
  test(`an empty shelter directory offers claim-first sign-up at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await install(page, []);
    await page.goto("/shelters");
    await expect(
      page.getByText("No shelters or rescues are listed yet."),
    ).toBeVisible();
    const tip = page.getByRole("link", { name: "Tell us" });
    await expect(tip).toHaveAttribute("href", "/support");
    const claim = page.getByRole("link", { name: "Claim this page" });
    await expect(claim).toHaveAttribute("href", "/register?type=shelter");
    await expect(page.locator("main .sp-btn--primary")).toHaveCount(1);
    await expect(claim).toHaveClass(/sp-btn--primary/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`shelters-empty-${width}.png`),
      fullPage: true,
    });

    await tip.focus();
    await page.keyboard.press("Tab");
    await expect(claim).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/register\?type=shelter$/);
    expect(blocked).toEqual([]);
  });
}
