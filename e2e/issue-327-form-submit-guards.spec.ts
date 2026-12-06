import { expect, test } from "@playwright/test";
import {
  APP_ORIGIN,
  assertIsolatedEnvironment,
  MOCK_KEY,
  MOCK_ORIGIN,
} from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// Issue #327 Passport and isolation cases. The structured builder covers
// offer submission and retry in structured-offer.spec.ts.

const petId = "30000000-0000-4000-8000-000000000327";

test.describe("Issue #327 form submit guards", () => {
  test.beforeEach(requireInterceptedConfig);

  test.beforeEach(async ({ page, baseURL }) => {
    expect(baseURL).toBe(APP_ORIGIN);
    resetBlocked();
    await blockEverythingElse(page);
  });

  test.afterEach(() => {
    expect(blocked, "unexpected requests were attempted").toEqual([]);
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
    resetBlocked();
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
