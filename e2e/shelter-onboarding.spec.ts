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

// Issue 596: shelter sign-up finds and claims a listed page first, and
// registers a new shelter or rescue only when it is not listed. Every
// backend call is answered here; runs only under e2e/intercepted.config.ts.

const id = (n: number) => `20000000-0000-4000-8000-0000000005${n}0`;
const newOrg = "30000000-0000-4000-8000-000000000596";
const row = (n: number, name: string, extra: object = {}) => ({
  listing_id: id(n),
  display_name: name,
  category: "Animal welfare",
  city: "Royal Oak",
  state_province: "MI",
  postal_code: "48067",
  public_phone: "",
  website_url: "",
  listing_status: "unclaimed",
  is_participating: false,
  organization_id: null,
  organization_type_code: "shelter",
  ...extra,
});
const listings = [
  row(1, "Fern Animal Shelter"),
  row(2, "Fern Street Rescue", {
    organization_type_code: "rescue",
    city: "Ferndale",
  }),
  row(3, "Maple County Shelter", { listing_status: "claim_pending" }),
  row(4, "Oak Valley Shelter", { listing_status: "claimed" }),
];

type Writes = { organizations: unknown[]; memberships: unknown[] };

async function install(
  page: Page,
  { memberships = [] as unknown[] } = {},
): Promise<Writes> {
  const writes: Writes = { organizations: [], memberships: [] };
  await mockBackend(page, async (route, path, method) => {
    if (path.endsWith("/rpc/public_directory_listings")) {
      const body = route.request().postDataJSON() ?? {};
      const q = String(body.p_query ?? "").toLowerCase();
      const wanted: string[] = body.p_organization_types ?? [];
      const found = listings.filter(
        (listing) =>
          listing.display_name.toLowerCase().includes(q) &&
          wanted.includes(listing.organization_type_code),
      );
      await json(
        route,
        found.map((listing) => ({
          ...listing,
          total_count: found.length,
          shelter_count: found.filter(
            (l) => l.organization_type_code === "shelter",
          ).length,
          rescue_count: found.filter(
            (l) => l.organization_type_code === "rescue",
          ).length,
        })),
      );
    } else if (path.endsWith("/organization_memberships")) {
      if (method === "GET") await json(route, memberships);
      else {
        writes.memberships.push(route.request().postDataJSON());
        await json(route, null, 201);
      }
    } else if (path.endsWith("/organizations") && method === "POST") {
      const body = route.request().postDataJSON();
      writes.organizations.push(body);
      await json(route, { id: newOrg, public_name: body.public_name }, 201);
    } else return false;
    return true;
  });
  return writes;
}

test.describe("Shelter sign-up (issue 596)", () => {
  test.beforeEach(requireInterceptedConfig);

  test.beforeEach(async ({ page, baseURL }) => {
    resetBlocked();
    expect(baseURL).toBeTruthy();
    await blockEverythingElse(page);
  });

  test.afterEach(() => {
    expect(blocked, "unexpected requests were attempted").toEqual([]);
  });

  for (const width of [390, 768, 1440]) {
    test(`finds listed pages and offers the right next step at ${width} px`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await install(page);
      await page.goto("/onboarding/shelter");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Find your shelter or rescue",
        }),
      ).toBeVisible();
      await page.getByLabel("Shelter or rescue name").fill("fern");
      const results = page.getByRole("list", {
        name: "Listed shelters and rescues",
      });
      await expect(results.getByRole("listitem")).toHaveCount(2);
      await expect(page.getByText("2 matches.")).toBeVisible();

      const fern = results.locator("li", { hasText: "Fern Animal Shelter" });
      await expect(fern).toContainText("Ready to claim");
      await expect(
        fern.getByRole("link", { name: "Claim Fern Animal Shelter" }),
      ).toHaveAttribute(
        "href",
        `/directory?browse=listings&listing=${id(1)}&claim=${id(1)}`,
      );
      await expect(
        results.locator("li", { hasText: "Fern Street Rescue" }),
      ).toContainText("Rescue · Ferndale, MI");

      // One violet action per view (DESIGN.md One Action Rule).
      await expect(page.locator("main .sp-btn--primary")).toHaveCount(1);
      // Copy rule: never imply a listed organization has joined.
      await expect(results).not.toContainText(
        /\b(partner|member|joined|participating|certified|verified|approved|endorsed)\b/i,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`shelter-find-${width}.png`),
        fullPage: true,
      });
    });
  }

  test("a page in review or already managed has no claim button", async ({
    page,
  }) => {
    await install(page);
    await page.goto("/onboarding/shelter");
    await page.getByLabel("Shelter or rescue name").fill("shelter");
    const results = page.getByRole("list", {
      name: "Listed shelters and rescues",
    });
    const pending = results.locator("li", { hasText: "Maple County Shelter" });
    await expect(pending).toContainText("Claim in review");
    await expect(pending.getByRole("link", { name: /^Claim/ })).toHaveCount(0);
    await expect(
      pending.getByRole("link", {
        name: "View the page for Maple County Shelter",
      }),
    ).toHaveAttribute("href", `/directory?browse=listings&listing=${id(3)}`);
    const managed = results.locator("li", { hasText: "Oak Valley Shelter" });
    await expect(managed).toContainText("Managed");
    await expect(managed).toContainText("Ask them to add you.");
  });

  for (const width of [390, 1440]) {
    test(`registers a shelter or rescue that is not listed at ${width} px`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      const writes = await install(page);
      await page.goto("/onboarding/shelter");
      await page
        .getByLabel("Shelter or rescue name")
        .fill("Birch Lane Cat Rescue");
      await expect(
        page.getByText("Nothing named “Birch Lane Cat Rescue” is listed yet."),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Register a new shelter or rescue" })
        .click();

      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Register your shelter or rescue",
        }),
      ).toBeFocused();
      await expect(page.getByLabel("Public name")).toHaveValue(
        "Birch Lane Cat Rescue",
      );
      await expect(page.getByLabel("Contact email")).toHaveValue(
        "issue-327@example.invalid",
      );
      await expect(page.getByLabel("Instagram profile")).toBeVisible();
      await page.getByRole("radio", { name: "Rescue" }).check();
      await page.getByLabel("Website (optional)").fill("birchlane.example");
      await expect(page.locator("main .sp-btn--primary")).toHaveCount(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`shelter-register-${width}.png`),
        fullPage: true,
      });

      await page.getByRole("button", { name: "Send registration" }).click();
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Your registration is in",
        }),
      ).toBeVisible();
      expect(writes.organizations).toEqual([
        {
          created_by: userId,
          organization_type: "rescue",
          organization_type_code: "rescue",
          public_name: "Birch Lane Cat Rescue",
          public_email: "issue-327@example.invalid",
          public_phone: null,
          website_url: "https://birchlane.example",
          instagram_handle: null,
          status: "submitted",
        },
      ]);
      expect(writes.memberships).toEqual([
        { organization_id: newOrg, user_id: userId, role: "owner" },
      ]);
      await expect(
        page.getByRole("link", { name: "Add details to the profile" }),
      ).toHaveAttribute("href", `/business?organization=${newOrg}`);
      await expect(
        page.getByText(
          "Birch Lane Cat Rescue stays private until our team checks it.",
          { exact: false },
        ),
      ).toBeVisible();
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`shelter-done-${width}.png`),
        fullPage: true,
      });
    });
  }

  test("a name already listed asks to claim before registering twice", async ({
    page,
  }) => {
    const writes = await install(page);
    await page.goto("/onboarding/shelter");
    await page
      .getByRole("button", { name: "Register a new shelter or rescue" })
      .click();
    await page.getByLabel("Public name").fill("Fern Animal Shelter.");
    await page.getByRole("button", { name: "Send registration" }).click();

    await expect(
      page.getByRole("heading", { name: "Is this your page?" }),
    ).toBeFocused();
    await expect(
      page.getByRole("link", { name: "Claim Fern Animal Shelter" }),
    ).toBeVisible();
    expect(writes.organizations).toEqual([]);

    await page
      .getByRole("button", { name: "Mine is a different organization" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Is this your page?" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Send registration" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Your registration is in" }),
    ).toBeVisible();
    expect(writes.organizations).toHaveLength(1);
  });

  test("an account that already runs a shelter is pointed to it", async ({
    page,
  }) => {
    await install(page, {
      memberships: [
        {
          organizations: {
            id: newOrg,
            public_name: "Birch Lane Cat Rescue",
            organization_type_code: "rescue",
          },
        },
        {
          organizations: {
            id: "40000000-0000-4000-8000-000000000596",
            public_name: "Fern Pet Supply",
            organization_type_code: "pet_business",
          },
        },
      ],
    });
    await page.goto("/onboarding/shelter");
    await expect(page.getByText("You already manage")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Birch Lane Cat Rescue" }),
    ).toHaveAttribute("href", `/business?organization=${newOrg}`);
    await expect(page.getByText("Fern Pet Supply")).toHaveCount(0);
  });
});
