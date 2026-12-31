import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { APP_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// Issue #507 keyboard-focus sweep of the signed-in Dashboard and the pet profile
// siblings outside GuardianPetPassport. Runs only under
// e2e/intercepted.config.ts: every backend call is answered in the browser.

const petId = "30000000-0000-4000-8000-000000000507";
const guardianship = {
  relationship: "primary",
  pets: {
    id: petId,
    name: "Focus Pet",
    species: "dog",
    breed: null,
    birth_date: null,
    altered_status: "unknown",
    adopted_self_reported: false,
    weight_minor: null,
    weight_unit: null,
  },
};
const widths = [390, 1280];
const businessMembership = {
  role: "administrator",
  organizations: {
    id: "20000000-0000-4000-8000-000000000507",
    public_name: "Fern Pet Care",
    organization_type: "pet_business",
    status: "active",
  },
};
const shelterMembership = {
  role: "owner",
  organizations: {
    id: "20000000-0000-4000-8000-000000000508",
    public_name: "Maple Street Animal Shelter",
    organization_type: "shelter",
    status: "active",
  },
};

type Rpc = (name: string) => unknown | undefined;

async function mockSignedIn(
  page: Page,
  roles: string[],
  tables: Record<string, unknown> = {},
  rpc: Rpc = () => undefined,
) {
  await mockBackend(page, async (route, path, method) => {
    if (path === "/rest/v1/user_roles") {
      await json(
        route,
        roles.map((role_code) => ({ role_code })),
      );
      return true;
    }
    if (path === "/rest/v1/rpc/guardian_activity_feed") {
      await json(route, []);
      return true;
    }
    if (path.startsWith("/rest/v1/rpc/")) {
      const answer = rpc(path.slice("/rest/v1/rpc/".length));
      if (answer === undefined) return false;
      if (answer instanceof Error) {
        await json(route, { message: answer.message }, 500);
      } else {
        await json(route, answer);
      }
      return true;
    }
    if (method !== "GET" || !path.startsWith("/rest/v1/")) return false;
    const body = tables[path.slice("/rest/v1/".length)] ?? [];
    const single = route
      .request()
      .headers()
      ["accept"]?.includes("vnd.pgrst.object");
    await json(route, single && Array.isArray(body) ? (body[0] ?? {}) : body);
    return true;
  });
}

/** True when the focused element shows an outline or a focus ring shadow. */
async function hasFocusIndicator(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return false;
    const style = getComputedStyle(element);
    const outline =
      style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    return outline || style.boxShadow !== "none";
  });
}

/** Tabs through the page until `stop` is reached, returning every stop. */
async function tabUntil(page: Page, stop: Locator, limit = 60) {
  const stops: { name: string; indicator: boolean }[] = [];
  for (let step = 0; step < limit; step++) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return "<body>";
      return (
        element.getAttribute("aria-label") ||
        element.textContent ||
        element.tagName
      )
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 40);
    });
    stops.push({ name, indicator: await hasFocusIndicator(page) });
    if (await stop.evaluate((el) => el === document.activeElement)) break;
  }
  return stops;
}

test.describe("Signed-in Dashboard and pet profile keyboard focus (#507)", () => {
  test.beforeEach(requireInterceptedConfig);
  test.beforeEach(async ({ page, baseURL }) => {
    expect(baseURL).toBe(APP_ORIGIN);
    resetBlocked();
    await blockEverythingElse(page);
  });
  test.afterEach(() => {
    expect(blocked, "unexpected requests were attempted").toEqual([]);
  });

  test("a user with no role gets role choices, not an empty menu (#598)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await mockSignedIn(page, []);
    await page.goto("/dashboard");
    const choice = page.getByRole("group", {
      name: "Choose a role to get started",
    });
    await expect(choice.getByRole("button")).toHaveCount(5);
    await expect(
      choice.getByRole("button", { name: /Pet Guardian/ }),
    ).toBeVisible();
    await expect(
      choice.getByRole("link", { name: "ways to participate" }),
    ).toHaveAttribute("href", "/participate");
    await expect(
      page.getByRole("navigation", { name: "Your roles" }),
    ).toHaveCount(0);
  });

  test("platform admins land on administration, not organization setup (#598)", async ({
    page,
  }) => {
    await mockSignedIn(page, ["platform_admin"]);
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: "Platform administration" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Administration/ }).last(),
    ).toHaveAttribute("href", "/administration");
    await expect(
      page.getByRole("link", { name: /Complete your organization/ }),
    ).toHaveCount(0);
  });

  test("a shelter membership does not complete Pawtner setup", async ({
    page,
  }) => {
    await mockSignedIn(page, ["partner_admin"], {
      organization_memberships: [shelterMembership],
    });
    await page.goto("/dashboard");
    const setup = page.getByRole("region", { name: "Business setup" });
    await expect(
      setup.getByRole("link", { name: "Complete your organization" }),
    ).toHaveAttribute("href", "/onboarding/petbiz");
    await expect(setup.getByText("Business added")).toHaveCount(0);
    await expect(
      setup.getByRole("link", { name: "Manage offers" }),
    ).toHaveCount(0);
  });

  for (const width of [390, 768, 1440]) {
    test(`Pawtner checklist uses business membership at ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await mockSignedIn(page, ["partner_admin"], {
        organization_memberships: [shelterMembership, businessMembership],
      });
      await page.goto("/dashboard");
      const setup = page.getByRole("region", { name: "Business setup" });
      await expect(setup.getByText("Business added")).toBeVisible();
      await expect(setup.getByText("Fern Pet Care")).toBeVisible();
      await expect(setup.getByText("Maple Street Animal Shelter")).toHaveCount(
        0,
      );
      await expect(
        setup.getByRole("link", { name: "Manage business profile" }),
      ).toHaveAttribute(
        "href",
        "/business?organization=" + businessMembership.organizations.id,
      );
      await expect(
        setup.getByRole("link", { name: "Business catalog" }),
      ).toHaveAttribute("href", "/business/catalog");
      const offers = setup.getByRole("link", { name: "Manage offers" });
      await expect(offers).toHaveAttribute("href", "/partner/offers");
      const stops = await tabUntil(page, offers);
      expect(stops.at(-1)?.name).toBe("Manage offers");
      expect(stops.every(({ indicator }) => indicator)).toBe(true);
      expect(
        await setup.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      const audit = await new AxeBuilder({ page })
        .include(".pawtnerChecklist")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
      await setup.screenshot({
        path: testInfo.outputPath(`pawtner-checklist-${width}.png`),
      });
    });
  }

  for (const width of [390, 768, 1280]) {
    test(`certified pets link to their Offer Rewards Book at ${width}px (#607)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      const otherId = "30000000-0000-4000-8000-000000000608";
      await mockSignedIn(
        page,
        ["guardian"],
        {
          guardianships: [
            {
              ...guardianship,
              pets: {
                ...guardianship.pets,
                pet_adoption_records: [{ record_status: "verified" }],
              },
            },
            {
              ...guardianship,
              pets: {
                ...guardianship.pets,
                id: otherId,
                name: "Plain Pet",
                pet_adoption_records: [{ record_status: "revoked" }],
              },
            },
          ],
        },
        // The book page only has to open here; sheltercard-book.spec covers it.
        (name) => (name === "pawsport_view" ? null : []),
      );
      await page.goto("/dashboard?tab=pets");
      const book = page.getByRole("link", {
        name: "Focus Pet’s Offer Rewards Book",
      });
      await expect(book).toHaveAttribute("href", `/pets/${petId}/book`);
      await expect(
        page.getByRole("link", { name: /Offer Rewards Book$/ }),
      ).toHaveCount(1);
      const stops = await tabUntil(page, book);
      await expect(book).toBeFocused();
      expect(stops.at(-1)?.indicator).toBe(true);
      expect(stops.at(-2)?.name).toBe("Open pet profile");
      const audit = await new AxeBuilder({ page })
        .include(".saverPanel")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.locator(".saverPanel").screenshot({
        path: testInfo.outputPath(`book-link-${width}.png`),
      });
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/pets/${petId}/book$`));
    });
  }

  for (const width of widths) {
    test(`Guardian dashboard tab order, focus rings and aria-current at ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await mockSignedIn(page, ["guardian", "partner_admin"], {
        guardianships: [guardianship],
      });
      await page.goto("/dashboard");
      const open = page.getByRole("link", {
        name: /^Focus Pet\b.*Open pet profile$/,
      });
      await expect(open).toBeVisible();

      const stops = await tabUntil(page, open);
      expect(stops.at(-1)?.name).toMatch(/^Focus Pet(?!’s Offer Rewards Book)/);
      for (const stop of stops)
        expect(stop.indicator, `${stop.name} shows no focus indicator`).toBe(
          true,
        );
      // Role switching comes before the page's content, and the skip link
      // before everything.
      const names = stops.map((stop) => stop.name);
      expect(names[0]).toBe("Skip to content");
      const roleStop = names.indexOf("Switch role");
      expect(roleStop).toBeGreaterThan(0);
      expect(roleStop).toBeLessThan(names.length - 1);

      if (width < 768) {
        await expect(
          page
            .getByRole("navigation", { name: "Guardian navigation" })
            .locator("[aria-current=page]"),
        ).toHaveText("Account");
      } else {
        await expect(
          page
            .getByRole("navigation", { name: "Primary navigation" })
            .locator("[aria-current=page]"),
        ).toHaveText("My dashboard");
      }

      // The chosen role is exposed to assistive tech where roles live.
      await page.getByRole("link", { name: "Switch role" }).press("Enter");
      const roles = page.getByRole("navigation", { name: "Your roles" });
      await expect(roles.locator("[aria-current]")).toHaveCount(1);
      await expect(
        page.getByRole("heading", { name: "Account Preferences" }),
      ).toBeFocused();
      await page.screenshot({
        path: testInfo.outputPath(`dashboard-focus-${width}.png`),
      });
    });

    test(`switching role keeps keyboard focus on the role control at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockSignedIn(page, ["guardian", "partner_admin"], {
        guardianships: [guardianship],
        organization_memberships: [businessMembership],
      });
      await page.goto("/dashboard?tab=account");
      const roles = page.getByRole("navigation", { name: "Your roles" });
      if (width < 768) {
        await roles.getByRole("button", { expanded: false }).first().click();
      }
      const other = roles.getByRole("button", {
        name: "Partner administrator",
      });
      await other.focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("link", { name: /Manage offers/ }),
      ).toBeVisible();
      const active = await page.evaluate(
        () => document.activeElement?.tagName.toLowerCase() ?? "body",
      );
      expect(active, "focus fell back to the page body").not.toBe("body");
    });

    test(`Pet profile offer retry keeps keyboard focus in its section at ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      let offline = true;
      await mockSignedIn(
        page,
        ["guardian"],
        { guardianships: [guardianship] },
        (name) => {
          if (name === "pawsport_offer_summary") {
            if (offline) return new Error("offline");
            return [
              {
                open_claims: 0,
                redeemed: 0,
                expired: 0,
                household_redeemed: 2,
                pet_redeemed: 1,
              },
            ];
          }
          return undefined;
        },
      );
      await page.goto(`/pets/${petId}`);
      const retry = page.getByRole("button", { name: "Retry offer counts" });
      await retry.focus();
      await expect(retry).toBeFocused();
      await expect(retry).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath(`pawsport-retry-${width}.png`),
      });
      offline = false;
      await page.keyboard.press("Enter");
      // While loading and after the counts return, focus stays in the
      // section and never falls to <body>.
      await expect(
        page.getByText(
          "1 redeemed for Focus Pet · 2 redeemed for your household",
        ),
      ).toBeVisible();
      const inside = await page.evaluate(() => {
        const element = document.activeElement;
        return Boolean(element?.closest(".pawsPortOfferCounts"));
      });
      expect(inside, "focus left the offer counts section").toBe(true);
    });
  }

  test("Pet profile offer history retry returns focus to its heading", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await mockSignedIn(
      page,
      ["guardian"],
      { guardianships: [guardianship] },
      (name) => {
        if (name === "pawsport_offer_history") return new Error("offline");
        return undefined;
      },
    );
    await page.goto(`/pets/${petId}`);
    const retry = page.getByRole("button", { name: "Retry pet offers" });
    await retry.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Pet offers" }),
    ).toBeFocused();
  });
});

for (const width of widths) {
  test(`shelter dashboard shows three certified offers at ${width}px`, async ({
    page,
  }) => {
    requireInterceptedConfig();
    resetBlocked();
    await blockEverythingElse(page);
    await page.setViewportSize({ width, height: 900 });
    const offer = (n: number, certified: boolean) => ({
      offer_id: `50000000-0000-4000-8000-00000000050${n}`,
      title: `Sample offer ${n}`,
      business_name: "Fern Pet Care",
      certified_benefit: certified
        ? { kind: "percent_off", percent_bps: 2500 }
        : null,
    });
    await mockSignedIn(
      page,
      ["shelter_admin"],
      { organization_memberships: [shelterMembership] },
      (name) =>
        name === "public_structured_offers"
          ? [1, 2, 3, 4].map((n) => offer(n, n !== 1))
          : undefined,
    );
    await page.goto("/dashboard");
    const preview = page.getByRole("region", {
      name: "Offers your adopters can use",
    });
    await expect(preview.getByRole("listitem")).toHaveCount(3);
    const all = preview.getByRole("link", {
      name: "See all ShelterCARD offers",
    });
    await expect(all).toHaveAttribute(
      "href",
      "/marketplace?audience=certified",
    );
    await all.focus();
    await expect(all).toBeFocused();
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: test.info().outputPath(`shelter-dashboard-${width}.png`),
      fullPage: true,
    });
    await test.info().attach("shot", {
      path: test.info().outputPath(`shelter-dashboard-${width}.png`),
    });
    expect(blocked).toEqual([]);
  });
}
