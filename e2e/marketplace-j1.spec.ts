import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { APP_ORIGIN, MOCK_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  requireInterceptedConfig,
  resetBlocked,
  userId,
} from "./helpers/intercepted-harness";

const petId = "f5fa0000-0000-4000-8000-000000000001";
const peopleId = "f5fa0000-0000-4000-8000-000000000002";
const sharedId = "f5fa0000-0000-4000-8000-000000000003";
const programId = "f5fa0000-0000-4000-8000-000000000004";
const eventId = "f5fa0000-0000-4000-8000-000000000005";
const demoId = "f5fa0000-0000-4000-8000-000000000006";
const imagePath = "synthetic/offer-cover.png";
const code = "J1-SYNTHETIC-ONLY";
const benefit = "20% off a self-service pet wash";
const user = {
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email: "j1@example.invalid",
  created_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: {},
};
const session = {
  access_token: "j1-mock-access-token",
  refresh_token: "j1-mock-refresh-token",
  expires_in: 3600,
  token_type: "bearer",
  user,
};

function offer(id: string, overrides: Record<string, unknown> = {}) {
  return {
    offer_id: id,
    organization_id: "f5fa0000-0000-4000-8000-000000000007",
    business_name: "Juniper Wash Co. (sample)",
    version_id: id,
    title: "Juniper pet wash",
    summary: benefit,
    category: "pet_services",
    classification: "partner_published",
    channel: "pet",
    terms: "Valid for one wash during regular business hours.",
    redemption_instructions: "Show your code at the counter.",
    applicability: ["all_organization_locations"],
    starts_at: null,
    ends_at: null,
    ...overrides,
  };
}
const publicOffers = [
  offer(petId, { event_id: eventId }),
  offer(peopleId, {
    title: "Festival tote",
    summary: "$5 off one festival tote",
    business_name: "Sample Festival Gear",
    classification: "partner_published",
    channel: "rave",
    category: "accessories",
  }),
  offer(sharedId, {
    title: "Sample gift wrap",
    summary: "Free gift wrap with an eligible purchase",
    business_name: "Bluebell Goods (sample)",
    category: "gift_items",
    channel: "shared",
  }),
  offer(programId, {
    title: "Sample adoption program",
    summary: "A welcome kit for eligible adopters",
    business_name: "Sample Public Program",
    classification: "public_program",
    category: "adoption_savings",
    source_url: "https://example.invalid/sample-program",
    eligibility: "See the official program’s eligibility rules.",
  }),
];

type Options = {
  initialFailure?: boolean;
  delay?: Promise<void>;
  empty?: boolean;
  claimError?: string;
  photo?: boolean;
  legacy?: boolean;
};

async function install(page: Page, options: Options = {}) {
  let reads = 0;
  let claims = 0;
  let logins = 0;
  const requests: Record<string, unknown>[] = [];
  await page.context().route(MOCK_ORIGIN + "/**", async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "*",
        },
      });
    }
    if (path.endsWith("/rpc/public_active_offers")) {
      const args = req.postDataJSON();
      requests.push(args);
      reads++;
      await options.delay;
      if (options.initialFailure)
        return json(
          route,
          { message: "Fixture server unavailable", code: "57014" },
          503,
        );
      if (options.legacy && "p_event_id" in args)
        return json(
          route,
          { message: "Older projection", code: "PGRST202" },
          404,
        );

      // Match the public projection contract, including removal of demo fixtures.
      const rows = [
        ...publicOffers,
        offer(demoId, { summary: "Private demo fixture", is_demo: true }),
      ];
      return json(
        route,
        options.empty
          ? []
          : rows
              .filter((row) => {
                const { is_demo, channel, event_id } = row as typeof row & {
                  is_demo?: boolean;
                  event_id?: string;
                };
                return (
                  !is_demo &&
                  (!args.p_channel ||
                    channel === args.p_channel ||
                    channel === "shared") &&
                  (!args.p_event_id || event_id === args.p_event_id)
                );
              })
              .map((row) =>
                options.photo && row.offer_id === petId
                  ? { ...row, image_path: imagePath }
                  : row,
              ),
      );
    }
    if (path.endsWith("/rpc/claim_offer")) {
      claims++;
      expect(req.postDataJSON()).toEqual({ p_offer_id: petId, p_pet_id: null });
      return options.claimError
        ? json(route, { message: options.claimError }, 400)
        : json(route, [
            { redeem_code: code, expires_at: "2099-01-01T00:00:00Z" },
          ]);
    }
    if (path === "/auth/v1/token") {
      logins++;
      return json(route, session);
    }
    if (path === "/auth/v1/user") return json(route, user);
    if (
      path === "/rest/v1/profiles" ||
      path === "/rest/v1/organization_memberships" ||
      path === "/rest/v1/guardianships" ||
      path === "/rest/v1/user_roles" ||
      path === "/rest/v1/participant_roles"
    )
      return json(route, []);
    if (path === "/rest/v1/events")
      return json(route, {
        id: eventId,
        organization_id: null,
        title: "Sample event",
        status: "published",
        summary: "Fixture",
        audience: "all",
        starts_at: "2098-01-01T00:00:00Z",
      });
    if (path.endsWith("/rpc/event_attendance_count")) return json(route, 0);
    if (path.endsWith("/rpc/event_participant_organizations"))
      return json(route, []);
    if (path.endsWith("/" + imagePath))
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBj0AAAAASUVORK5CYII=",
          "base64",
        ),
      });
    blocked.push(req.method() + " " + path);
    return route.abort("blockedbyclient");
  });
  return {
    requests,
    reads: () => reads,
    claims: () => claims,
    logins: () => logins,
  };
}

async function login(page: Page) {
  await page.getByLabel("Email address").fill("j1@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("synthetic-only");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test.beforeEach(requireInterceptedConfig);
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe(APP_ORIGIN);
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => expect(blocked, "unexpected requests").toEqual([]));

test("ACC-U2-01..04: offer-first phone hierarchy, category labels, and distinct public programs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page);
  await page.goto("/marketplace?channel=pet");
  const partner = page.getByRole("region", { name: "Partner offers" });
  const headline = partner.getByRole("heading", { name: benefit });
  await expect(headline).toBeInViewport();
  await expect(partner.getByText("Pet services")).toBeVisible();
  await expect(page.getByText(/pet_services|partner_published/)).toHaveCount(0);
  const programs = page.getByRole("region", {
    name: "Public programs and resources",
  });
  await expect(programs.getByText("Sample Public Program")).toBeVisible();
  await expect(programs.getByText("Juniper Wash Co. (sample)")).toHaveCount(0);
  await expect(page.getByText("Private demo fixture")).toHaveCount(0);
  await programs
    .getByRole("link", { name: "A welcome kit for eligible adopters" })
    .click();
  await expect(
    page.getByRole("heading", { name: "How it works" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Visit official program" }),
  ).toHaveAttribute("href", "https://example.invalid/sample-program");
  await expect(page.getByRole("button", { name: "Get my code" })).toHaveCount(
    0,
  );
});

test("ACC-U0-03/04 and ACC-U2-03/05: filter sheet keyboard, filters, and persisted audience", async ({
  page,
}) => {
  const calls = await install(page);
  await page.goto("/marketplace?channel=pet");
  const trigger = page.getByRole("button", { name: "Filters and sort" });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  const close = dialog.getByRole("button", { name: "Close" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "List" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByLabel("Listing type").selectOption("public_program");
  await close.click();
  await expect(trigger).toBeFocused();
  await expect(
    page.getByRole("region", { name: "Partner offers" }),
  ).toHaveCount(0);
  const search = page.getByRole("searchbox", { name: "Search current offers" });
  await search.fill("impossible to match");
  await expect(
    page.getByRole("heading", { name: "No current offers match that search." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("heading", { name: benefit })).toBeVisible();
  await page.getByRole("button", { name: "Pet services" }).click();
  await expect(
    page.getByRole("button", { name: "Pet services" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("heading", {
      name: "Free gift wrap with an eligible purchase",
    }),
  ).toHaveCount(0);
  await page.getByRole("radio", { name: "For Pets" }).press("ArrowRight");
  await expect(page.getByRole("radio", { name: "For People" })).toBeChecked();
  await expect(page).toHaveURL(/channel=rave$/);
  await expect(page.getByText("$5 off one festival tote")).toBeVisible();
  await expect(
    page.getByText("Free gift wrap with an eligible purchase"),
  ).toBeVisible();
  await expect(page.getByText(benefit)).toHaveCount(0);
  await page.goto("/marketplace");
  await expect(page.getByRole("radio", { name: "For People" })).toBeChecked();
  expect(calls.requests.at(-1)?.p_channel).toBe("rave");
});

test("ACC-U0-02 and ACC-U2-05: loading, error, retry, and side-specific empty state", async ({
  page,
}) => {
  let release!: () => void;
  const delay = new Promise<void>((resolve) => {
    release = resolve;
  });
  const options = { delay, initialFailure: true, empty: true };
  const mock = await install(page, options);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/marketplace?channel=rave");
  await expect(
    page.getByRole("status").filter({ hasText: "Loading current offers" }),
  ).toBeVisible();
  expect(
    await page
      .locator(".loadingStateSpinner")
      .evaluate((node) => getComputedStyle(node).animationDuration),
  ).toBe("0s");
  release();
  await expect(page.getByRole("alert")).toContainText(
    "We couldn’t load current offers",
  );
  options.initialFailure = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(
    page.getByRole("heading", { name: "No current offers for people" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "List your business" }),
  ).toHaveAttribute("href", "/register?type=rave_vendor");
  expect(mock.reads()).toBeGreaterThanOrEqual(2);
});

test("ACC-U2-06..08: sign in, return, copy the code once, and keep it out of navigation", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: APP_ORIGIN,
  });
  const mock = await install(page);
  await page.goto("/offers/" + petId);
  await expect(
    page.getByRole("heading", { level: 1, name: benefit }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Terms" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "How it works" }),
  ).toBeVisible();
  await expect(page.getByText(/Certified Shelter Pet/)).toHaveCount(0);
  await page.getByRole("button", { name: "Get my code" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Foffers%2F/);
  expect(mock.claims()).toBe(0);
  await login(page);
  await expect(page).toHaveURL(new RegExp("/offers/" + petId + "$"));
  expect(mock.logins()).toBe(1);
  await page.getByRole("button", { name: "Get my code" }).click();
  await expect(
    page.getByRole("heading", { name: "Your private code" }),
  ).toBeFocused();
  await expect(
    page.getByText("This code is shown once.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Copy code" }).click();
  await expect(page.getByText("Code copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  expect(await page.title()).not.toContain(code);
  expect(page.url()).not.toContain(code);
  expect(mock.claims()).toBe(1);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: benefit, level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(code)).toHaveCount(0);
});

test("NEG-U2-01: unsafe return values land on the local dashboard", async ({
  page,
}) => {
  await install(page);
  await page.goto(
    "/login?next=" + encodeURIComponent("//example.invalid/offers/123"),
  );
  await login(page);
  await expect(page).toHaveURL(/\/dashboard$/);
});

for (const [backend, expected] of [
  ["Per-user claim limit reached", "You’ve reached the claim limit"],
  ["Offer is not claimable", "This offer can no longer be claimed"],
  [
    "Public programs and community resources are accessed through their official source",
    "Visit the official source",
  ],
]) {
  test("ACC-U2-09: " + backend, async ({ page }) => {
    await install(page, { claimError: backend });
    await page.goto("/login?next=" + encodeURIComponent("/offers/" + petId));
    await login(page);
    await page.getByRole("button", { name: "Get my code" }).click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText(expected);
    await expect(alert).toBeFocused();
    await expect(
      page.getByRole("button", { name: "Get my code" }),
    ).toBeEnabled();
  });
}

test("REG: event embed, legacy links, and persisted cover image use the existing projection", async ({
  page,
}) => {
  const mock = await install(page, { photo: true });
  await page.goto("/events/" + eventId);
  await expect(
    page.getByRole("heading", { name: "Offers for this event" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /See all in Marketplace/ }).click();
  await expect(page).toHaveURL(
    new RegExp("/marketplace\\?event=" + eventId + "$"),
  );
  await expect(
    page.getByText("Showing offers for this event only."),
  ).toBeVisible();
  await expect(page.locator(".offerCard .marketOfferPhoto")).toHaveAttribute(
    "src",
    MOCK_ORIGIN + "/storage/v1/object/public/event-offer-media/" + imagePath,
  );
  await page.getByRole("link", { name: benefit }).click();
  await expect(page.locator(".marketOfferPhoto")).toHaveAttribute(
    "src",
    new RegExp(imagePath + "$"),
  );
  await page.goto("/marketplace?event=" + eventId + "&channel=pet");
  await expect(page.getByRole("heading", { name: benefit })).toBeVisible();
  expect(mock.requests.at(-1)).toMatchObject({
    p_event_id: eventId,
    p_channel: "pet",
  });
  await page.getByRole("button", { name: "Clear event filter" }).click();
  await expect(page).toHaveURL(/\/marketplace\?channel=pet$/);
});

test("REG: older projection signatures retain their fallback notice", async ({
  page,
}) => {
  await install(page, { legacy: true });
  await page.goto("/marketplace?event=" + eventId + "&channel=pet");
  await expect(
    page.getByText("Event filtering is unavailable. Showing current offers."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: benefit })).toBeVisible();
});

for (const width of [320, 390, 768, 1024, 1280, 1440]) {
  test(
    "RESP/A11Y: Marketplace and offer detail at " + width,
    async ({ page }, info) => {
      await install(page);
      await page.setViewportSize({ width, height: width < 600 ? 844 : 1024 });
      for (const route of ["/marketplace?channel=pet", "/offers/" + petId]) {
        await page.goto(route);
        const details = route.startsWith("/offers/");
        if (details)
          await expect(
            page.getByRole("heading", { name: benefit }),
          ).toBeVisible();
        else
          await expect(
            page.getByRole("heading", { name: "Partner offers" }),
          ).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        const controls = page.locator(
          ".marketJ1 button, .marketJ1 input[type=search], .marketChannel label span",
        );
        const invalid = await controls.evaluateAll((elements) =>
          elements
            .filter((element) => {
              const box = element.getBoundingClientRect();
              return (
                box.height > 0 &&
                (box.height < 44 ||
                  box.width < 44 ||
                  (element instanceof HTMLInputElement &&
                    parseFloat(getComputedStyle(element).fontSize) < 16))
              );
            })
            .map((element) => element.textContent),
        );
        expect(invalid).toEqual([]);
        if (width === 390 && !details) {
          const contrast = await page.locator(".marketJ1").evaluate((root) => {
            const styles = getComputedStyle(root);
            function luminance(token: string) {
              const value = styles.getPropertyValue("--" + token).trim();
              if (!/^#[0-9a-f]{6}$/i.test(value))
                throw new Error(token + " must resolve to a hex color");
              const [red, green, blue] = [1, 3, 5].map((start) => {
                const channel =
                  parseInt(value.slice(start, start + 2), 16) / 255;
                return channel <= 0.04045
                  ? channel / 12.92
                  : ((channel + 0.055) / 1.055) ** 2.4;
              });
              return red * 0.2126 + green * 0.7152 + blue * 0.0722;
            }

            return (
              [
                ["accent-pets", "market-paper", 4.5],
                ["accent-people", "market-paper", 4.5],
                ["accent-business", "market-paper", 4.5],
                ["market-ink", "market-paper", 4.5],
                ["market-muted", "market-paper", 4.5],
                ["market-muted", "market-tint", 4.5],
                ["market-focus", "market-paper", 3],
                ["market-focus", "market-tint", 3],
                ["market-control-line", "market-paper", 3],
              ] as const
            ).map(([foreground, background, minimum]) => {
              const a = luminance(foreground);
              const b = luminance(background);
              return {
                foreground,
                background,
                minimum,
                ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
              };
            });
          });
          for (const { foreground, background, minimum, ratio } of contrast) {
            expect(
              ratio,
              foreground + " against " + background,
            ).toBeGreaterThanOrEqual(minimum);
          }
        }
        if ([390, 1280].includes(width)) {
          const results = await new AxeBuilder({ page }).analyze();
          expect(
            results.violations.filter(
              ({ impact }) => impact === "serious" || impact === "critical",
            ),
          ).toEqual([]);
        }
        if ([390, 768, 1280].includes(width)) {
          await page.screenshot({
            path: info.outputPath(
              (details ? "offer" : "marketplace") + "-" + width + ".png",
            ),
            fullPage: true,
          });
        }
      }
    },
  );
}
