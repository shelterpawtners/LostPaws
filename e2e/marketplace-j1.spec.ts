import type { PublicStructuredOffer } from "../src/lib/marketplace-offers";
import type {
  ClaimStructuredArgs,
  StructuredClaim,
} from "../src/lib/structured-claim";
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

const programId = "f5fa0000-0000-4000-8000-000000000004";
const eventId = "f5fa0000-0000-4000-8000-000000000005";
const demoId = "f5fa0000-0000-4000-8000-000000000006";
const structuredPetId = "f5fa0000-0000-4000-8000-000000000020";
const structuredPeopleId = "f5fa0000-0000-4000-8000-000000000021";
const structuredAllId = "f5fa0000-0000-4000-8000-000000000022";
const structuredTitle = "Weekend wash savings";
const structuredTerms = "Available at participating locations on weekends.";
const structuredRows = [
  {
    offer_id: structuredPetId,
    offer_version_id: structuredPetId,
    business_name: "Juniper Wash Co.",
    market_side: "pets",
    title: structuredTitle,
    summary: "Savings on selected grooming services",
    terms: structuredTerms,
    redemption_instructions: "Show eligibility at the counter.",
    applicability: ["all_organization_locations"],
    starts_at: "2026-01-01T12:00:00Z",
    ends_at: "2098-12-01T12:00:00Z",
    published_at: "2026-01-01T12:00:00Z",
    scope_kind: "group",
    scope_group_name: "Weekend grooming",
    scope_item_names: [],
    reward_form: "greater_value",
    standard_benefit: {
      kind: "amount_off",
      amount_minor: 525,
      currency_code: "USD",
    },
    certified_benefit: {
      kind: "amount_off",
      amount_minor: 1075,
      currency_code: "USD",
    },
  },
  {
    offer_id: structuredPeopleId,
    offer_version_id: structuredPeopleId,
    business_name: "Festival Gear",
    market_side: "people",
    title: "Festival earplugs",
    summary: "Earplugs at the festival booth",
    terms: "One per customer while supplies last.",
    applicability: ["national"],
    published_at: "2026-02-01T12:00:00Z",
    scope_kind: "items",
    scope_group_name: null,
    scope_item_names: ["Reusable earplugs", "Travel case"],
    reward_form: "certified_only",
    standard_benefit: null,
    certified_benefit: {
      kind: "free_item",
      reward_quantity: 1,
      free_item_label: "Travel case",
    },
  },
  {
    offer_id: structuredAllId,
    offer_version_id: structuredAllId,
    business_name: "Festival Gear",
    market_side: "people",
    title: "Festival Gear discount",
    summary: "Savings across the range",
    terms: "At checkout.",
    applicability: ["online"],
    published_at: "2026-03-01T12:00:00Z",
    scope_kind: "all",
    scope_group_name: null,
    scope_item_names: [],
    reward_form: "greater_value",
    standard_benefit: { kind: "percent_off", percent_bps: 1000 },
    certified_benefit: { kind: "percent_off", percent_bps: 1500 },
  },
];
const imagePath = "synthetic/offer-cover.png";
const code = "J1-SYNTHETIC-ONLY";
const benefit = "20% off a self-service pet wash";
const endDate = "2098-06-30T23:30:00Z";
const detailedTerms =
  "Show your code at the register before ordering. Applies to one item per visit during regular trading hours while stock lasts.";
const productPhoto = readFileSync(
  new URL(
    "../public/Store/Stickers/Kitties In the Jungle Sticker.jpg",
    import.meta.url,
  ),
);
const brokenId = "f5fa0000-0000-4000-8000-000000000008";

// Example art only: fictional businesses, and a credited placeholder photo
// (public/images/placeholder/CREDITS.md).
const exampleLogo = (width: number, label: string, fill: string) => ({
  type: "image/svg+xml",
  body: Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="100" viewBox="0 0 ${width} 100"><rect width="${width}" height="100" rx="16" fill="${fill}"/><text x="${width / 2}" y="62" font-family="sans-serif" font-size="34" font-weight="700" text-anchor="middle" fill="white">${label}</text></svg>`,
  ),
});
const sampleArt: Record<string, { type: string; body: Buffer }> = {
  "wide-logo.svg": exampleLogo(380, "EXAMPLE WASH", "navy"),
  "square-logo.svg": exampleLogo(100, "EX", "darkslateblue"),
  "photo.webp": {
    type: "image/webp",
    body: readFileSync(
      new URL("../public/images/placeholder/petbiz-hero.webp", import.meta.url),
    ),
  },
};
const mediaCases: Record<string, Partial<PublicStructuredOffer>> = {
  [petId]: {
    business_name: "Juniper Wash Co. (sample)",
    business_logo_path: "synthetic/wide-logo.svg",
    image_path: "synthetic/photo.webp",
  },
  [peopleId]: {
    business_name: "Sample Festival Gear",
    business_logo_path: "synthetic/square-logo.svg",
  },
  [programId]: {
    business_name:
      "Example Neighborhood Pet Supplies and Community Feed Cooperative (sample)",
    title:
      "Certified adoption welcome kit with a starter bag, bowl and leash for your newly adopted companion",
    terms: detailedTerms,
  },
  [brokenId]: {
    business_name: "Sample Broken Media Shop",
    title: "Offer whose images cannot load",
    business_logo_path: "synthetic/missing-logo.png",
    image_path: "synthetic/missing-photo.jpg",
  },
};
const evidence = process.env.EVIDENCE_DIR;
const evidencePrefix = process.env.EVIDENCE_PREFIX ?? "after";

const intentKey = "sp-pending-offer-sign-in";
const offerPath = "/offers/structured/" + petId;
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

function offer(
  id: string,
  overrides: Partial<PublicStructuredOffer> = {},
): PublicStructuredOffer {
  return {
    offer_id: id,
    organization_id: "f5fa0000-0000-4000-8000-000000000007",
    business_name: "Juniper Wash Co. (sample)",
    offer_version_id: id,
    version_number: 1,
    market_side: "pets",
    title: benefit,
    summary: "Juniper pet wash",
    details: null,
    terms: "Valid for one wash during regular business hours.",
    redemption_instructions: "Show your code at the counter.",
    applicability: ["all_organization_locations"],
    starts_at: null,
    ends_at: null,
    disclosure: null,
    destination_url: null,
    event_id: null,
    event_title: null,
    image_path: null,
    published_at: "2026-02-01T12:00:00Z",
    scope_kind: "all",
    scope_group_name: null,
    scope_item_names: [],
    reward_form: "greater_value",
    per_guardian_limit: null,
    per_pet_limit: null,
    availability_limit: null,
    standard_benefit: { kind: "percent_off", percent_bps: 2000 },
    certified_benefit: { kind: "percent_off", percent_bps: 4000 },
    ...overrides,
  };
}
const publicOffers = [
  offer(petId),
  offer(peopleId, {
    title: "$5 off one festival tote",
    summary: "Festival tote",
    business_name: "Sample Festival Gear",
    market_side: "people",
  }),
  offer(programId, {
    title: "Certified adoption welcome kit",
    summary: "A welcome kit for eligible adopters",
    business_name: "Example Pet Supplies",
    market_side: "pets",
    reward_form: "certified_only",
    standard_benefit: null,
    certified_benefit: {
      kind: "free_item",
      reward_quantity: 1,
      free_item_label: "Welcome kit",
    },
  }),
];
type Options = {
  initialFailure?: boolean;
  delay?: Promise<void>;
  empty?: boolean;
  claimError?: string;
  openClaim?: boolean;
  historyDown?: boolean;
  photo?: boolean;
  media?: boolean;
  eventOffer?: boolean;
  claimPet?: string;
  oauth?: "success" | "cancel" | "expired" | "recovery" | "back";
  sessionDelay?: Promise<void>;
  claimDelay?: Promise<void>;
  structured?: boolean;
  structuredFailure?: boolean;
};

async function install(page: Page, options: Options = {}) {
  let reads = 0;
  let claims = 0;
  let logins = 0;
  let authorizations = 0;
  const claimPet = options.claimPet ?? "f5fa0000-0000-4000-8000-000000000041";
  const requests: Record<string, unknown>[] = [];
  const structuredRequests: {
    args: Record<string, unknown>;
    offerFilter: string | null;
  }[] = [];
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
    // The pet directory and direct offers are switched off (issue 862).
    if (/\/rpc\/(pet_directory|direct_offers)_open$/.test(path))
      return json(route, false);
    if (path.endsWith("/rpc/public_structured_offers")) {
      const args = req.postDataJSON();
      const offerFilter = new URL(req.url()).searchParams.get("offer_id");
      structuredRequests.push({ args, offerFilter });
      requests.push(args);
      reads++;
      await options.delay;
      if (options.structuredFailure || options.initialFailure)
        return json(
          route,
          { message: "Fixture server unavailable", code: "57014" },
          503,
        );
      const rows = options.media
        ? [...publicOffers, offer(brokenId)]
        : options.structured
          ? structuredRows.map(({ offer_id, market_side, ...row }) =>
              offer(offer_id, {
                ...row,
                market_side: market_side === "pets" ? "pets" : "people",
              }),
            )
          : options.empty
            ? []
            : publicOffers;
      return json(
        route,
        rows
          .map((row) =>
            options.eventOffer && row.offer_id === petId
              ? { ...row, event_id: eventId, event_title: "Fixture event" }
              : row,
          )
          .filter(
            (row) =>
              (!args.p_market_side || row.market_side === args.p_market_side) &&
              (!args.p_organization_id ||
                row.organization_id === args.p_organization_id) &&
              (!args.p_event_id || row.event_id === args.p_event_id) &&
              (!offerFilter || offerFilter === "eq." + row.offer_id),
          )
          .map((row) => {
            if (options.media) return { ...row, ...mediaCases[row.offer_id] };
            if (!options.photo) return row;
            if (row.offer_id === petId)
              return { ...row, image_path: imagePath };
            if (row.offer_id === peopleId)
              return {
                ...row,
                title: "Kitties in the Jungle sticker",
                summary:
                  "Save $5 on a Kitties in the Jungle sticker at participating festival booths",
                terms: detailedTerms,
                details:
                  "Browse the sticker collection at participating booths.",
                ends_at: endDate,
                image_path: "synthetic/sticker.jpg",
              };
            return row;
          }),
      );
    }
    if (path.endsWith("/rpc/preview_offer_claim")) {
      const args = req.postDataJSON();
      return json(route, [
        {
          pet_id: null,
          offer_version_id: args.p_offer_id,
          tier: null,
          reason: "pet_required",
          benefit: null,
          claimable: false,
        },
        {
          pet_id: claimPet,
          offer_version_id: args.p_offer_id,
          tier: "standard",
          reason: "not_verified",
          benefit: { kind: "percent_off", percent_bps: 2000 },
          claimable: true,
        },
      ]);
    }
    if (path.endsWith("/rpc/claim_structured_offer")) {
      claims++;
      const expected: ClaimStructuredArgs = {
        p_offer_id: petId,
        p_pet_id: claimPet,
        p_item_id: null,
        p_expected_offer_version_id: petId,
        p_expected_tier: "standard",
      };
      expect(req.postDataJSON()).toEqual(expected);
      await options.claimDelay;
      const claim: StructuredClaim = {
        claim_id: "f5fa0000-0000-4000-8000-000000000030",
        redeem_code: code,
        expires_at: "2099-01-01T00:00:00Z",
        tier_applied: "standard",
        benefit: { kind: "percent_off", percent_bps: 2000 },
      };
      return options.claimError
        ? json(route, { message: options.claimError }, 400)
        : json(route, [claim]);
    }
    if (path === "/rest/v1/rpc/record_offer_open")
      return route.fulfill({ status: 204 });
    if (path === "/rest/v1/guardianships")
      return json(route, [
        {
          relationship: "primary",
          pets: { id: claimPet, name: "Clover" },
        },
      ]);
    if (path === "/auth/v1/token") {
      logins++;
      const email = req.postDataJSON()?.email;
      if (email === "other@example.invalid") {
        return json(route, {
          ...session,
          access_token: "other-session",
          user: { ...user, email, id: "f5fa0000-0000-4000-8000-000000000010" },
        });
      }
      return json(route, session);
    }
    if (path === "/auth/v1/authorize" && options.oauth) {
      authorizations++;
      const success =
        "#access_token=j1-mock-access-token&refresh_token=j1-mock-refresh-token&expires_in=3600&token_type=bearer";
      const dest =
        options.oauth === "cancel"
          ? "/?error=access_denied"
          : options.oauth === "back"
            ? "/login?next=" + encodeURIComponent(offerPath)
            : options.oauth === "recovery"
              ? "/reset-password" + success + "&type=recovery"
              : "/" + success;
      return route.fulfill({
        status: 302,
        headers: { location: APP_ORIGIN + dest },
      });
    }
    if (path === "/auth/v1/user") {
      await options.sessionDelay;
      return json(route, user);
    }
    if (path === "/auth/v1/logout") return route.fulfill({ status: 204 });
    if (
      path === "/rest/v1/profiles" ||
      path === "/rest/v1/organization_memberships" ||
      path === "/rest/v1/guardianships" ||
      path === "/rest/v1/donation_intents" ||
      path === "/rest/v1/event_attendees" ||
      path === "/rest/v1/user_roles" ||
      path === "/rest/v1/participant_roles"
    )
      return json(route, []);
    if (path === "/rest/v1/events") {
      const event = {
        id: eventId,
        organization_id: null,
        title: "Sample event",
        status: "active",
        summary: "Fixture",
        audience: "pet",
        category: "Adoption Event",
        starts_at: "2098-01-01T00:00:00Z",
        published_at: "2026-01-01T00:00:00Z",
      };
      const query = new URL(req.url()).searchParams;
      return json(route, query.has("id") ? event : [event]);
    }
    if (path.endsWith("/rpc/pawsport_offer_history") && options.historyDown)
      return json(route, { message: "Synthetic history failure" }, 500);
    if (path.endsWith("/rpc/pawsport_offer_history"))
      return json(
        route,
        options.openClaim
          ? [
              {
                claim_id: "open-claim",
                offer_id: petId,
                display_state: "claimed",
                pet_name: "Juniper",
                available_until: "2098-06-30T12:00:00Z",
                benefit: { kind: "percent_off", percent_bps: 1000 },
              },
              {
                claim_id: "used-claim",
                offer_id: petId,
                display_state: "redeemed",
              },
              {
                claim_id: "other-offer",
                offer_id: peopleId,
                display_state: "claimed",
              },
            ]
          : [],
      );
    if (options.openClaim && path.endsWith("/rpc/guardian_claim_code")) {
      expect(req.postDataJSON()).toEqual({ p_claim_id: "open-claim" });
      return json(route, [
        {
          claim_id: "open-claim",
          redeem_code: "K7QF-9M2X",
          expires_at: "2098-06-30T12:00:00Z",
          tier_applied: "standard",
          pet_name: "Juniper",
          benefit: { kind: "percent_off", percent_bps: 1000 },
        },
      ]);
    }
    if (path.endsWith("/rpc/public_partner_directory")) return json(route, []);
    if (path.endsWith("/rpc/offer_shop_addresses")) return json(route, []);
    if (path.endsWith("/rpc/offer_standard_prices")) return json(route, []);
    if (path.endsWith("/rpc/event_attendance_count")) return json(route, 0);
    if (path.endsWith("/rpc/guardian_activity_feed")) return json(route, []);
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
    const art = sampleArt[path.split("/synthetic/")[1] ?? ""];
    if (art) return route.fulfill({ contentType: art.type, body: art.body });
    if (path.includes("/synthetic/missing"))
      return route.fulfill({ status: 404 });
    if (path.endsWith("/synthetic/sticker.jpg"))
      return route.fulfill({ contentType: "image/jpeg", body: productPhoto });
    blocked.push(req.method() + " " + path);
    return route.abort("blockedbyclient");
  });
  return {
    requests,
    structuredRequests,
    reads: () => reads,
    claims: () => claims,
    logins: () => logins,
    authorizations: () => authorizations,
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

for (const width of [390, 768, 1280]) {
  test(`published structured offers can be read by keyboard at ${width}px`, async ({
    page,
  }, info) => {
    const mock = await install(page, { structured: true, empty: true });
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/marketplace?channel=pet");

    const browse = page.locator(".marketBrowse");
    const card = browse.getByRole("article", { name: "" });
    const link = card.getByRole("link", { name: structuredTitle });
    await expect(card).toContainText("Juniper Wash Co.");
    await expect(card.getByText("Pets", { exact: true })).toBeVisible();
    await expect(card).toContainText("Weekend grooming");
    await expect(card).toContainText(structuredTerms);
    await expect(card.locator("time")).toHaveCount(2);

    await expect(card.getByText("$5.25 off")).toBeVisible();
    await expect(card.getByText("$10.75 off")).toBeVisible();
    const [standard, certified] = await card
      .locator("dl > div")
      .evaluateAll((tiers) =>
        tiers.map((tier) => ({
          x: tier.getBoundingClientRect().x,
          y: tier.getBoundingClientRect().y,
        })),
      );
    expect(standard.y).toBe(certified.y);
    expect(standard.x).toBeLessThan(certified.x);
    expect(mock.structuredRequests.at(-1)?.args).toEqual({
      p_organization_id: null,
      p_market_side: "pets",
    });
    expect(
      await page.evaluate(
        () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
    ).toBe(true);
    expect(
      (await new AxeBuilder({ page }).include(".marketBrowse").analyze())
        .violations,
    ).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`structured-cards-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });

    await browse.getByRole("button", { name: "Filters and sort" }).focus();
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/offers/structured/${structuredPetId}`);
    const detail = page.locator(".marketDetail");
    await expect(
      detail.getByRole("heading", { name: structuredTitle }),
    ).toBeVisible();
    await expect(detail).toContainText("verified shelter adoption");
    await expect(detail).toContainText(structuredTerms);
    await expect(
      detail.getByRole("button", { name: "Get my code" }),
    ).toBeVisible();
    expect(mock.structuredRequests.at(-1)?.offerFilter).toBe(
      `eq.${structuredPetId}`,
    );
    expect(mock.claims()).toBe(0);
    expect(
      (await new AxeBuilder({ page }).include(".marketDetail").analyze())
        .violations,
    ).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`structured-detail-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
  });
}

test("published offers use the People audience, search, newest sort and recoverable error state", async ({
  page,
}) => {
  const options = { structured: true, structuredFailure: true, empty: true };
  const mock = await install(page, options);
  await page.goto("/marketplace?channel=rave");
  await expect(page.getByRole("alert")).toContainText(
    "We couldn’t load current offers",
  );
  options.structuredFailure = false;
  await page.getByRole("button", { name: "Retry" }).click();

  const list = page.getByRole("region", { name: "Pawtner offers" });
  const exclusive = list
    .getByRole("article")
    .filter({ hasText: "Festival earplugs" });
  await expect(exclusive).toContainText("Certified shelter pets only");
  await expect(exclusive).toContainText("Reusable earplugs, Travel case");
  await expect(exclusive).toContainText("Get 1 free item (Travel case)");
  await expect(exclusive).not.toContainText("Standard benefit");
  await expect(list).toContainText("all products and services");
  await expect(list.getByText(structuredTitle)).toHaveCount(0);
  expect(mock.structuredRequests.at(-1)?.args.p_market_side).toBe("people");

  await page.getByRole("button", { name: "Filters and sort" }).click();
  await page.getByLabel("Sort by").selectOption("newest");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(list.getByRole("heading", { level: 3 })).toHaveText([
    "Festival Gear discount",
    "Festival earplugs",
  ]);
  await page
    .getByRole("searchbox", { name: "Search current offers" })
    .fill("travel case");
  await expect(list.getByRole("heading", { level: 3 })).toHaveText([
    "Festival earplugs",
  ]);
  await page
    .getByRole("searchbox", { name: "Search current offers" })
    .fill("no current match");
  await expect(
    page.getByRole("heading", { name: "No current offers match that search." }),
  ).toBeVisible();

  await page.goto(`/offers/structured/${demoId}`);
  await expect(
    page.getByRole("heading", { name: "Offer unavailable" }),
  ).toBeVisible();
});

test("certified-only offers explain eligibility and make no claim request", async ({
  page,
}) => {
  const mock = await install(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/marketplace?channel=pet");
  await expect(page.getByRole("heading", { name: benefit })).toBeInViewport();
  await page
    .getByRole("link", { name: "Certified adoption welcome kit" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Benefits and eligibility" }),
  ).toBeVisible();
  await expect(
    page.getByText("Certified shelter pets only", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in to check eligibility" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Get my code" })).toHaveCount(
    0,
  );
  expect(mock.claims()).toBe(0);
});

test("filter sheet keyboard, persisted audience, and search refinement", async ({
  page,
}) => {
  const mock = await install(page);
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
  const search = page.getByRole("searchbox");
  await search.fill("impossible to match");
  await expect(
    page.getByRole("heading", { name: "No current offers match that search." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("heading", { name: benefit })).toBeVisible();
  await page.getByRole("radio", { name: "For your pet" }).press("ArrowRight");
  await expect(
    page.getByRole("radio", { name: "For Human Guardians" }),
  ).toBeChecked();
  await expect(page).toHaveURL(/channel=rave$/);
  await expect(
    page.getByRole("heading", { name: "$5 off one festival tote" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: benefit })).toHaveCount(0);
  expect(mock.requests.at(-1)?.p_market_side).toBe("people");
  await page.getByText("All offers", { exact: true }).click();
  await expect(page.getByRole("heading", { name: benefit })).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole("radio", { name: "For Human Guardians" }),
  ).toBeChecked();
  await page.getByText("For your pet", { exact: true }).click();
  await page.getByText("For Human Guardians", { exact: true }).click();
  await page.goto("/marketplace");
  await expect(
    page.getByRole("radio", { name: "For Human Guardians" }),
  ).toBeChecked();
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
    page.getByRole("heading", {
      name: "No current offers for Human Guardians",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "List your business" }),
  ).toHaveAttribute("href", "/register?type=rave_vendor");
  expect(mock.reads()).toBeGreaterThanOrEqual(2);
});

test("ACC-U2-06..08: sign in, return, copy the code, and keep it out of navigation", async ({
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
    page.getByRole("heading", { name: "Benefits and eligibility" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Get my code" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Foffers%2F/);
  expect(mock.claims()).toBe(0);
  await login(page);
  await expect(page).toHaveURL(new RegExp(offerPath + "$"));
  expect(mock.logins()).toBe(1);
  await expect(
    page
      .getByRole("region", { name: "Claim this offer" })
      .getByText("Clover · Standard benefit 20% off", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Get my code" }).click();
  await expect(
    page.getByRole("heading", { name: "Your private code" }),
  ).toBeFocused();
  await expect(
    page.getByText("You can open this code again here any time", {
      exact: false,
    }),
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
  ["Per-pet claim limit reached", "This pet has reached the claim limit"],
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

for (const width of [390, 768, 1280]) {
  test(
    "event list and linked offers work by keyboard at " + width + "px",
    async ({ page }, info) => {
      await install(page, { eventOffer: true });
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/events");

      const event = page.getByRole("link", {
        name: "Sample event",
        exact: true,
      });
      await expect(event).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Sample event" }),
      ).toBeVisible();
      const events = page.locator(".evPage");
      expect(
        await events.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        (await new AxeBuilder({ page }).include(".evPage").analyze())
          .violations,
      ).toEqual([]);
      await event.press("Enter");

      await expect(
        page.getByRole("heading", { name: "Sample event", level: 1 }),
      ).toBeVisible();
      const offers = page.getByRole("region", {
        name: "Offers for this event",
      });
      const link = offers.getByRole("link", { name: benefit });
      await expect(link).toBeVisible();
      await expect(page.getByRole("main")).toContainText("Pet event");
      expect(
        await events.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        (await new AxeBuilder({ page }).include(".evPage").analyze())
          .violations,
      ).toEqual([]);
      await page.screenshot({
        path: info.outputPath("event-detail-" + width + ".png"),
        fullPage: true,
      });
      await link.press("Enter");
      await expect(
        page.getByRole("heading", { name: benefit, level: 1 }),
      ).toBeVisible();
    },
  );
}

test("event links filter structured offers and a converted offer keeps its old URL", async ({
  page,
}) => {
  const mock = await install(page, { photo: true, eventOffer: true });
  await page.goto("/events/" + eventId);
  await expect(
    page.getByRole("heading", { name: "Offers for this event" }),
  ).toBeVisible();
  const eventOffers = page.getByRole("region", {
    name: "Offers for this event",
  });
  await expect(eventOffers.getByRole("article")).toHaveCount(1);
  await expect(eventOffers.getByRole("link", { name: benefit })).toBeVisible();
  expect(mock.requests).toContainEqual(
    expect.objectContaining({ p_event_id: eventId }),
  );
  await page.getByRole("link", { name: /See all in Marketplace/ }).click();
  await expect(page).toHaveURL(
    new RegExp("/marketplace[?]event=" + eventId + "$"),
  );
  const card = page.getByRole("article").filter({ hasText: benefit });
  await expect(card.locator(".marketOfferPhoto")).toHaveAttribute(
    "src",
    MOCK_ORIGIN + "/storage/v1/object/public/event-offer-media/" + imagePath,
  );
  await page.goto("/offers/" + petId);
  await expect(page.getByRole("heading", { name: benefit })).toBeVisible();
  await expect(page.locator(".marketOfferPhoto")).toHaveAttribute(
    "src",
    new RegExp(imagePath + "$"),
  );
  await page.goto("/marketplace?event=" + eventId + "&channel=pet");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("link", { name: benefit })).toBeVisible();
  expect(mock.requests).toContainEqual(
    expect.objectContaining({ p_event_id: eventId, p_market_side: "pets" }),
  );
  await page.getByRole("link", { name: "Browse all current offers" }).click();
  await expect(page.getByRole("heading", { name: benefit })).toBeVisible();
});

test("a Guardian who lost a code replaces it from the offer (issue 582)", async ({
  page,
}) => {
  const backend = { openClaim: true, historyDown: true };
  const mock = await install(page, backend);
  await page.goto("/login?next=" + encodeURIComponent("/offers/" + petId));
  await login(page);
  const open = page.getByRole("region", { name: "You have a code to use" });
  // A failed lookup says so and can be retried.
  const again = page.getByRole("button", { name: "Check again" });
  await expect(again).toBeVisible();
  backend.historyDown = false;
  await again.press("Enter");
  await expect(open.getByRole("listitem")).toHaveCount(1);
  await expect(open).toContainText("Juniper · 10% off");
  await open.getByRole("button", { name: /^Show my code for/ }).press("Enter");
  await expect(
    page.getByRole("heading", { name: "Your private code" }),
  ).toBeFocused();
  await expect(page.getByText("K7QF-9M2X", { exact: true })).toBeVisible();
  expect(mock.claims()).toBe(0);
});

test("a signed-in Guardian can associate an active pet with the standard claim", async ({
  page,
}) => {
  const mock = await install(page, {
    claimPet: "f5fa0000-0000-4000-8000-000000000040",
  });
  await page.goto("/login?next=" + encodeURIComponent(offerPath));
  await login(page);
  await page.getByRole("radio", { name: "Clover" }).check();
  await page.getByRole("button", { name: "Get my code" }).click();
  await expect(
    page.getByRole("region", { name: "Your private code" }),
  ).toContainText(code);
  expect(mock.claims()).toBe(1);
});
test("K1 OAuth waits for the callback session and returns to the same offer once", async ({
  page,
}) => {
  let finish: () => void = () => {};
  const sessionDelay = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const mock = await install(page, { oauth: "success", sessionDelay });
  await page.goto("/login?next=" + encodeURIComponent(offerPath));
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect.poll(mock.authorizations).toBe(1);
  expect(new URL(page.url()).pathname).not.toBe(offerPath);
  finish();
  await expect(page).toHaveURL(APP_ORIGIN + offerPath);
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), intentKey),
  ).toBeNull();
  await page.goto("/");
  await expect(page).toHaveURL(APP_ORIGIN + "/");
});

for (const kind of ["cancel", "expired", "recovery", "back"] as const) {
  test("K1 OAuth intent cannot route after " + kind, async ({ page }) => {
    await install(page, { oauth: kind });
    if (kind === "expired") {
      await page.addInitScript((key) => {
        if (!location.hash.includes("access_token")) return;
        const saved = JSON.parse(sessionStorage.getItem(key) || "{}");
        sessionStorage.setItem(key, JSON.stringify({ ...saved, expiresAt: 1 }));
      }, intentKey);
    }
    await page.goto("/login?next=" + encodeURIComponent(offerPath));
    const expectedPath =
      kind === "recovery"
        ? "/reset-password"
        : kind === "back"
          ? "/login"
          : "/";
    const returned = page.waitForEvent("framenavigated", {
      predicate: (frame) =>
        frame === page.mainFrame() &&
        new URL(frame.url()).pathname === expectedPath,
    });
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await returned;
    await expect.poll(() => new URL(page.url()).pathname).toBe(expectedPath);
    await expect
      .poll(() =>
        page.evaluate((key) => sessionStorage.getItem(key), intentKey),
      )
      .toBeNull();
    if (kind === "recovery") {
      await page.goto(offerPath);
      await page
        .getByRole("button", { name: "Complete password reset" })
        .click();
      await expect(page).toHaveURL(/\/reset-password$/);
    }
    await expect(
      page.getByRole("region", { name: "Your private code" }),
    ).toHaveCount(0);
  });
}

test("K1 duplicate actions start only one claim and sign-out clears its display", async ({
  page,
}) => {
  let finish: () => void = () => {};
  const claimDelay = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const mock = await install(page, { claimDelay });
  await page.goto("/login?next=" + encodeURIComponent(offerPath));
  await login(page);
  const getCode = page.getByRole("button", { name: "Get my code" });
  await expect(getCode).toBeEnabled();
  await getCode.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect.poll(mock.claims).toBe(1);
  await expect(
    page.getByRole("button", { name: "Getting your code…" }),
  ).toBeDisabled();
  finish();
  await expect(
    page.getByRole("region", { name: "Your private code" }),
  ).toBeVisible();
  expect(mock.claims()).toBe(1);
  await page.goto("/dashboard");
  await page.locator(".guardianAccountMenu summary").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(APP_ORIGIN + "/");
  await page.goto(offerPath);
  await expect(
    page.getByRole("region", { name: "Your private code" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Get my code" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(mock.claims()).toBe(1);
});

test("K1 an account change discards a late claim response from the previous account", async ({
  page,
}) => {
  let finish: () => void = () => {};
  const claimDelay = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const mock = await install(page, { claimDelay });
  await page.goto("/login?next=" + encodeURIComponent(offerPath));
  await login(page);
  await page.getByRole("button", { name: "Get my code" }).click();
  await expect.poll(mock.claims).toBe(1);
  const other = await page.context().newPage();
  await other.goto("/login");
  await other.getByLabel("Email address").fill("other@example.invalid");
  await other.getByLabel("Password", { exact: true }).fill("synthetic-only");
  await other.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(other).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("button", { name: "Get my code" })).toBeEnabled();
  const oldResponse = page.waitForResponse(
    (response) =>
      response.url() === MOCK_ORIGIN + "/rest/v1/rpc/claim_structured_offer",
  );
  finish();
  await oldResponse;
  await expect(
    page.getByRole("region", { name: "Your private code" }),
  ).toHaveCount(0);
  await other.close();
});

for (const width of [390, 768, 1280]) {
  test("K1 responsive state evidence at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
    const capture = async (state: string) => {
      if (process.env.K1_CAPTURE === "1") {
        await page.screenshot({
          path: info.outputPath(`k1-${width}-${state}.png`),
          fullPage: true,
          animations: "disabled",
        });
      }
    };
    await install(page, { photo: true });
    await page.goto("/marketplace?channel=rave");
    await expect(page.getByRole("radio", { name: "All offers" })).toBeVisible();
    await expect(
      page.getByRole("complementary", { name: "About Marketplace listings" }),
    ).toContainText("Businesses provide the advertised savings");
    const people = page
      .locator(".marketChannel label", { hasText: "For Human Guardians" })
      .locator("span");
    expect(
      await people.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      }),
    ).toBe(1);
    const photoCard = page.locator(".offerCard", {
      hasText: "Kitties in the Jungle sticker",
    });
    await expect(photoCard.locator("img")).toHaveJSProperty("complete", true);
    await expect
      .poll(() =>
        photoCard
          .locator("img")
          .evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(100);
    await expect(photoCard.locator("time")).toHaveAttribute(
      "datetime",
      endDate,
    );
    await capture("marketplace-photo-date");
    const search = page.getByRole("searchbox");
    await search.press("Tab");
    const filters = page.getByRole("button", { name: "Filters and sort" });
    await expect(filters).toBeFocused();
    await capture("keyboard-focus");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await capture("filters");
    await page.keyboard.press("Escape");
    await search.fill("no-matching-k1-listing");
    await expect(
      page.getByRole("heading", {
        name: "No current offers match that search.",
      }),
    ).toBeVisible();
    await capture("filtered-empty");
    await page.getByRole("button", { name: "Clear filters" }).click();
    await photoCard.getByRole("heading").getByRole("link").click();
    await expect(page.getByText(detailedTerms)).toBeVisible();
    await expect(
      page.getByText("Show your code at the counter."),
    ).toBeVisible();
    if (width >= 640) {
      await expect(page.locator(".marketStickyAction")).toHaveCSS(
        "position",
        "static",
      );
    }
    await expect(
      page.getByText("Standard benefit", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Certified shelter pet benefit", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Get my code", exact: true }),
    ).toBeEnabled();
    await capture("detail-photo-date");
    await install(page, { empty: true });
    await page.goto("/marketplace?channel=rave");
    await expect(
      page.getByRole("heading", {
        name: "No current offers for Human Guardians",
      }),
    ).toBeVisible();
    await capture("empty");
    await install(page, { claimError: "Per-user claim limit reached" });
    await page.goto("/login?next=" + encodeURIComponent(offerPath));
    await login(page);
    await page.getByRole("button", { name: "Get my code" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "You’ve reached the claim limit",
    );
    await capture("claim-error");
    await install(page);
    await page.getByRole("button", { name: "Get my code" }).click();
    await expect(
      page.getByRole("region", { name: "Your private code" }),
    ).toBeVisible();
    await capture("private-code");
  });
}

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
            page.getByRole("heading", { name: "Pawtner offers" }),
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
import { readFileSync } from "node:fs";

for (const width of [390, 768, 1280]) {
  test(`offer logos and photos, with fallbacks, at ${width}px`, async ({
    page,
  }, info) => {
    await install(page, { media: true });
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const shot = async (name: string) => {
      const file = `${evidencePrefix}-${name}-${width}.png`;
      await page.screenshot({
        path: evidence ? `${evidence}/${file}` : info.outputPath(file),
        fullPage: true,
        animations: "disabled",
      });
    };
    const loadImages = async () => {
      // Scroll stable frames. Broken images disappear as their fallbacks
      // render, invalidating any remaining index-based image locators.
      for (const frame of await page.locator("main .offerMedia").all())
        await frame.scrollIntoViewIfNeeded();
      await page.waitForFunction(() =>
        Array.from(
          document.querySelectorAll<HTMLImageElement>("main img"),
        ).every((image) => image.complete && image.naturalWidth > 0),
      );
      await page.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo(0, 0);
      });
    };

    await page.goto("/marketplace");
    const cards = page.locator(".marketBrowse").getByRole("article");
    await expect(cards).toHaveCount(4);
    await loadImages();
    const tiles = await cards.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { top, height } = node.getBoundingClientRect();
        const media = node
          .querySelector(".offerMedia")!
          .getBoundingClientRect();
        return { top, height, ratio: media.width / media.height };
      }),
    );
    const firstRow = tiles.filter((tile) => tile.top === tiles[0]!.top);
    if (width === 1280) expect(firstRow.length).toBeGreaterThan(1);
    expect(new Set(firstRow.map((tile) => tile.height)).size).toBe(1);
    for (const tile of tiles) expect(tile.ratio).toBeCloseTo(2);
    await shot("browse");
    if (width === 390) {
      const action = cards.nth(1).getByRole("link", { name: /^View offer/ });
      await action.scrollIntoViewIfNeeded();
      const back = page.getByRole("button", { name: "Back to top" });
      await expect(back).toBeVisible();
      const target = await back.boundingBox();
      await action.evaluate((link, y) => {
        window.scrollBy(0, link.getBoundingClientRect().top - y);
      }, target!.y);
      const box = await action.boundingBox();
      expect(box!.y).toBeCloseTo(target!.y, 0);
      expect(box!.x + box!.width).toBeLessThan(target!.x);
    }
    for (const [name, id] of [
      ["detail-photo", petId],
      ["detail-logo", peopleId],
      ["detail-long-initials", programId],
      ["detail-broken", brokenId],
    ]) {
      await page.goto("/offers/structured/" + id);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await loadImages();
      await shot(name);
      expect(
        (await new AxeBuilder({ page }).include(".marketDetail").analyze())
          .violations,
      ).toEqual([]);
    }

    await page.goto("/marketplace");
    await expect(cards).toHaveCount(4);
    await loadImages();
    expect(
      (await new AxeBuilder({ page }).include(".marketBrowse").analyze())
        .violations,
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);

    const card = (title: string) => cards.filter({ hasText: title });
    const photo = card(benefit).filter({ hasText: "Juniper" });
    await expect(
      photo.getByRole("img", { name: "Offer photo from Juniper Wash Co." }),
    ).toBeVisible();
    await expect(photo.locator(".offerLogoPlate img")).toHaveCount(1);
    // A wide mark keeps its shape instead of shrinking into a square.
    const plate = await photo.locator(".offerLogoPlate").boundingBox();
    expect(plate!.width).toBeGreaterThan(plate!.height * 2);
    await expect(
      card("$5 off one festival tote").locator(".offerMediaFallback img"),
    ).toHaveCount(1);
    await expect(
      card("Certified adoption welcome kit").locator(".offerLogoPlate"),
    ).toHaveText("EN");
    const broken = card("Offer whose images cannot load");
    await expect(broken.locator(".offerMediaFallback")).toHaveCount(1);
    await expect(broken.locator("img")).toHaveCount(0);
    await expect(broken.locator(".offerLogoPlate")).toHaveText("SB");

    const link = card("Offer whose images cannot load").getByRole("link", {
      name: "Offer whose images cannot load",
    });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/offers/structured/" + brokenId);
  });
}

test("phone filters and sort narrow the offers by keyboard (issue 607)", async ({
  page,
}, info) => {
  await install(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/marketplace?channel=all");
  const cards = page.locator(".marketBrowse article");
  await expect(cards.first()).toBeVisible();
  const total = await cards.count();

  await page.getByRole("button", { name: "Filters and sort" }).press("Enter");
  const sheet = page.getByRole("dialog", { name: "Filters and sort" });
  await sheet.getByLabel("Sort by").selectOption("value");
  await expect(sheet).toContainText("Different kinds are not compared.");
  await sheet.getByLabel("Where to use").selectOption("online");
  await sheet.getByLabel("Reward type").selectOption("free_item");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("market-filter-sheet-390.png"),
  });
  await sheet.getByLabel("Where to use").selectOption("any");
  await sheet.getByLabel("Reward type").selectOption("any");
  await sheet.getByLabel("Sort by").selectOption("titleDesc");
  await page.keyboard.press("Escape");
  await expect(cards).toHaveCount(total);
  const titles = await cards.getByRole("heading").allInnerTexts();
  expect(titles).toEqual([...titles].sort((a, b) => b.localeCompare(a)));
  await page.screenshot({
    path: info.outputPath("market-sorted-390.png"),
    fullPage: true,
  });
});
