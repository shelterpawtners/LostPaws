import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { MOCK_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  resetBlocked,
} from "./helpers/intercepted-harness";

const phone = { width: 390, height: 844 };
const widths = [320, 390, 768, 1024, 1280, 1440];
const guardianRole = "Guardian navigation";
const businessRole = "Business navigation";
const signInInfo = {
  guardian: {
    id: "10000000-0000-4000-8000-000000000311",
    email: "u1-guardian@example.invalid",
    roles: ["guardian", "partner_member"],
  },
  business: {
    id: "20000000-0000-4000-8000-000000000311",
    email: "u1-business@example.invalid",
    roles: ["partner_admin"],
  },
  shelter: {
    id: "30000000-0000-4000-8000-000000000311",
    email: "u1-shelter@example.invalid",
    roles: ["shelter_member"],
  },
};

type Persona = (typeof signInInfo)[keyof typeof signInInfo];

function requireLane(lane: string) {
  test.skip(
    test.info().config.metadata.u1Lane !== lane,
    "Use the matching local U1 lane.",
  );
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function openMobileAccount(page: Page) {
  await page.getByRole("button", { name: "Open menu" }).click();
  await page
    .getByRole("navigation", { name: "Primary navigation" })
    .getByLabel("Open account menu")
    .click();
}

async function checkDock(nav: Locator, expected: [string, string][]) {
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link")).toHaveText(
    expected.map(([label]) => label),
  );
  for (const [label, href] of expected) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await expect(link).toHaveAttribute("href", href);
    const box = await link.boundingBox();
    expect(box, label).not.toBeNull();
    expect(box!.width, label).toBeGreaterThanOrEqual(44);
    expect(box!.height, label).toBeGreaterThanOrEqual(44);
  }
}

async function checkAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    violations.filter(
      ({ impact }) => impact === "serious" || impact === "critical",
    ),
  ).toEqual([]);
}

const guardianLinks: [string, string][] = [
  ["My card", "/my-card"],
  ["My pets", "/dashboard#guardian-pets"],
  ["Marketplace", "/marketplace"],
  ["Community", "/events"],
  ["Account", "/dashboard"],
];
const businessLinks: [string, string][] = [
  ["Offers", "/partner/offers"],
  ["Redeem", "/redeem"],
  ["Business", "/business"],
];

test.describe("U1 public", () => {
  test.beforeEach(() => requireLane("public"));

  test("ACC-U1-01 and responsive evidence from 320 to 1440", async ({
    page,
  }, testInfo) => {
    for (const width of widths) {
      const height = width < 768 ? 844 : 960;
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      const size = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      expect(
        size.scroll,
        `horizontal overflow at ${width}px`,
      ).toBeLessThanOrEqual(size.client);
      // R5.6 (#558): the hook and the pet profile lead the first screen;
      // the calls to action follow the book.
      for (const element of [
        page.getByRole("heading", {
          level: 1,
          name: "Adopt. Save. Give back.",
        }),
        page.getByText("give a shelter pet a home."),
      ]) {
        const box = await element.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.y + box!.height).toBeLessThanOrEqual(height);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      }
      if ([390, 768, 1280].includes(width)) {
        await page.screenshot({
          path: testInfo.outputPath(`u1-home-${width}.png`),
          animations: "disabled",
        });
      }
      if (width === 390 || width === 1280) await checkAxe(page);
    }
    await page
      .getByRole("link", { name: "See how much you can save", exact: true })
      .click();
    await expect(page).toHaveURL(/\/learn\/savings-explorer$/);
    await page
      .getByRole("main")
      .getByRole("link", { name: "Get your free ShelterCARD" })
      .click();
    await expect(page).toHaveURL(/\/participate\/guardians$/);
    await page
      .getByRole("main")
      .getByRole("link", { name: "Create my free Guardian account" })
      .first()
      .click();
    await expect(page).toHaveURL(/\/register\?type=guardian$/);
    await expect(
      page.getByRole("button", { name: "Create account" }),
    ).toBeVisible();
    await page.goto("/");
    await page
      .getByRole("main")
      .getByRole("link", { name: "Browse offers", exact: true })
      .click();
    await expect(page).toHaveURL(/\/marketplace$/);
  });

  test("ACC-U1-02 and ACC-U1-04 preserve truthful messaging and legacy destinations", async ({
    page,
  }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.getByText(/subject to availability/)).toBeVisible();
    await expect(main.getByText(/every role is free to join/i)).toBeVisible();
    await expect(main).not.toContainText(
      /Certified Shelter Pets earn more|Verified to shelters|Shelters certif|My offers|Two.tier/i,
    );
    await expect(
      main.getByRole("link", { name: "Saved", exact: true }),
    ).toHaveCount(0);
    await expect(
      main.getByRole("link", { name: "See the RAVE Shelter mission" }),
    ).toHaveAttribute("href", "/rave");
    await expect(
      main.getByRole("link", { name: "Browse offers for Human Guardians" }),
    ).toHaveAttribute("href", "/marketplace?channel=rave");
    const footer = page.getByRole("contentinfo");
    const required = [
      ["Privacy policy", "/privacy"],
      ["Terms of service", "/terms"],
      ["Data deletion", "/data-deletion"],
      ["Help & support", "/support"],
      ["Pet guardians", "/register?type=guardian"],
      ["Shelters & rescues", "/register?type=shelter"],
      ["Pet business partners", "/register?type=petbiz"],
      ["RAVE Shelter Pawtners", "/register?type=rave_vendor"],
      ["LostPaws", "/lostpaws"],
      ["RAVE Shelter mission", "/rave"],
      ["Swag", "/store"],
      ["Events", "/events"],
      ["News", "/news"],
      ["Find a shelter", "/shelters"],
      ["Directory", "/directory"],
      ["About ShelterPawtners", "/about"],
      ["Accessibility", "/accessibility"],
      ["Site map", "/sitemap"],
    ];
    for (const [name, href] of required) {
      await expect(
        footer.getByRole("link", { name, exact: true }),
      ).toHaveAttribute("href", href);
    }
    const aliases = [
      ["/rave-shelter", "/rave"],
      ["/hero-vendors", "/hero-vendor"],
      ["/sign-in", "/login"],
      ["/sign-up", "/register"],
      ["/register.html", "/register?type=guardian&source=business-card"],
    ];
    for (const [from, to] of aliases) {
      await page.goto(from);
      await expect
        .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
        .toBe(to);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    }
  });

  test("home hero stays clear of decoration and keeps a still card under reduced motion", async ({
    page,
  }) => {
    // R5.16: the hero is light so it stands apart from the dark header, and
    // the watermark behind the copy is gone. The copy still sits above the
    // card's glow.
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await expect(page.locator(".hhWatermark")).toHaveCount(0);
      await expect(page.locator(".hhHero")).not.toHaveClass(/sp-inverse/);
      await expect(
        page.locator(".hhHero").getByTestId("sheltercard-folio"),
      ).toBeVisible();
      const z = await page
        .locator(".hhHeroTop")
        .evaluate((el) => getComputedStyle(el).zIndex);
      expect(Number(z), `copy sits above the glow at ${width}px`).toBe(1);
    }
  });

  test("mobile disclosure, skip link, route focus and reduced motion", async ({
    page,
  }) => {
    await page.setViewportSize(phone);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    const trigger = page.locator(".u1Header .menu");
    await expect(trigger).toHaveAccessibleName("Open menu");
    await trigger.focus();
    await page.keyboard.press("Enter");
    const navigation = page.getByRole("navigation", {
      name: "Primary navigation",
    });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(navigation).toBeVisible();
    await expect(navigation).toHaveCSS("animation-name", "none");
    await page.keyboard.press("Tab");
    await expect(
      navigation.getByRole("link", { name: "Shelters", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(navigation).toBeHidden();
    await page.keyboard.press("Enter");
    await navigation.getByText("Community", { exact: true }).click();
    await navigation.getByRole("link", { name: "Events", exact: true }).click();
    await expect(page).toHaveURL(/\/events$/);
    await expect(page.getByRole("main")).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  test("signed-out access remains gated", async ({ page }) => {
    for (const route of [
      "/dashboard",
      "/pets/new",
      "/partner/offers",
      "/redeem",
      "/business",
    ]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Sign in to ShelterPawtners",
        }),
      ).toBeVisible();
    }
  });
});

function fakeSession(account: Persona) {
  return {
    access_token: account.id + "-synthetic",
    refresh_token: "u1-fixture-refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: {
      id: account.id,
      aud: "authenticated",
      role: "authenticated",
      email: account.email,
      app_metadata: {},
      user_metadata: { full_name: account.email.split("@")[0] },
      created_at: "2026-01-01T00:00:00Z",
    },
  };
}

async function installRoleFixtures(
  page: Page,
  waitForRoles: (account: Persona) => Promise<void>,
  waitForLogout: () => Promise<void> = async () => {},
) {
  let account: Persona | undefined;
  const accounts = Object.values(signInInfo);
  await blockEverythingElse(page);
  await page.context().route(`${MOCK_ORIGIN}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "*",
          "access-control-allow-headers": "*",
        },
      });
      return;
    }
    // The pet directory and direct offers are switched off (issue 862).
    if (/\/rpc\/(pet_directory|direct_offers)_open$/.test(url.pathname)) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: "false",
      });
      return;
    }
    if (url.pathname === "/auth/v1/token") {
      account = accounts.find(
        (candidate) => candidate.email === request.postDataJSON().email,
      );
      expect(account).toBeDefined();
      await json(route, fakeSession(account!));
      return;
    }
    if (url.pathname === "/auth/v1/logout") {
      await waitForLogout();
      account = undefined;
      await route.fulfill({
        status: 204,
        headers: { "access-control-allow-origin": "*" },
      });
      return;
    }
    if (url.pathname === "/auth/v1/user" && account) {
      await json(route, fakeSession(account).user);
      return;
    }
    if (url.pathname === "/rest/v1/user_roles") {
      const identity = request.headers().authorization?.replace(/^Bearer /, "");
      const activeAccount = accounts.find(
        (item) => fakeSession(item).access_token === identity,
      );
      expect(activeAccount).toBeDefined();
      expect(url.searchParams.get("user_id")).toBe("eq." + activeAccount!.id);
      expect(url.searchParams.get("revoked_at")).toBe("is.null");
      await waitForRoles(activeAccount!);
      await json(
        route,
        activeAccount!.roles.map((role_code) => ({ role_code })),
      );
      return;
    }
    if (url.pathname === "/rest/v1/profiles") {
      await json(
        route,
        request.headers().accept?.includes("vnd.pgrst.object") ? {} : [],
      );
      return;
    }
    if (
      [
        "/rest/v1/organization_memberships",
        "/rest/v1/guardianships",
        "/rest/v1/guardian_private_details",
        "/rest/v1/donation_intents",
        "/rest/v1/events",
        "/rest/v1/rpc/guardian_activity_feed",
        "/rest/v1/rpc/pawsport_offer_history",
        "/rest/v1/rpc/my_paused_claims",
        "/rest/v1/rpc/get_guardian_profile",
        "/rest/v1/rpc/public_structured_offers",
        "/rest/v1/rpc/organization_access_request_queue",
        "/rest/v1/rpc/claim_review_queue",
      ].includes(url.pathname)
    ) {
      await json(route, []);
      return;
    }
    blocked.push(request.method() + " " + url.pathname);
    await route.abort("blockedbyclient");
  });
}

test.describe("U1 intercepted", () => {
  test.beforeEach(async ({ page }) => {
    requireLane("intercepted");
    resetBlocked();
    await page.setViewportSize(phone);
  });
  test.afterEach(() => expect(blocked).toEqual([]));

  test("ACC-U1-03 verifies switch, empty-pets anchor, and two identities without a dock flash", async ({
    page,
  }, testInfo) => {
    const gates = {
      guardian: Promise.withResolvers<void>(),
      business: Promise.withResolvers<void>(),
      logout: Promise.withResolvers<void>(),
    };
    await installRoleFixtures(
      page,
      async (account) => {
        if (account === signInInfo.guardian) await gates.guardian.promise;
        if (account === signInInfo.business) await gates.business.promise;
      },
      () => gates.logout.promise,
    );
    await page.addInitScript(() => {
      localStorage.setItem("sp_active_role", "partner_admin");
      localStorage.setItem(
        "sp_active_role:10000000-0000-4000-8000-000000000311",
        "partner_admin",
      );
      const trace: string[] = [];
      Object.assign(window, { u1DockTrace: trace });
      new MutationObserver(() => {
        const label = document
          .querySelector(".u1RoleNav")
          ?.getAttribute("aria-label");
        if (label && trace.at(-1) !== label) trace.push(label);
      }).observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
      });
    });

    await signIn(page, signInInfo.guardian.email, "synthetic-guardian");
    const guardian = page.getByRole("navigation", { name: guardianRole });
    const business = page.getByRole("navigation", { name: businessRole });
    await expect(page.getByText("Loading your roles…")).toBeVisible();
    await expect(page.locator(".u1RoleNav")).toHaveCount(0);
    gates.guardian.resolve();
    await checkDock(guardian, guardianLinks);
    await expect(guardian.locator("[aria-current=page]")).toHaveText("Account");
    await guardian.getByRole("link", { name: "My pets" }).click();
    await expect(page).toHaveURL(/\/dashboard#guardian-pets$/);
    const anchor = page.getByRole("heading", {
      name: "Your pet journey starts here",
    });
    await expect(anchor).toBeFocused();
    await expect(guardian.locator("[aria-current=page]")).toHaveText("My pets");
    await anchor.blur();
    await guardian.getByRole("link", { name: "My pets" }).click();
    await expect(anchor).toBeFocused();
    await guardian.getByRole("link", { name: "Account" }).click();
    await expect(page.getByRole("main")).toBeFocused();
    await expect(guardian.locator("[aria-current=page]")).toHaveText("Account");
    await page.screenshot({
      path: testInfo.outputPath("u1-guardian-phone.png"),
      animations: "disabled",
    });

    await page
      .getByRole("navigation", { name: "Your home" })
      .getByRole("link", { name: "Account Preferences" })
      .click();
    const roles = page.getByRole("navigation", { name: "Your roles" });
    await roles
      .getByRole("button", { name: "Pet Guardian", exact: true })
      .click();
    await roles
      .getByRole("button", { name: "Partner member", exact: true })
      .click();
    await checkDock(business, businessLinks);
    await expect(guardian).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath("u1-business-phone.png"),
      animations: "disabled",
    });

    await openMobileAccount(page);
    await expect(
      page
        .getByRole("navigation", { name: "Primary navigation" })
        .getByRole("link", { name: "Help & support" }),
    ).toBeVisible();
    try {
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator(".u1RoleNav")).toHaveCount(0);
    } finally {
      gates.logout.resolve();
    }
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(
      page
        .getByRole("navigation", { name: "Primary navigation" })
        .getByRole("link", { name: "Sign in" }),
    ).toBeVisible();

    await signIn(page, signInInfo.business.email, "synthetic-business");
    await expect(page.getByText("Loading your roles…")).toBeVisible();
    await expect(page.locator(".u1RoleNav")).toHaveCount(0);
    gates.business.resolve();
    await checkDock(business, businessLinks);
    await expect(guardian).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { u1DockTrace: string[] }).u1DockTrace,
      ),
    ).toEqual([businessRole]);
  });

  test("verified role switching works when role preferences cannot be stored", async ({
    page,
  }) => {
    await installRoleFixtures(page, async () => {});
    await page.addInitScript(() => {
      const { getItem, setItem } = Storage.prototype;
      Storage.prototype.getItem = function (key) {
        if (key.startsWith("sp_active_role:")) throw new Error("Unavailable");
        return getItem.call(this, key);
      };
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("sp_active_role:")) throw new Error("Unavailable");
        setItem.call(this, key, value);
      };
    });
    await signIn(page, signInInfo.guardian.email, "synthetic-guardian");
    await expect(
      page.getByRole("navigation", { name: guardianRole }),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "Your home" })
      .getByRole("link", { name: "Account Preferences" })
      .click();
    const roles = page.getByRole("navigation", { name: "Your roles" });
    await roles
      .getByRole("button", { name: "Pet Guardian", exact: true })
      .click();
    await roles
      .getByRole("button", { name: "Partner member", exact: true })
      .click();
    await expect(
      page.getByRole("navigation", { name: businessRole }),
    ).toBeVisible();
  });

  test("recovery and unsupported roles keep the shared menu and suppress role links", async ({
    page,
  }) => {
    await installRoleFixtures(page, async () => {});
    await signIn(page, signInInfo.shelter.email, "synthetic-shelter");
    await expect(
      page.getByRole("heading", { name: "Build your shelter presence" }),
    ).toBeVisible();
    await expect(page.locator(".u1RoleNav")).toHaveCount(0);
    await openMobileAccount(page);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await signIn(page, signInInfo.guardian.email, "synthetic-guardian");
    await expect(
      page.getByRole("navigation", { name: guardianRole }),
    ).toBeVisible();
    await page.evaluate(
      (userId) =>
        sessionStorage.setItem(
          "shelterpawtners-password-recovery-user",
          userId,
        ),
      signInInfo.guardian.id,
    );
    await page.reload();
    await expect(page.locator(".u1RoleNav")).toHaveCount(0);
    await openMobileAccount(page);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("an interrupted sign-out still ends the session on the next load", async ({
    page,
  }) => {
    await installRoleFixtures(page, async () => {});
    let logoutCalls = 0;
    // Leaving or reloading the page cancels the first logout call, as on the
    // live site. The next page load must finish the sign-out anyway.
    await page.route(`${MOCK_ORIGIN}/auth/v1/logout*`, async (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      logoutCalls += 1;
      if (logoutCalls === 1) return route.abort("failed");
      return route.fallback();
    });

    await signIn(page, signInInfo.guardian.email, "synthetic-guardian");
    await expect(
      page.getByRole("navigation", { name: guardianRole }),
    ).toBeVisible();
    await openMobileAccount(page);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => logoutCalls).toBe(1);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    // The next load retries the sign-out. React StrictMode runs the load effect
    // twice on the dev server, so the retry can reach the server more than once.
    expect(logoutCalls).toBeGreaterThanOrEqual(2);
    expect(
      await page.evaluate(() =>
        localStorage.getItem("shelterpawtners-sign-out-pending"),
      ),
    ).toBeNull();
  });
});

test.describe("U1 Persona", () => {
  test.beforeEach(async ({ page }) => {
    requireLane("persona");
    await page.setViewportSize(phone);
  });

  test("Guardian reaches the pets anchor and the existing Add your pet form", async ({
    page,
  }) => {
    await signIn(page, "guardian-a@example.invalid", "Demo-only-Guardian-A!");
    await checkDock(
      page.getByRole("navigation", { name: guardianRole }),
      guardianLinks,
    );
    await page
      .getByRole("navigation", { name: guardianRole })
      .getByRole("link", { name: "My pets" })
      .click();
    await expect(page.locator("#guardian-pets")).toBeFocused();
    await page
      .getByRole("link", { name: "ShelterPawtners", exact: true })
      .first()
      .click();
    const addPet = page.getByRole("link", {
      name: "Add your pet",
      exact: true,
    });
    await expect(addPet).toHaveAttribute("href", "/pets/new");
    await addPet.click();
    await expect(page).toHaveURL(/\/onboarding\/guardian$/);
    await expect(page.getByLabel(/pet name/i)).toBeVisible();
  });

  test("Business reaches Offers, Redeem and Business, with sign-out access", async ({
    page,
  }) => {
    await signIn(page, "partner-admin@example.invalid", "Demo-only-Partner!");
    const dock = page.getByRole("navigation", { name: businessRole });
    await checkDock(dock, businessLinks);
    for (const [label, pathname] of businessLinks) {
      await dock.getByRole("link", { name: label, exact: true }).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe(pathname);
      await expect(dock.locator("[aria-current=page]")).toHaveText(label);
    }
    await openMobileAccount(page);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator(".u1RoleNav")).toHaveCount(0);
  });
});
