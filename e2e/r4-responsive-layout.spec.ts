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

import {
  installFixtures,
  offerId,
  offerPath,
  offerTitle,
  organization,
  pet,
} from "./helpers/r4-responsive-fixtures";

const publicAuditRoutes = {
  mission: [
    "/",
    "/rave",
    "/rave-shelter",
    "/lostpaws",
    "/sevenstars",
    "/passport",
    "/partners",
    "/shelters",
    "/about",
    "/hero-vendor",
    "/hero-vendors",
  ],
  account: [
    "/register",
    "/register?type=guardian",
    "/register?type=shelter",
    "/register?type=petbiz",
    "/register?type=rave_vendor",
    "/login",
    "/sign-in",
    "/sign-up",
    "/register.html",
    "/forgot-password",
    "/reset-password",
    "/guardianship/invite",
  ],
  resources: [
    "/learn",
    "/faq",
    "/learn/savings-explorer",
    "/support",
    "/terms",
    "/data-deletion",
    "/privacy.html",
    "/unknown-public-route",
  ],
  articles: [
    "passport",
    "marketplace",
    "vendors",
    "shelters",
    "events",
    "savings",
    "giving",
    "listing-an-offer",
    "redemption",
    "hero-vendor",
  ].map((slug) => `/learn/${slug}`),
  listings: [
    "/marketplace",
    offerPath,
    "/offers/" + offerId,
    "/store",
    "/store/shelterpawtners-logo-sticker",
    "/directory",
    `/partners/${organization.id}`,
    "/events",
    `/events/${organization.id}`,
    "/verify/adoption/fixture",
  ],
};

async function axeViolations(page: Page) {
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return scan.violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map(({ target, failureSummary }) => ({
      target,
      failureSummary,
    })),
  }));
}

for (const width of [390, 1280]) {
  for (const [group, paths] of Object.entries(publicAuditRoutes)) {
    test(`Accessibility sweep: public ${group} at ${width}px`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      requireInterceptedConfig();
      resetBlocked();
      await page.setViewportSize({ width, height: 900 });
      await blockEverythingElse(page);
      await mockBackend(
        page,
        async (route, path, method) => {
          const endpoint = path.split("/").at(-1);
          if (method === "POST" && endpoint === "public_structured_offers") {
            await json(route, [
              {
                offer_id: offerId,
                offer_version_id: offerId,
                market_side: "pets",
                business_name: organization.public_name,
                title: offerTitle,
                summary: "A synthetic marketplace listing.",
                terms: "Show the private code before paying.",
                applicability: ["all_organization_locations"],
                scope_kind: "all",
                scope_item_names: [],
                reward_form: "standard_only",
                open_ended: true,
                standard_benefit: { kind: "percent_off", percent_bps: 1000 },
              },
            ]);
            return true;
          }
          if (
            method === "POST" &&
            endpoint === "public_partner_profile_details"
          ) {
            await json(route, {
              business_name: organization.public_name,
              description: "Synthetic pet-care provider.",
              business_model: "physical_location",
              participation_state: "Registered",
              social_links: [],
              locations: [],
              hours: [],
            });
            return true;
          }
          if (method === "GET" && endpoint === "events") {
            const event = {
              id: organization.id,
              title: "Fixture community event",
              audience: "pet",
              category: "Community",
              summary: "A synthetic community event.",
              status: "active",
            };
            await json(
              route,
              new URL(route.request().url()).searchParams.has("id")
                ? event
                : [event],
            );
            return true;
          }
          if (
            method === "POST" &&
            endpoint === "adoption_verification_by_token"
          ) {
            await json(route, [
              {
                shelter_name: "Fixture shelter",
                pet_name: pet.name,
                verification_status: "pending",
                token_expires_at: "2098-01-01T10:00:00Z",
              },
            ]);
            return true;
          }
          if (
            (method === "POST" &&
              endpoint &&
              [
                "public_structured_offers",
                "public_partner_directory",
                "offer_standard_prices",
                "public_directory_listings",
                "event_attendance_count",
                "event_participant_organizations",
                "public_partner_impact_summary",
              ].includes(endpoint)) ||
            (method === "GET" && endpoint === "store_products")
          ) {
            await json(route, endpoint === "event_attendance_count" ? 0 : []);
            return true;
          }
          return false;
        },
        { mockPasswordSignIn: true },
      );
      for (const path of paths) {
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await expect(
          page.getByRole("heading", { level: 1 }).first(),
          path,
        ).toBeVisible();
        expect.soft(await axeViolations(page), path).toEqual([]);
      }
      expect(blocked).toEqual([]);
    });
  }

  test(`Accessibility sweep: signed-in R4 at ${width}px`, async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(120_000);
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await installFixtures(page);
    const adminContext = await browser.newContext({
      baseURL: info.project.use.baseURL,
      serviceWorkers: "block",
      viewport: { width, height: 900 },
    });
    try {
      const admin = await adminContext.newPage();
      await installFixtures(admin, [], true);
      await admin.goto("/administration");
      await expect(
        admin.getByRole("region", {
          name: "Shelter confirmations needing review",
        }),
      ).toBeVisible();
      expect.soft(await axeViolations(admin), "/administration").toEqual([]);
    } finally {
      await adminContext.close();
    }

    for (const [path, ready] of [
      [
        "/dashboard",
        page.getByRole("link", { name: /^Juniper\b.*Open pet profile$/ }),
      ],
      ["/business/catalog", page.getByRole("button", { name: "Add item" })],
      ["/redeem", page.getByRole("textbox", { name: "Customer’s code" })],
    ] as const) {
      await page.goto(path);
      await expect(ready).toBeVisible();
      expect.soft(await axeViolations(page), path).toEqual([]);
    }

    // Claude owns these screens during D8. Preserve the findings as evidence.
    const d8: Record<string, Awaited<ReturnType<typeof axeViolations>>> = {};
    await page.goto("/partner/offers");
    const create = page.getByRole("button", {
      name: "Create structured offer",
    });
    await expect(create).toBeVisible();
    d8["Manage Offers"] = await axeViolations(page);
    await create.click();
    await expect(
      page.getByRole("heading", { name: "Who it’s for" }),
    ).toBeVisible();
    d8["Offer builder"] = await axeViolations(page);
    await page.goto("/business");
    await expect(page.getByLabel("Public description")).toBeEditable();
    d8["Partner profile"] = await axeViolations(page);
    await page.goto("/pets/" + pet.id);
    await expect(
      page.getByRole("heading", { name: pet.name, exact: true }),
    ).toBeVisible();
    d8["Pet profile"] = await axeViolations(page);
    await page.goto(offerPath);
    await expect(page.getByRole("heading", { name: offerTitle })).toBeVisible();
    await page.getByRole("button", { name: "Get my code" }).click();
    await expect(
      page.getByRole("heading", { name: "Your private code" }),
    ).toBeFocused();
    d8["Claim details"] = await axeViolations(page);
    await info.attach("D8 axe findings", {
      body: JSON.stringify(d8, null, 2),
      contentType: "application/json",
    });
    expect(blocked).toEqual([]);
  });
}

async function layoutIssues(page: Page) {
  return page.evaluate(() => {
    const issues: string[] = [];
    const viewport = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > viewport + 1) {
      issues.push("Document scrolls horizontally");
    }

    const controls = Array.from(
      document.querySelectorAll<HTMLElement>(
        "main button, main input, main select, main textarea, main summary, main a",
      ),
    ).flatMap((element) => {
      let details = element.closest("details:not([open])");
      while (details) {
        if (!details.querySelector(":scope > summary")?.contains(element))
          return [];
        details = details.parentElement?.closest("details:not([open])") ?? null;
      }
      const box = element.getBoundingClientRect();
      if (
        box.width < 2 ||
        box.height < 2 ||
        getComputedStyle(element).visibility !== "visible"
      ) {
        return [];
      }
      const label =
        element.getAttribute("aria-label") ||
        element.textContent?.trim().replace(/\s+/g, " ").slice(0, 80) ||
        element.getAttribute("name") ||
        element.tagName;
      if (box.left < -1 || box.right > viewport + 1) {
        issues.push(`Control outside viewport: ${label}`);
      }
      for (
        let parent = element.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        if (
          !["hidden", "clip", "auto", "scroll"].includes(
            getComputedStyle(parent).overflowX,
          )
        )
          continue;
        const bounds = parent.getBoundingClientRect();
        if (box.left < bounds.left - 1 || box.right > bounds.right + 1) {
          issues.push(`Control clipped by container: ${label}`);
          break;
        }
      }
      if (
        element.matches("button, summary") &&
        element.scrollWidth > element.clientWidth + 1
      ) {
        issues.push(`Control content clipped: ${label}`);
      }
      return [{ element, box, label }];
    });

    for (const [index, first] of controls.entries()) {
      for (const second of controls.slice(index + 1)) {
        if (
          first.element.contains(second.element) ||
          second.element.contains(first.element)
        )
          continue;
        const width =
          Math.min(first.box.right, second.box.right) -
          Math.max(first.box.left, second.box.left);
        const height =
          Math.min(first.box.bottom, second.box.bottom) -
          Math.max(first.box.top, second.box.top);
        if (width > 2 && height > 2)
          issues.push(`Controls overlap: ${first.label} and ${second.label}`);
      }
    }
    return issues;
  });
}

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`Connected Ecosystem fits at ${width}px`, async ({ page }, info) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await blockEverythingElse(page);
    await page.goto("/ecosystem");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Make shelter adoption easier to choose.",
    );
    expect(await layoutIssues(page)).toEqual([]);
    if (width === 390 || width === 1280) {
      await info.attach(`ecosystem-${width}.png`, {
        body: await page.screenshot({ animations: "disabled" }),
        contentType: "image/png",
      });
      const audit = await new AxeBuilder({ page })
        .include("main")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
    }
    expect(blocked).toEqual([]);
  });
}

test("Connected Ecosystem links to existing registration choices", async ({
  page,
}) => {
  requireInterceptedConfig();
  await blockEverythingElse(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Connected Ecosystem" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/ecosystem$/);
  const main = page.getByRole("main");
  await expect(main).toBeFocused();
  await expect(
    main.getByRole("link", { name: "Choose how to participate" }),
  ).toHaveAttribute("href", "/register");
  for (const [name, type] of [
    ["Create a Guardian account", "guardian"],
    ["Register a shelter or rescue", "shelter"],
    ["Register a pet business", "petbiz"],
    ["Register as a RAVE Shelter Pawtner", "rave_vendor"],
  ]) {
    await expect(main.getByRole("link", { name })).toHaveAttribute(
      "href",
      `/register?type=${type}`,
    );
  }
  await main.getByRole("link", { name: "Create a Guardian account" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
});

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`R4 journeys fit at ${width}px`, async ({ page }, info) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await installFixtures(page);

    async function check(screen: string) {
      if (width === 390 || width === 1280) {
        await info.attach(`${screen}-${width}.png`, {
          body: await page.screenshot({ animations: "disabled" }),
          contentType: "image/png",
        });
      }
      expect.soft(await layoutIssues(page), screen).toEqual([]);
    }

    await page.goto("/marketplace");
    await expect(
      page.getByRole("link", { name: new RegExp(offerTitle) }),
    ).toBeVisible();
    await check("marketplace");

    await page.goto(offerPath);
    await expect(page.getByRole("heading", { name: offerTitle })).toBeVisible();
    await check("offer-detail");
    await page.getByRole("button", { name: "Get my code" }).click();
    await expect(
      page.getByRole("heading", { name: "Your private code" }),
    ).toBeFocused();
    await check("claim-result");

    await page.goto("/business");
    await expect(page.getByLabel("Public description")).toBeEditable();
    await check("partner-profile");

    await page.goto("/partner/offers");
    await page.getByRole("button", { name: "Create structured offer" }).click();
    await expect(
      page.getByRole("heading", { name: "Who it’s for" }),
    ).toBeVisible();
    await check("offer-builder");

    await page.goto("/pets/" + pet.id);
    await expect(
      page.getByRole("heading", { name: pet.name, exact: true }),
    ).toBeVisible();
    await check("pawsport");

    await page.goto("/dashboard");
    await expect(
      page.getByRole("link", { name: /^Juniper\b.*Open pet profile$/ }),
    ).toBeVisible();
    await check("dashboard");

    expect(blocked).toEqual([]);
  });
}

const personaRoutes = [
  "guardians",
  "shelters-and-rescues",
  "veterinary-practices",
  "pet-businesses",
  "human-businesses",
  "retailers-and-sponsors",
  "technology-providers",
  "animal-welfare-networks",
  "volunteers-and-community",
];

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`Participation pages fit at ${width}px`, async ({ page }, info) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await blockEverythingElse(page);
    await page.goto("/participate");
    const main = page.getByRole("main");
    const heading = main.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("Ways to participate");
    expect.soft(await layoutIssues(page), "persona index").toEqual([]);
    for (const slug of personaRoutes) {
      const path = `/participate/${slug}`;
      await main.locator(`a[href="${path}"]`).click();
      await expect(heading).not.toHaveText("Ways to participate");
      expect.soft(await layoutIssues(page), path).toEqual([]);
      await main.getByRole("link", { name: "All ways to participate" }).click();
    }
    await main.getByRole("link", { name: /^Pet Guardians\b/ }).click();
    if (width === 390 || width === 1280) {
      await info.attach(`participation-${width}.png`, {
        body: await page.screenshot({ animations: "disabled" }),
        contentType: "image/png",
      });
      const audit = await new AxeBuilder({ page })
        .include("main")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
    }
    expect(blocked).toEqual([]);
  });
}

const signupJourneys = [
  {
    role: "Pet Guardians",
    pageTitle: "Guardians",
    slug: "guardians",
    action: "Create my free Guardian account",
    type: "guardian",
    heading: "Join free as a shelter pet Guardian",
  },
  {
    role: "Shelters and rescues",
    pageTitle: "Shelters and rescues",
    slug: "shelters-and-rescues",
    action: "Register my shelter or rescue",
    type: "shelter",
    heading: "Join as a Shelter or Rescue",
  },
  {
    role: "Pet businesses",
    pageTitle: "Pet businesses",
    slug: "pet-businesses",
    action: "Register my pet business",
    type: "petbiz",
    heading: "Join as a Pet Business",
  },
  {
    role: "RAVE Shelter Pawtners",
    pageTitle: "Human businesses",
    slug: "human-businesses",
    action: "Register as a Pawtner",
    type: "rave_vendor",
    heading: "Join as a RAVE Shelter Vendor",
  },
];

for (const journey of signupJourneys) {
  test(`${journey.role} can explore their role and return to signup by keyboard`, async ({
    page,
  }) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width: 390, height: 844 });
    await blockEverythingElse(page);
    await page.goto("/register");
    const main = page.getByRole("main");

    await main
      .getByRole("link", { name: "See what each role gets" })
      .press("Enter");
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(
      "Ways to participate",
    );
    await main
      .getByRole("link", {
        name: new RegExp(
          `^${journey.role.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
        ),
      })
      .press("Enter");
    await expect(page).toHaveURL(`/participate/${journey.slug}`);
    await expect(page).toHaveTitle(`${journey.pageTitle} | ShelterPawtners`);
    await expect(main).toBeFocused();

    const hero = main.getByRole("region").filter({
      has: page.getByRole("heading", { level: 1 }),
    });
    await hero
      .getByRole("link", { name: journey.action, exact: true })
      .press("Enter");
    await expect(page).toHaveURL(`/register?type=${journey.type}`);
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(
      journey.heading,
    );
    await expect(main.getByLabel("Email address")).toBeVisible();
    await expect(
      main.getByRole("button", { name: "Create account" }),
    ).toBeVisible();
    expect(blocked).toEqual([]);
  });
}

const resourceLandings = [
  {
    slug: "veterinary-practices",
    cta: "Start a conversation",
    to: "/support?topic=care",
    photo: true,
  },
  {
    slug: "retailers-and-sponsors",
    cta: "Start a conversation",
    to: "/support?topic=sponsor",
    photo: true,
  },
  {
    slug: "technology-providers",
    cta: "Start a conversation",
    to: "/support?topic=integration",
    photo: false,
  },
  {
    slug: "animal-welfare-networks",
    cta: "Start a conversation",
    to: "/support?topic=network",
    photo: true,
  },
  {
    slug: "volunteers-and-community",
    cta: "Find local events",
    to: "/events",
    photo: true,
  },
];

for (const landing of resourceLandings) {
  test(`${landing.slug} landing has the full value-first template`, async ({
    page,
  }) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width: 390, height: 844 });
    await blockEverythingElse(page);
    await page.goto(`/participate/${landing.slug}`);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
    // Technology providers get the line-art plate alone, not a pet photo.
    await expect(main.locator("img.plPhoto")).toHaveCount(
      landing.photo ? 1 : 0,
    );
    await expect(main.locator(".plPlate")).toBeVisible();
    await expect(main.locator(".plBenefitList li")).toHaveCount(4);
    await expect(main.locator(".plSteps li")).toHaveCount(3);
    await expect(main.locator(".plFaqList details").first()).toBeVisible();
    // The example must always be labelled so it is never read as a result.
    await expect(main.locator("figcaption")).toContainText(/^Example only/);
    const cta = main
      .getByRole("link", { name: landing.cta, exact: true })
      .first();
    await expect(cta).toHaveAttribute("href", landing.to);
    expect(blocked).toEqual([]);
  });
}

test("Unknown participation routes show the not-found page", async ({
  page,
}) => {
  requireInterceptedConfig();
  await blockEverythingElse(page);
  await page.goto("/participate/unknown");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "That trail does not lead anywhere yet.",
  );
});

test("guided profile saves edited hours and gates publication on required details", async ({
  page,
}) => {
  requireInterceptedConfig();
  resetBlocked();
  const saves: unknown[] = [];
  await page.setViewportSize({ width: 390, height: 900 });
  await installFixtures(page, saves);
  await page.goto("/business");
  const publish = page.getByRole("button", {
    name: "Publish profile",
    exact: true,
  });
  await expect(publish).toBeDisabled();
  await expect(
    page.getByText("Required to publish", { exact: true }),
  ).toBeVisible();
  // One Action Rule (W-015): nothing to unpublish while the profile is private.
  await expect(
    page.getByRole("button", { name: "Unpublish profile" }),
  ).toHaveCount(0);
  await expect(publish).toHaveAccessibleDescription(/Required to publish/);
  const offers = page.getByRole("region", { name: "Your offers" });
  const manage = offers.getByRole("link", {
    name: /Create your first ShelterCARD offer|Manage offers/,
  });
  await expect(manage).toHaveAttribute("href", "/partner/offers");
  await manage.focus();
  await expect(manage).toBeFocused();
  await page
    .getByRole("button", { name: "Business hours", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Business hours" }),
  ).toBeFocused();
  const monday = page.getByRole("group", { name: "Monday", exact: true });
  await expect(
    monday.getByRole("checkbox", { name: "Closed" }),
  ).not.toBeChecked();
  await expect(monday.getByLabel("Monday opening time")).toHaveValue("09:00");
  await monday.getByLabel("Monday opening time").fill("08:00");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByTestId("partner-profile-save-status")).toContainText(
    "Saved as a private draft.",
  );
  expect(saves).toHaveLength(1);
  expect(saves[0]).toMatchObject({
    p_profile: {
      hours: expect.arrayContaining([
        expect.objectContaining({ opens_at: "08:00", is_closed: false }),
      ]),
    },
  });
  await page
    .getByRole("button", { name: "Required details", exact: true })
    .click();
  await page.getByLabel("How customers are served").selectOption("online");
  await page.getByLabel("Public email").fill("contact@example.invalid");
  await expect(publish).toBeEnabled();
  expect(blocked).toEqual([]);
});

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`Adoption calculator fits at ${width}px`, async ({ page }, info) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await blockEverythingElse(page);
    await page.goto("/learn/adoption-savings");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Adoption savings calculator",
    );
    const example = page.getByRole("button", {
      name: "Use the worked example",
    });
    await example.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Calculate estimates" }).click();
    const results = page.getByRole("region", {
      name: "Illustrative potential savings",
    });
    const amount = results.getByText("$10.00", { exact: true });
    await expect(amount).toBeVisible();
    expect(await layoutIssues(page)).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 640));
    const backToTop = page.getByRole("button", { name: "Back to top" });
    await expect(backToTop).toBeVisible();
    const amountBox = await amount.boundingBox();
    const floatingBox = await backToTop.boundingBox();
    expect(amountBox!.x + amountBox!.width).toBeLessThanOrEqual(floatingBox!.x);
    if (width === 390 || width === 1280) {
      await info.attach(`calculator-${width}.png`, {
        body: await page.screenshot({ animations: "disabled" }),
        contentType: "image/png",
      });
      const audit = await new AxeBuilder({ page })
        .include("main")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
    }
    await page.getByLabel("Estimate period").selectOption("12");
    await expect(results.getByText("$10.00", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Calculate estimates" }).click();
    await expect(results.getByText("$120.00", { exact: true })).toBeVisible();
    expect(blocked).toEqual([]);
  });
}

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test("Secondary R4 workflows fit at " + width + "px", async ({ page }) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installFixtures(page, [], true);

    await page.goto("/redeem");
    const code = page.getByRole("textbox", { name: "Customer’s code" });
    await code.fill("K7QF-9M2X");
    await code.press("Enter");
    await expect(
      page.getByRole("button", { name: "Mark as used" }),
    ).toBeVisible();
    expect.soft(await layoutIssues(page), "redemption").toEqual([]);

    await page.goto("/administration");
    const review = page.getByRole("region", {
      name: "Shelter confirmations needing review",
    });
    await expect(
      review.getByRole("button", { name: "Accept confirmation" }),
    ).toBeVisible();
    expect.soft(await layoutIssues(page), "administration").toEqual([]);
    if (width === 360 || width === 1280) {
      const audit = await new AxeBuilder({ page })
        .include('section[aria-labelledby="shelter-confirmation-queue"]')
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect.soft(audit.violations).toEqual([]);
    }

    await page.goto("/business/catalog");
    await page.getByRole("button", { name: "Add item" }).press("Enter");
    await expect(page.getByRole("heading", { name: "Add item" })).toBeFocused();
    expect.soft(await layoutIssues(page), "business catalog").toEqual([]);

    await page.goto("/events");
    await page.getByRole("button", { name: "Add an event" }).press("Enter");
    await expect(
      page.getByRole("button", { name: "Save event" }),
    ).toBeVisible();
    expect.soft(await layoutIssues(page), "event editor").toEqual([]);
    expect(blocked).toEqual([]);
  });
}

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`Royal Oak resources fit at ${width}px`, async ({ page }, info) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await blockEverythingElse(page);
    await mockBackend(
      page,
      async (route, path, method) => {
        if (
          method !== "POST" ||
          !/\/public_(community_programs|city_offer_ids)$/.test(path)
        )
          return false;
        await json(route, []);
        return true;
      },
      { mockPasswordSignIn: true },
    );
    await page.goto("/royal-oak");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Royal Oak Locals",
    );
    const main = page.getByRole("main");
    expect(await layoutIssues(page)).toEqual([]);
    await expect(
      main.getByRole("link", { name: "City volunteer opportunities" }),
    ).toHaveAttribute("href", "https://romi.gov/702/Volunteer");
    const shelter = main.getByRole("link", {
      name: "Explore Royal Oak Animal Shelter",
    });
    await shelter.focus();
    await page.keyboard.press("Enter");
    await expect(main).toBeFocused();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Royal Oak Animal Shelter",
    );
    await expect(
      main.getByRole("link", { name: "Official city shelter page" }),
    ).toHaveAttribute("href", "https://romi.gov/362/Animal-Shelter");
    expect(await layoutIssues(page)).toEqual([]);
    if (width === 390 || width === 1280) {
      await info.attach(`royal-oak-${width}.png`, {
        body: await page.screenshot({ animations: "disabled" }),
        contentType: "image/png",
      });
      const audit = await new AxeBuilder({ page })
        .include("main")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
    }
    expect(blocked).toEqual([]);
  });
}

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`Support fits with a long request subject at ${width}px`, async ({
    page,
  }) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await blockEverythingElse(page);
    const subject = "imported-reference-".repeat(8);
    await mockBackend(page, async (route, path, method) => {
      if (method === "GET" && path === "/rest/v1/support_tickets") {
        await json(route, [
          { id: "fixture", reference_code: "SUP-001", subject, status: "open" },
        ]);
        return true;
      }
      if (method === "GET" && path === "/rest/v1/user_roles") {
        await json(route, []);
        return true;
      }
      return false;
    });
    await page.goto("/support");
    const title = page.getByText(subject, { exact: true });
    await expect(title).toBeVisible();
    const overflows = await title.evaluate(
      (text) =>
        text.getBoundingClientRect().right >
        document.documentElement.clientWidth,
    );
    expect(overflows).toBe(false);
    expect(await layoutIssues(page)).toEqual([]);
    if (width === 360 || width === 1280) {
      const audit = await new AxeBuilder({ page })
        .include("main")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
    }
    expect(blocked).toEqual([]);
  });
}
