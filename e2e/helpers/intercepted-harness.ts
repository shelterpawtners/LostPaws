import { test, type Page, type Route } from "@playwright/test";
import { APP_ORIGIN, MOCK_ORIGIN } from "./intercepted-backend";

// Shared browser harness for specs that run under e2e/intercepted.config.ts:
// every backend call is answered or refused in the browser.

export const userId = "00000000-0000-4000-8000-000000000327";

export async function json(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  });
}

export type Handler = (
  route: Route,
  path: string,
  method: string,
) => Promise<boolean>;

/** Reads the flows make that need no particular data. */
const emptyReads = new Set(
  [
    "adoption_verification_requests",
    "events",
    "guardian_private_details",
    "offers",
    "organization_partner_profiles",
    "pet_adoption_records",
    "pet_identifiers",
    "pet_media",
    "profiles",
    "shelter_confirmation_reviews",
    "store_requests",
    "support_tickets",
  ].map((table) => `/rest/v1/${table}`),
);

/** The address of a shop that has confirmed it; a spec can answer otherwise. */
export const shopLocation = {
  id: "50000000-0000-4000-8000-000000000607",
  location_type: "physical",
  street_address_1: "215 S Main St",
  street_address_2: null,
  city: "Royal Oak",
  state_province: "MI",
  postal_code: "48067",
  is_primary: true,
  address_confirmed_at: "2026-12-31T12:00:00Z",
};

/** Requests refused during the current test. */
export let blocked: string[] = [];
export function resetBlocked() {
  blocked = [];
}

/** Installed before any navigation: only the isolated app is let through, and
 * everything else is refused unless a mock below answers it. */
export async function blockEverythingElse(page: Page) {
  const context = page.context();
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === APP_ORIGIN) return route.continue();
    // Every page asks whether the pet directory is open (issue 862).
    if (
      url.pathname === "/rest/v1/rpc/pet_directory_open" ||
      url.pathname === "/rest/v1/rpc/direct_offers_open"
    )
      return json(route, false);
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

export async function mockBackend(
  page: Page,
  handler: Handler,
  { mockPasswordSignIn = false } = {},
) {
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
  if (!mockPasswordSignIn) {
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [storageKey, JSON.stringify(session)],
    );
  }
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
    if (
      mockPasswordSignIn &&
      method === "POST" &&
      path === "/auth/v1/token" &&
      new URL(route.request().url()).searchParams.get("grant_type") ===
        "password"
    ) {
      return json(route, session);
    }
    if (method === "GET" && path === "/auth/v1/user") return json(route, user);
    if (method === "GET" && path === "/rest/v1/user_roles") {
      const query = new URL(route.request().url()).searchParams;
      if (
        query.get("select") === "role_code" &&
        query.get("user_id") === `eq.${userId}` &&
        query.get("revoked_at") === "is.null"
      )
        return json(route, []);
    }
    // Opening an offer notes the first view for the sign-ups list (issue 607).
    if (method === "POST" && path === "/rest/v1/rpc/record_offer_open")
      return route.fulfill({ status: 204 });
    // The pet directory is switched off (issue 862).
    if (
      method === "POST" &&
      (path === "/rest/v1/rpc/pet_directory_open" ||
        path === "/rest/v1/rpc/direct_offers_open")
    )
      return json(route, false);
    // A pet page lists its returns and rehoming requests (issue 607).
    if (method === "POST" && path === "/rest/v1/rpc/list_pet_moves")
      return json(route, []);
    if (method === "POST" && path === "/rest/v1/rpc/offer_claim_details")
      return json(route, []);
    // Organization dashboards read pending access requests (issue 252).
    if (
      method === "POST" &&
      (path === "/rest/v1/rpc/organization_access_request_queue" ||
        path === "/rest/v1/rpc/claim_review_queue")
    )
      return json(route, []);
    // Business terms, held offers and the platform lists (issue 607).
    if (
      method === "POST" &&
      [
        "business_terms_status",
        "organization_offer_holds",
        "offer_reward_rule_notices",
        "my_paused_claims",
        "check_offer_wording",
        "platform_organizations",
        "platform_held_offers",
        "platform_adoption_review_names",
        "platform_adoption_proof",
        "my_adoption_paper",
        "platform_adoption_confirmations",
        "claim_review_queue",
      ].some((name) => path === `/rest/v1/rpc/${name}`)
    )
      return json(route, []);
    // The counter page lists recent redemptions for those who may reverse them.
    if (method === "POST" && path === "/rest/v1/rpc/business_redemptions")
      return json(route, []);
    // Manage offers and the counter page read use counts and claimed offers.
    if (
      method === "POST" &&
      (path === "/rest/v1/rpc/business_offer_counts" ||
        path === "/rest/v1/rpc/business_offer_claims")
    )
      return json(route, []);
    // The administration page counts each month's redemptions (issue 607).
    if (method === "POST" && path === "/rest/v1/rpc/monthly_redemption_report")
      return json(route, []);
    if (method === "POST" && path === "/rest/v1/rpc/pawsport_offer_history")
      return json(route, []);
    if (method === "POST" && path === "/rest/v1/rpc/pawsport_offer_summary")
      return json(route, [
        {
          open_claims: 0,
          redeemed: 0,
          expired: 0,
          household_redeemed: 0,
          pet_redeemed: 0,
        },
      ]);
    // Offer cards read which profiles are published to link business names.
    if (method === "POST" && path === "/rest/v1/rpc/public_partner_directory")
      return json(route, []);
    // Offers and claims read where the shop is (issue 607).
    if (method === "POST" && path === "/rest/v1/rpc/offer_shop_addresses")
      return json(route, []);
    if (method === "POST" && path === "/rest/v1/rpc/offer_standard_prices")
      return json(route, []);
    if (method === "POST" && path === "/rest/v1/rpc/public_community_programs")
      return json(route, []);
    // Community pages also list offers from businesses in their city (#845).
    if (method === "POST" && path === "/rest/v1/rpc/public_city_offer_ids")
      return json(route, []);
    // Community pages look up their local shelter in the directory.
    if (method === "POST" && path === "/rest/v1/rpc/public_directory_listings")
      return json(route, []);
    // A listing page reads its adopt, help and follow sections (LP-1).
    if (
      method === "POST" &&
      (path === "/rest/v1/rpc/public_directory_listing_profile" ||
        path === "/rest/v1/rpc/public_directory_listing_page")
    )
      return json(route, []);
    if (method === "GET" && path === "/rest/v1/organization_locations")
      return json(route, [shopLocation]);
    if (method === "GET" && emptyReads.has(path)) return json(route, []);
    blocked.push(`${method} ${MOCK_ORIGIN}${path}`);
    return route.abort("blockedbyclient");
  });
}

/** The default config may use a hosted or already running app, so skip there. */
export function requireInterceptedConfig() {
  test.skip(
    !test.info().config.metadata.interceptedBackend,
    "Run with: npx playwright test -c e2e/intercepted.config.ts",
  );
}
