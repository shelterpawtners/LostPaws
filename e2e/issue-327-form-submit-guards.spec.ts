import { expect, test, type Page, type Route } from "@playwright/test";
import {
  APP_ORIGIN,
  assertIsolatedEnvironment,
  MOCK_KEY,
  MOCK_ORIGIN,
} from "./helpers/intercepted-backend";

// Issue #327: two client-side form defects. Both depend only on response
// timing, so every backend call is intercepted and held or answered here --
// nothing reaches a database. Runs only under e2e/intercepted.config.ts, which
// starts its own app server pointed at the mock backend.

const userId = "00000000-0000-4000-8000-000000000327";
const orgId = "10000000-0000-4000-8000-000000000327";
const offerId = "20000000-0000-4000-8000-000000000327";
const petId = "30000000-0000-4000-8000-000000000327";

async function json(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  });
}

type Handler = (route: Route, path: string, method: string) => Promise<boolean>;

/** Reads the flows make that need no particular data. */
const emptyReads = new Set(
  [
    "adoption_verification_requests",
    "events",
    "offers",
    "organization_partner_profiles",
    "pet_identifiers",
    "pet_media",
    "profiles",
  ].map((table) => `/rest/v1/${table}`),
);

/** Requests refused during the current test. */
let blocked: string[] = [];

/** Installed before any navigation: only the isolated app is let through, and
 * everything else is refused unless a mock below answers it. */
async function blockEverythingElse(page: Page) {
  const context = page.context();
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === APP_ORIGIN) return route.continue();
    // The stylesheet's font host is not a backend; abort it without failing.
    if (!/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname))
      blocked.push(`${route.request().method()} ${url.origin}${url.pathname}`);
    return route.abort("blockedbyclient");
  });
  await context.routeWebSocket(
    (url) => url.host !== new URL(APP_ORIGIN).host,
    (socket) => {
      blocked.push(`WEBSOCKET ${new URL(socket.url()).origin}`);
      void socket.close();
    },
  );
}

async function mockBackend(page: Page, handler: Handler) {
  const user = {
    id: userId,
    aud: "authenticated",
    role: "authenticated",
    email: "issue-327@example.invalid",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
  const session = {
    access_token: "mock-access-token",
    refresh_token: "mock-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  };
  const storageKey = `sb-${new URL(MOCK_ORIGIN).hostname.split(".")[0]}-auth-token`;
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [storageKey, JSON.stringify(session)],
  );
  await page.context().route(`${MOCK_ORIGIN}/**`, async (route) => {
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname;
    if (method === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "*",
        },
      });
    if (await handler(route, path, method)) return;
    if (method === "GET" && path === "/auth/v1/user") return json(route, user);
    if (method === "GET" && emptyReads.has(path)) return json(route, []);
    blocked.push(`${method} ${MOCK_ORIGIN}${path}`);
    return route.abort("blockedbyclient");
  });
}

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
}

/** The default config may use a hosted or already running app, so skip there. */
function requireInterceptedConfig() {
  test.skip(
    !test.info().config.metadata.interceptedBackend,
    "Run with: npx playwright test -c e2e/intercepted.config.ts",
  );
}

test.describe("Issue #327 form submit guards", () => {
  test.beforeEach(requireInterceptedConfig);

  test.beforeEach(async ({ page, baseURL }) => {
    expect(baseURL).toBe(APP_ORIGIN);
    blocked = [];
    await blockEverythingElse(page);
  });

  test.afterEach(() => {
    expect(blocked, "unexpected requests were attempted").toEqual([]);
  });

  for (const [first, second] of [
    ["Save & publish", "Save & publish"],
    ["Save draft", "Save & publish"],
  ]) {
    test(`Quick Offer creates once for ${first} then ${second}`, async ({
      page,
    }) => {
      const create = gate();
      const publish = gate();
      let creates = 0;
      let publishes = 0;
      await mockBackend(page, async (route, path) => {
        if (path.endsWith("/organization_memberships")) {
          await json(route, [
            { organizations: { id: orgId, public_name: "Mock Vendor" } },
          ]);
        } else if (path.endsWith("/rpc/create_partner_offer")) {
          creates += 1;
          await create.opened;
          await json(route, offerId);
        } else if (path.endsWith("/rpc/set_partner_offer_state")) {
          publishes += 1;
          await publish.opened;
          await json(route, "published");
        } else return false;
        return true;
      });

      await page.goto("/partner/offers");
      await page.getByLabel("Title").fill("Mock offer");
      await page.getByLabel("Deal / description").fill("Ten percent off.");

      // Two clicks in one task: no re-render can disable the buttons between
      // them, which is the double-tap case.
      await page.evaluate(
        (labels) => {
          const buttons = [...document.querySelectorAll("button")];
          for (const label of labels)
            buttons.find((b) => b.textContent === label)!.click();
        },
        [first, second],
      );

      const saveAndPublish = page.getByRole("button", {
        name: "Save & publish",
      });
      const saveDraft = page.getByRole("button", { name: "Save draft" });
      await expect(saveAndPublish).toBeDisabled();
      await expect(saveDraft).toBeDisabled();
      create.open();

      if (first === "Save & publish") {
        // The guard must still hold between create and publish.
        await expect.poll(() => publishes).toBe(1);
        await expect(saveAndPublish).toBeDisabled();
        await expect(
          page.getByRole("button", { name: "New offer" }),
        ).toBeDisabled();
      }
      publish.open();

      await expect(saveAndPublish).toBeEnabled();
      await expect(saveDraft).toBeEnabled();
      expect(creates).toBe(1);
      expect(publishes).toBe(first === "Save & publish" ? 1 : 0);
    });
  }

  test("Quick Offer can be retried after a failed create", async ({ page }) => {
    let creates = 0;
    await mockBackend(page, async (route, path) => {
      if (path.endsWith("/organization_memberships")) {
        await json(route, [
          { organizations: { id: orgId, public_name: "Mock Vendor" } },
        ]);
      } else if (path.endsWith("/rpc/create_partner_offer")) {
        creates += 1;
        await json(route, { message: "Mock create failure" }, 400);
      } else return false;
      return true;
    });

    await page.goto("/partner/offers");
    await page.getByLabel("Title").fill("Mock offer");
    const saveDraft = page.getByRole("button", { name: "Save draft" });
    await saveDraft.click();
    await expect(page.getByRole("status")).toContainText("Mock create failure");
    await expect(saveDraft).toBeEnabled();
    await saveDraft.click();
    await expect.poll(() => creates).toBe(2);
  });

  test("Passport microchip save clears the form and reports success", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await mockBackend(page, async (route, path, method) => {
      if (path.endsWith("/guardianships")) {
        const row = {
          relationship: "primary",
          pets: {
            id: petId,
            name: "Mock Pet",
            species: "dog",
            breed: null,
            birth_date: null,
            altered_status: "unknown",
            adopted_self_reported: false,
            weight_minor: null,
            weight_unit: null,
          },
        };
        const single = route
          .request()
          .headers()
          ["accept"]?.includes("vnd.pgrst.object");
        await json(route, single ? row : [row]);
      } else if (path.endsWith("/pet_identifiers") && method === "POST") {
        await json(
          route,
          {
            id: "40000000-0000-4000-8000-000000000327",
            identifier_value: "985000000000327",
            issuer_manufacturer: "Mock Issuer",
            verification_status: "unverified",
            created_at: "2026-01-01T00:00:00Z",
          },
          201,
        );
      } else return false;
      return true;
    });

    await page.goto(`/pets/${petId}`);
    const number = page.locator('input[name="identifier_value"]');
    const issuer = page.locator('input[name="issuer_manufacturer"]');
    await page.locator("details", { has: number }).locator("summary").click();
    await number.fill("985000000000327");
    await issuer.fill("Mock Issuer");
    await page.getByRole("button", { name: "Save microchip number" }).click();

    await expect(page.getByText("Microchip number saved.")).toBeVisible();
    await expect(number).toHaveValue("");
    await expect(issuer).toHaveValue("");
    expect(errors).toEqual([]);
  });
});

test.describe("Issue #327 isolation checks", () => {
  test.beforeEach(requireInterceptedConfig);

  test("unsafe configuration is refused", () => {
    expect(() => assertIsolatedEnvironment({})).not.toThrow();
    expect(() =>
      assertIsolatedEnvironment({
        PLAYWRIGHT_SUPABASE_URL: MOCK_ORIGIN,
        PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY: MOCK_KEY,
      }),
    ).not.toThrow();
    for (const [name, value] of [
      ["PLAYWRIGHT_BASE_URL", "https://hosted.example.invalid"],
      ["PLAYWRIGHT_BASE_URL", "http://127.0.0.1:5173"],
      ["PLAYWRIGHT_SKIP_WEBSERVER", "1"],
      ["PLAYWRIGHT_HOSTED_QA", "true"],
      ["PW_TEST_REUSE_CONTEXT", "1"],
      ["PW_TEST_CONNECT_WS_ENDPOINT", "ws://remote.example.invalid"],
      ["PLAYWRIGHT_SUPABASE_URL", "https://project.example.invalid"],
      ["VITE_SUPABASE_URL", "http://127.0.0.1:54321"],
      ["PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY", "other-key"],
      ["VITE_SUPABASE_PUBLISHABLE_KEY", "other-key"],
    ])
      expect(() => assertIsolatedEnvironment({ [name]: value })).toThrow(name);
  });

  test("unexpected backend requests are blocked", async ({ page }) => {
    blocked = [];
    await blockEverythingElse(page);
    await mockBackend(page, async () => false);
    await page.goto("/robots.txt");

    const targets = [
      "https://hosted.example.invalid/rest/v1/offers",
      "http://127.0.0.1:54321/rest/v1/offers",
      `${MOCK_ORIGIN}/rest/v1/unlisted_table`,
      `${MOCK_ORIGIN}/rest/v1/rpc/unlisted_function`,
    ];
    const outcomes = await page.evaluate(
      (urls) =>
        Promise.all(
          urls.map((url) =>
            fetch(url, { method: "POST" }).then(
              () => "reached",
              () => "blocked",
            ),
          ),
        ),
      targets,
    );

    expect(outcomes).toEqual(targets.map(() => "blocked"));
    expect(blocked.sort()).toEqual(targets.map((url) => `POST ${url}`).sort());
  });
});
