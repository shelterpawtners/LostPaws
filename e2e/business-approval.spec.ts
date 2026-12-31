// Issue 607: a new business accepts the terms, sets up its first offer in
// place, sees held offers, and the founder decides the exceptions.
// Intercepted backend, synthetic data only.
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
import { openFold } from "./helpers/phone-folds";

const orgId = "16000000-0000-4000-8000-000000000607";
const shelterId = "16000000-0000-4000-8000-000000000608";
const offerId = "17000000-0000-4000-8000-000000000607";
const versionId = "18000000-0000-4000-8000-000000000607";
const categoryId = "40000000-0000-4000-8000-000000000607";
const shots = process.env.BA1_SHOTS;

test.beforeEach(requireInterceptedConfig);
test.beforeEach(async ({ page }) => {
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => {
  expect(blocked, "unexpected requests were attempted").toEqual([]);
});

async function shot(page: Page, name: string) {
  if (shots)
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}
async function sound(page: Page, include: string) {
  const audit = await new AxeBuilder({ page }).include(include).analyze();
  expect(audit.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

type Shop = {
  status?: string;
  role?: string;
  termsPublished?: boolean;
  sides?: string[];
  acceptedTo?: string;
  holds?: unknown[];
  /** The business signed an earlier version; the date is when it has to sign again. */
  signAgainBy?: string;
};

async function installShop(page: Page, shop: Shop = {}) {
  let status = shop.status ?? "draft";
  let accepted: string | null = null;
  const published = shop.termsPublished ?? true;
  const sides = shop.sides ?? [];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (method === "GET") {
      const reads: Record<string, unknown> = {
        organization_memberships: [
          {
            role: shop.role ?? "owner",
            organizations: {
              id: orgId,
              public_name: "Main Street Pet Supply",
              organization_type: "pet_business",
              status,
            },
          },
        ],
        organization_onboarding_drafts: [],
        organizations: [],
        organization_market_sides: sides.map((market_side) => ({
          market_side,
          status: "active",
        })),
        organization_categories: [],
        organization_locations: [],
        partner_categories: path.includes("single")
          ? { id: categoryId }
          : [{ id: categoryId, label: "Pet supplies" }],
        catalog_item_groups: [],
        catalog_items: [],
        offers: [
          {
            id: offerId,
            title: "Free nail trim",
            status: "draft",
            image_path: null,
            current_version_id: null,
            market_side: "pets",
            scopes: [],
            versions: [
              {
                id: versionId,
                title: "Free nail trim",
                version_number: 1,
                status: "draft",
                ends_at: null,
              },
            ],
          },
        ],
        offer_version_benefit_policies: [],
        offer_versions: [],
      };
      if (name === "offers" && !shop.holds) reads.offers = [];
      if (!(name in reads)) return false;
      await json(route, reads[name]);
      return true;
    }
    if (method === "POST" && name === "organization_onboarding_drafts") {
      await json(route, { id: categoryId }, 201);
      return true;
    }
    if (method !== "POST" || !path.includes("/rpc/")) return false;
    const args = route.request().postDataJSON() ?? {};
    calls.push({ name, args });
    switch (name) {
      case "partner_organization_candidates":
        await json(route, []);
        return true;
      case "create_partner_organization":
        await json(route, orgId);
        return true;
      case "business_terms_status":
        await json(route, [
          {
            organization_status: status,
            terms_version: published ? "2027-01" : "2026-12-29-draft",
            terms_title: "Business terms",
            terms_body: published
              ? "Synthetic terms for this test.\n\nOffers must be accurate, and the business honors the codes it issues."
              : "DRAFT. NOT FINAL AND NOT IN EFFECT.",
            terms_published: published,
            can_accept:
              published && !accepted && (shop.role ?? "owner") === "owner",
            accepted_version: accepted ?? (shop.signAgainBy ? "2026-12" : null),
            accepted_at:
              accepted || shop.signAgainBy ? "2026-12-30T12:00:00Z" : null,
            accepted_body: shop.signAgainBy
              ? "Synthetic terms for this test.\n\nOffers must be accurate."
              : null,
            signature_due_at: accepted ? null : (shop.signAgainBy ?? null),
          },
        ]);
        return true;
      case "accept_business_terms":
        status = shop.acceptedTo ?? "active";
        accepted = String(args.p_terms_version);
        await json(route, [
          {
            organization_status: status,
            accepted_version: accepted,
            accepted_at: "2026-12-30T12:00:00Z",
          },
        ]);
        return true;
      case "offer_reward_rule_notices":
      case "check_offer_wording":
        await json(route, []);
        return true;
      case "organization_offer_holds":
        await json(route, shop.holds ?? []);
        return true;
      case "save_partner_profile":
        await json(route, [
          {
            profile_updated_at: "2026-12-30T12:00:00Z",
            publication_status: "draft",
          },
        ]);
        return true;
      case "save_business_address":
        await json(route, [
          { location_id: categoryId, confirmed_at: "2026-12-31T12:00:00Z" },
        ]);
        return true;
      case "set_organization_market_side":
        sides.push(String(args.p_market_side));
        await json(route, [
          { result_status: "active", result_revision: 1, changed: true },
        ]);
        return true;
      default:
        return false;
    }
  });
  return calls;
}

for (const width of [390, 768, 1280]) {
  test(`a new business accepts the terms and starts an offer at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await installShop(page);
    await page.goto("/onboarding/petbiz");
    await page
      .getByLabel("Public business name")
      .fill("Main Street Pet Supply");
    await page.getByRole("button", { name: "Create my business" }).click();
    await expect(
      page.getByRole("heading", { name: "Accept the terms to go live" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Make your first offer" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Accept and go live" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Tick the box to accept the terms.",
    );
    expect(calls.some(({ name }) => name === "accept_business_terms")).toBe(
      false,
    );
    await page.getByRole("checkbox", { name: /I have read these/ }).check();
    await sound(page, ".businessTerms");
    await shot(page, `terms-step-${width}`);
    await page.getByRole("button", { name: "Accept and go live" }).click();
    await expect(page.getByText("Your business is live")).toBeVisible();
    expect(
      calls.find(({ name }) => name === "accept_business_terms")?.args,
    ).toEqual({
      p_organization_id: orgId,
      p_terms_version: "2027-01",
      p_accepted: true,
    });
    await shot(page, `terms-accepted-${width}`);

    await page.getByRole("link", { name: "Make your first offer" }).click();
    const setup = page.getByRole("form", { name: "Set up your first offer" });
    await setup.getByRole("button", { name: "Continue to the offer" }).click();
    await expect(setup.getByRole("alert")).toHaveText("Choose Pets or People.");
    await setup.getByRole("radio", { name: /^Pets/ }).check();
    await setup.getByLabel("Business category").selectOption(categoryId);
    await setup.getByRole("button", { name: "Continue to the offer" }).click();
    await expect(setup.getByRole("alert")).toHaveText(
      "Check your Pawtner address.",
    );
    await setup.getByLabel("Street address").fill("215 S Main St");
    await setup.getByLabel("City").fill("Royal Oak");
    await setup.getByLabel("State").fill("mi");
    await setup.getByLabel("ZIP code").fill("48067");
    await sound(page, ".firstOfferSetup");
    await shot(page, `first-offer-setup-${width}`);
    await setup.getByRole("button", { name: "Continue to the offer" }).click();
    await expect(page.getByText("Step 1 of 6")).toBeAttached();
    const saves = calls.filter(({ name }) => name === "save_partner_profile");
    expect(saves.at(-1)?.args.p_profile).toEqual({ categories: [categoryId] });
    expect(
      calls.find(({ name }) => name === "set_organization_market_side")?.args,
    ).toMatchObject({ p_market_side: "pets", p_action: "activate" });
    expect(
      calls.find(({ name }) => name === "save_business_address")?.args,
    ).toMatchObject({
      p_street_address_1: "215 S Main St",
      p_city: "Royal Oak",
      p_state: "MI",
      p_postal_code: "48067",
    });
  });
}

for (const width of [390, 1280])
  test(`a live business sees what changed and signs again at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await installShop(page, {
      status: "active",
      sides: ["pets"],
      signAgainBy: "2099-01-30T17:00:00Z",
    });
    await page.goto("/partner/offers");
    const panel = page.getByRole("region", {
      name: "The business terms changed",
    });
    await expect(panel).toContainText("Sign by January 30, 2099.");
    await expect(panel.getByRole("listitem")).toHaveText([
      "RemovedOffers must be accurate.",
      "AddedOffers must be accurate, and the business honors the codes it issues.",
    ]);
    await expect(
      page.getByRole("button", { name: "Create structured offer" }),
    ).toBeVisible();
    await panel.getByRole("button", { name: "Accept the new terms" }).click();
    await expect(panel.getByRole("alert")).toHaveText(
      "Tick the box to accept the new terms.",
    );
    await sound(page, ".businessTerms");
    await shot(page, `terms-changed-${width}`);
    await panel.getByRole("checkbox").check();
    await panel.getByRole("button", { name: "Accept the new terms" }).click();
    await expect(page.getByText("You signed the new terms")).toBeVisible();
    expect(
      calls.find(({ name }) => name === "accept_business_terms")?.args,
    ).toMatchObject({ p_terms_version: "2027-01", p_accepted: true });
  });

test("staff of a live business are told an owner signs the new terms", async ({
  page,
}) => {
  await installShop(page, {
    status: "active",
    role: "publisher",
    sides: ["pets"],
    signAgainBy: "2026-01-01T17:00:00Z",
  });
  await page.goto("/partner/offers");
  const panel = page.getByRole("region", {
    name: "The business terms changed",
  });
  await expect(panel).toContainText("New offers wait until an owner signs.");
  await expect(panel.getByRole("button")).toHaveCount(0);
});

test("terms that are not ready keep the business waiting", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installShop(page, { termsPublished: false });
  await page.goto("/partner/offers");
  await expect(
    page.getByRole("heading", { name: "Your business is not live yet" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Accept/ })).toHaveCount(0);
  await expect(page.getByText("See the draft (not final)")).toBeVisible();
  await expect(page.getByText(/Your role can preview/)).toHaveCount(0);
  await sound(page, ".businessTerms");
  await shot(page, "terms-not-ready-390");
});

test("staff are told an owner must accept, and a checked owner waits", async ({
  page,
}) => {
  await installShop(page, { role: "member" });
  await page.goto("/partner/offers");
  await expect(
    page.getByText("An owner of this business needs to accept the terms."),
  ).toBeVisible();
  await page.context().unrouteAll();
  await blockEverythingElse(page);
  await installShop(page, { acceptedTo: "submitted" });
  await page.reload();
  await page.getByRole("checkbox", { name: /I have read these/ }).check();
  await page.getByRole("button", { name: "Accept and go live" }).click();
  await expect(page.getByText("Waiting for our check")).toBeVisible();
});

test("the business sees why offers are held or sent back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installShop(page, {
    status: "active",
    sides: ["pets"],
    holds: [
      {
        offer_id: offerId,
        offer_version_id: versionId,
        hold_status: "held",
        reasons: ["Remove phone numbers from the offer text."],
        decision_reason: null,
        submitted_at: "2026-12-30T12:00:00Z",
      },
      {
        offer_id: orgId,
        offer_version_id: orgId,
        hold_status: "rejected",
        reasons: ["This makes a donation claim that we need to check."],
        decision_reason: "Say which shelter receives it.",
        submitted_at: "2026-12-30T12:00:00Z",
      },
    ],
  });
  await page.goto("/partner/offers");
  await expect(
    page.getByText("Free nail trim: waiting for our review"),
  ).toBeVisible();
  await expect(
    page.getByText("Remove phone numbers from the offer text."),
  ).toBeVisible();
  await expect(
    page.getByText("We didn’t approve it: Say which shelter receives it."),
  ).toBeVisible();
  await sound(page, ".offerHolds");
  await shot(page, "offer-held-390");
});

const organization = {
  public_name: "Synthetic Animal Rescue Of Royal Oak",
  organization_kind: "rescue",
  is_business: false,
  status: "draft",
  verified_at: null,
  public_email: "hello@example.invalid",
  public_phone: "248-555-0100",
  website_url: "https://rescue.example.invalid",
  owner_name: "Synthetic Owner",
  owner_email: "owner@example.invalid",
  terms_version: null,
  terms_accepted_at: null,
  live_offers: 0,
  created_at: "2026-12-28T12:00:00Z",
  total_count: 2,
};

async function installAdmin(page: Page) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let decided = false;
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (name === "user_roles") {
      await json(route, [{ role_code: "platform_admin" }]);
      return true;
    }
    if (method === "GET") {
      const url = new URL(route.request().url());
      if (name === "adoption_evidence_reviews") {
        await json(route, [
          {
            id: versionId,
            pet_id: offerId,
            shelter_name: "Royal Oak Shelter",
            evidence_kind: "adoption_contract",
            claimed_adoption_date: "2026-12-01",
            evidence_path: null,
            guardian_note: null,
            review_status: "pending",
            review_note: null,
            created_at: "2026-12-28T12:00:00Z",
          },
        ]);
        return true;
      }
      if (name === "offers") {
        await json(route, [
          {
            id: offerId,
            organization_id: orgId,
            title: "Ten percent off grooming",
            status: "active",
            published_at: "2026-12-30T12:00:00Z",
            starts_at: null,
            expires_at: null,
            organizations: {
              public_name: "Main Street Pet Supply",
              is_demo: false,
            },
          },
        ]);
        return true;
      }
      if (name === "pet_death_records" || name === "contribution_ledger") {
        await json(route, []);
        return true;
      }
      return false;
    }
    if (method !== "POST" || !path.includes("/rpc/")) return false;
    const args = route.request().postDataJSON() ?? {};
    calls.push({ name, args });
    switch (name) {
      case "platform_organizations":
        await json(
          route,
          args.p_status === "waiting"
            ? [
                {
                  ...organization,
                  organization_id: orgId,
                  public_name: "Main Street Pet Supply",
                  organization_kind: "pet_business",
                  is_business: true,
                },
                ...(decided
                  ? []
                  : [{ ...organization, organization_id: shelterId }]),
              ]
            : [
                {
                  ...organization,
                  organization_id: orgId,
                  public_name: "Main Street Pet Supply",
                  organization_kind: "pet_business",
                  is_business: true,
                  status: "active",
                  terms_version: "2027-01",
                  terms_accepted_at: "2026-12-28T12:00:00Z",
                  live_offers: 3,
                  total_count: 1,
                },
              ],
        );
        return true;
      case "platform_support_cases":
        await json(route, [
          {
            ticket_id: offerId,
            reference_code: "SP-0A1B2C3D4E",
            category: "account_auth",
            severity: "p1",
            status: "new",
            is_open: true,
            outcome: null,
            subject: "I cannot sign in at the counter",
            description: "The page asks for my password again and again.",
            member_id: userId,
            member_name: "Synthetic Guardian",
            member_email: "guardian@example.invalid",
            personas: ["guardian"],
            organization_names: [],
            pet_id: null,
            pet_name: null,
            offer_title: null,
            business_name: null,
            opened_by_admin: false,
            created_at: "2026-12-29T12:00:00Z",
            updated_at: "2026-12-29T12:00:00Z",
            handled_at: null,
            total_count: 1,
          },
        ]);
        return true;
      case "platform_set_organization_status":
        decided = true;
        await json(route, [
          { organization_id: args.p_organization_id, status: "active" },
        ]);
        return true;
      case "platform_held_offers":
        await json(route, [
          {
            hold_id: versionId,
            offer_id: offerId,
            offer_version_id: versionId,
            organization_id: orgId,
            business_name: "Main Street Pet Supply",
            title: "Free nail trim",
            summary: "Call 248-555-0100 to book.",
            details: null,
            terms: "One per visit.",
            redemption_instructions: "Show the code.",
            destination_url: null,
            disclosure: null,
            scope_names: ["Nail trim"],
            event_title: null,
            image_path: null,
            standard_benefit: {
              kind: "percent_off",
              percent_bps: 1000,
              amount_minor: null,
              currency_code: null,
              buy_quantity: null,
              reward_quantity: null,
              get_discount_bps: null,
              free_item_label: null,
            },
            certified_benefit: {
              kind: "percent_off",
              percent_bps: 2000,
              amount_minor: null,
              currency_code: null,
              buy_quantity: null,
              reward_quantity: null,
              get_discount_bps: null,
              free_item_label: null,
            },
            reasons: ["Remove phone numbers from the offer text."],
            submitted_at: "2026-12-29T12:00:00Z",
          },
        ]);
        return true;
      case "platform_review_held_offer":
        await json(route, [
          { offer_id: offerId, hold_status: "rejected", version_status: null },
        ]);
        return true;
      case "platform_organization_members":
        await json(route, [
          {
            user_id: offerId,
            full_name: "Synthetic Staff",
            email: "staff@example.invalid",
            role: "member",
            status: "active",
            created_at: "2026-12-28T12:00:00Z",
          },
        ]);
        return true;
      case "platform_deactivate_membership":
        await json(
          route,
          {
            code: "23514",
            hint: "last_owner",
            message: "This is the only owner. Add another owner first.",
          },
          400,
        );
        return true;
      case "platform_adoption_review_names":
        await json(route, [
          {
            review_id: versionId,
            pet_name: "Biscuit",
            guardian_name: "Synthetic Guardian",
          },
        ]);
        return true;
      default:
        return false;
    }
  });
  return calls;
}

for (const width of [390, 768, 1280]) {
  test(`the founder decides exceptions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const calls = await installAdmin(page);
    await page.goto("/administration");
    const panel = page.getByRole("region", {
      name: "Organizations and offers",
    });
    const rescue = panel
      .getByRole("listitem")
      .filter({ hasText: organization.public_name });
    const newest = page.getByRole("region", {
      name: "New partners and offers",
    });
    // Newest first: published after the held one was sent.
    await expect(
      newest
        .getByRole("region", { name: "Newest offers" })
        .getByRole("heading", { level: 4 }),
    ).toHaveText(["Ten percent off grooming", "Free nail trim"]);
    await expect(newest).toContainText("Held for review");
    await expect(
      newest.getByRole("link", { name: "Review held offer: Free nail trim" }),
    ).toHaveAttribute("href", `#held-${versionId}`);
    await sound(page, 'section[aria-labelledby="new-partners"]');
    if (shots)
      await newest.screenshot({ path: `${shots}/newest-${width}.png` });
    // Shelters and rescues come before businesses.
    await expect(
      panel
        .getByRole("region", { name: "Shelters and businesses" })
        .getByRole("heading", { level: 4 })
        .first(),
    ).toHaveText(organization.public_name);
    await expect(panel).toContainText(
      "Remove phone numbers from the offer text.",
    );
    await sound(page, 'section[aria-labelledby="orgs-and-offers"]');
    await shot(page, `administration-${width}`);

    const review = page.getByRole("region", {
      name: "Pending adoption evidence",
    });
    await expect(review).toContainText("Biscuit");
    await expect(review).toContainText("Synthetic Guardian");

    await rescue.getByRole("button", { name: /^Approve/ }).click();
    await expect(rescue.getByLabel("Reason")).toBeFocused();
    await rescue.getByRole("button", { name: "Approve" }).click();
    await expect(rescue.getByText("Give a short reason.")).toBeVisible();
    await rescue.getByLabel("Reason").fill("Checked by phone");
    await sound(page, 'section[aria-labelledby="orgs-and-offers"]');
    await shot(page, `administration-reason-${width}`);
    await rescue.getByRole("button", { name: "Approve" }).click();
    await expect(
      panel.getByText(`${organization.public_name} is live.`),
    ).toBeVisible();
    await expect(rescue).toHaveCount(0);
    expect(
      calls.find(({ name }) => name === "platform_set_organization_status")
        ?.args,
    ).toEqual({
      p_organization_id: shelterId,
      p_action: "approve",
      p_reason: "Checked by phone",
    });

    const held = panel
      .getByRole("listitem")
      .filter({ hasText: "Free nail trim" })
      .first();
    await held.getByRole("button", { name: /^Send back/ }).click();
    await held.getByLabel("Reason").fill("Remove the phone number");
    await held.getByRole("button", { name: "Send back" }).click();
    await expect(panel.getByText("No offers are waiting.")).toBeVisible();

    // The newest list opens the business where it can be suspended.
    await newest
      .getByRole("button", {
        name: "Open business: Ten percent off grooming",
      })
      .click();
    await expect(panel.getByLabel("Name")).toHaveValue(
      "Main Street Pet Supply",
    );
    await expect(
      panel.getByRole("heading", { name: "Shelters and businesses" }),
    ).toBeFocused();
    await panel.getByLabel("Status").selectOption("active");
    const shop = panel
      .getByRole("listitem")
      .filter({ hasText: "Main Street Pet Supply" })
      .first();
    await expect(shop).toContainText("Accepted Dec 28, 2026 (2027-01)");
    await shop.getByText("People with access").click();
    await expect(shop).toContainText("Staff (can view and redeem codes)");
    await shop.getByRole("button", { name: /^Remove access/ }).click();
    await shop.getByLabel("Reason").fill("Left the shop");
    await shot(page, `administration-staff-${width}`);
    await shop.getByRole("button", { name: "Remove access" }).click();
    await expect(shop).toContainText("This is the only owner.");
    await shop.getByRole("button", { name: "Go back" }).click();
    await shop.getByRole("button", { name: /^Suspend/ }).click();
    await expect(shop).toContainText(
      "codes already claimed stop working at the counter",
    );

    // Support requests have their own page in the menu.
    await openFold(page, "menu");
    await page
      .getByRole("navigation", { name: "Administration pages" })
      .getByRole("button", { name: "Support" })
      .click();
    await expect(
      page.getByRole("table").getByRole("row").filter({
        hasText: "I cannot sign in at the counter",
      }),
    ).toContainText("New");
  });
}
