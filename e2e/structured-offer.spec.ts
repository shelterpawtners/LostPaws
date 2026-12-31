import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { CatalogGroup, CatalogItem } from "../src/lib/business-catalog";
import type { ManagedOffer } from "../src/lib/managed-offers";
import type {
  DraftPreview,
  PublicBenefit,
  StructuredBenefit,
  StructuredDraft,
  StructuredOfferOperations,
} from "../src/lib/structured-offer";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  shopLocation,
} from "./helpers/intercepted-harness";

const path = "/partner/offers";
const org = {
  id: "16000000-0000-4000-8000-000000000311",
  public_name: "Fern Pet Care",
  organization_type: "pet_business",
  status: "active",
};
const offerId = "17000000-0000-4000-8000-000000000311";
const versionId = "18000000-0000-4000-8000-000000000311";
const group: CatalogGroup = {
  id: "19000000-0000-4000-8000-000000000311",
  name: "Grooming",
  revision: 1,
  sort_order: 10,
  status: "active",
  taxonomy_category_id: null,
  market_side: "pets",
};
const item: CatalogItem = {
  id: "20000000-0000-4000-8000-000000000311",
  display_name: "Nail trim",
  sort_order: 0,
  kind: "service",
  status: "active",
  revision: 1,
  item_group_id: group.id,
  taxonomy_category_id: null,
  market_side: "pets",
};

function publicBenefit(
  benefit: StructuredBenefit | null | undefined,
): PublicBenefit | null {
  if (!benefit) return null;
  return {
    kind: benefit.kind,
    amount_minor: "amount_minor" in benefit ? benefit.amount_minor : null,
    currency_code: "currency_code" in benefit ? benefit.currency_code : null,
    percent_bps: "percent_bps" in benefit ? benefit.percent_bps : null,
    buy_quantity: "buy_quantity" in benefit ? benefit.buy_quantity : null,
    reward_quantity:
      "reward_quantity" in benefit ? benefit.reward_quantity : null,
    get_discount_bps:
      "get_discount_bps" in benefit ? benefit.get_discount_bps : null,
    free_item_label:
      "free_item_id" in benefit && benefit.free_item_id === item.id
        ? item.display_name
        : "free_item_label" in benefit
          ? (benefit.free_item_label ?? null)
          : null,
  };
}

async function install(
  page: Page,
  {
    refusePublish = false,
    holdPublish = false,
    publicReceipt: publicReceiptResult = "visible",
    staleSave = false,
    role = "owner",
    refuseListOnce = false,
    endedLegacyRow = false,
    listedOffers,
    listedRewards,
    listedCounts,
    refuseCreateOnce = false,
    createDelay,
    locations = [shopLocation],
  }: {
    refusePublish?: boolean;
    holdPublish?: boolean;
    publicReceipt?: "visible" | "missing" | "superseded";
    staleSave?: boolean;
    role?: string;
    refuseListOnce?: boolean;
    endedLegacyRow?: boolean;
    listedOffers?: Array<
      Omit<ManagedOffer, "side"> & {
        market_side: ManagedOffer["side"];
        scopes: { scope_kind: "all" }[];
      }
    >;
    listedRewards?: { offer_version_id: string; reward_form: string }[];
    listedCounts?: {
      offer_id: string;
      claimed_count: number;
      redeemed_count: number;
      remaining_count: number;
    }[];
    refuseCreateOnce?: boolean;
    createDelay?: Promise<void>;
    locations?: (typeof shopLocation)[];
  } = {},
) {
  let draft: StructuredDraft = {};
  let side: "pets" | "people" = "pets";
  let revision = 0;
  let refuseList = refuseListOnce;
  let acknowledged = false;
  let status = "draft";
  let offerStatus: ManagedOffer["status"] = "draft";
  let imagePath: string | null = null;
  let stale = staleSave;
  const requests: string[] = [];
  const requestIds: string[] = [];
  let publicReceiptReads = 0;
  await mockBackend(page, async (route, url, method) => {
    const resource = url.split("/").at(-1);
    const query = new URL(route.request().url()).searchParams;
    if (
      url.startsWith("/storage/v1/object/event-offer-media/") &&
      method === "POST"
    ) {
      await json(route, { Key: url });
      return true;
    }
    if (
      url.startsWith("/storage/v1/object/public/event-offer-media/") &&
      method === "GET"
    ) {
      await route.fulfill({
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBj0AAAAASUVORK5CYII=",
          "base64",
        ),
      });
      return true;
    }
    if (method === "GET") {
      switch (resource) {
        case "organization_memberships":
          await json(route, [{ role, organizations: org }]);
          return true;
        case "organization_market_sides":
          expect(query.get("organization_id")).toBe(`eq.${org.id}`);
          await json(route, [
            { market_side: "pets", status: "active" },
            { market_side: "people", status: "active" },
          ]);
          return true;
        // The cover photo preview reads the business logo (issue 651).
        case "organizations":
          await json(route, { logo_path: null });
          return true;
        case "events":
          await json(route, [{ id: "fixture-event", title: "Adoption fair" }]);
          return true;
        case "catalog_item_groups":
          await json(route, [group]);
          return true;
        case "catalog_items":
          await json(route, [item]);
          return true;
        case "offers": {
          expect(query.get("organization_id")).toBe(`eq.${org.id}`);
          if (refuseList) {
            await json(
              route,
              { code: "42501", message: "Fixture list refused" },
              403,
            );
            return true;
          }
          const current: Omit<ManagedOffer, "side"> = {
            id: offerId,
            title: draft.title ?? "Untitled offer",
            status: offerStatus,
            image_path: imagePath,
            current_version_id: versionId,
            versions: [
              {
                id: versionId,
                title: draft.title ?? "Untitled offer",
                version_number: 1,
                status: status as ManagedOffer["versions"][number]["status"],
                ends_at: null,
              },
            ],
          };
          expect(query.get("select")).toContain(",market_side,");
          const rows = revision
            ? [
                {
                  ...current,
                  market_side: side,
                  scopes: draft.scope ? [draft.scope] : [],
                },
              ]
            : [];
          if (endedLegacyRow) {
            rows.push({
              ...current,
              id: "17000000-0000-4000-8000-000000000312",
              title: "Retired seasonal offer",
              status: "expired",
              market_side: "pets",
              scopes: [],
            });
          }
          await json(route, listedOffers ?? rows);
          return true;
        }
        case "offer_versions":
          if (query.has("id")) {
            await json(route, [
              {
                ...draft,
                id: versionId,
                offer_id: offerId,
                draft_revision: revision,
                status,
                source_url: draft.destination_url,
                per_user_limit: draft.per_guardian_limit,
              },
            ]);
          } else {
            await json(
              route,
              revision
                ? [
                    {
                      id: versionId,
                      offer_id: offerId,
                      title: draft.title,
                      version_number: 1,
                      status,
                    },
                  ]
                : [],
            );
          }
          return true;
        case "offer_version_scopes":
          await json(route, [
            {
              scope_kind: draft.scope?.kind,
              item_group_id:
                draft.scope?.kind === "group" ? draft.scope.group_id : null,
            },
          ]);
          return true;
        case "offer_version_scope_items":
          await json(
            route,
            draft.scope?.kind === "items"
              ? draft.scope.item_ids.map((item_id) => ({ item_id }))
              : [],
          );
          return true;
        case "offer_version_benefit_policies":
          await json(
            route,
            listedRewards ?? [
              { offer_version_id: versionId, reward_form: draft.reward_form },
            ],
          );
          return true;
        case "offer_version_benefits":
          await json(
            route,
            Object.entries(draft.benefits ?? {}).flatMap(([tier, benefit]) =>
              benefit
                ? [
                    {
                      ...publicBenefit(benefit),
                      benefit_kind: benefit.kind,
                      tier,
                      free_item_id:
                        "free_item_id" in benefit ? benefit.free_item_id : null,
                    },
                  ]
                : [],
            ),
          );
          return true;
        case "organization_locations":
          await json(route, locations);
          return true;
        case "offer_locations":
          await json(route, [
            {
              applicability: listedOffers
                ? "all_organization_locations"
                : draft.applicability,
            },
          ]);
          return true;
        default:
          return false;
      }
    }
    if (method !== "POST" || !url.startsWith("/rest/v1/rpc/")) return false;
    // The harness answers the pet directory switches (issue 862).
    if (resource === "pet_directory_open" || resource === "direct_offers_open")
      return false;
    const args = route.request().postDataJSON();
    if (resource === "business_offer_counts") {
      expect(args).toEqual({ p_organization_id: org.id });
      await json(route, listedCounts ?? []);
      return true;
    }
    if (resource === "public_structured_offers") {
      publicReceiptReads++;
      expect(args).toEqual({ p_organization_id: org.id, p_market_side: null });
      expect(query.get("offer_id")).toBe(`eq.${offerId}`);
      expect(query.get("offer_version_id")).toBe(`eq.${versionId}`);
      await json(
        route,
        publicReceiptResult === "missing"
          ? []
          : [
              {
                offer_id: offerId,
                offer_version_id:
                  publicReceiptResult === "superseded" ? org.id : versionId,
              },
            ],
      );
      return true;
    }
    if (resource === "check_offer_wording") {
      const { p_offer } = route.request().postDataJSON() as {
        p_offer: { terms?: string | null };
      };
      await json(
        route,
        p_offer.terms?.includes("248-555-0100")
          ? ["Remove phone numbers from the offer text."]
          : [],
      );
      return true;
    }
    // Read on every offers page; the list below tracks what the form saves.
    if (
      resource === "offer_reward_rule_notices" ||
      resource === "business_terms_status"
    ) {
      await json(route, []);
      return true;
    }
    if (resource === "organization_offer_holds") {
      await json(
        route,
        holdPublish && acknowledged
          ? [
              {
                offer_id: offerId,
                offer_version_id: versionId,
                hold_status: "held",
                reasons: ["Remove phone numbers from the offer text."],
                decision_reason: null,
                submitted_at: "2026-12-05T12:00:00Z",
              },
            ]
          : [],
      );
      return true;
    }
    requests.push(resource ?? "");
    switch (resource) {
      case "create_structured_offer": {
        const request: StructuredOfferOperations["create_structured_offer"]["args"] =
          args;
        expect(request.p_request_id).toMatch(/^[a-f0-9-]{36}$/);
        expect(request.p_organization_id).toBe(org.id);
        requestIds.push(request.p_request_id);
        await createDelay;
        if (refuseCreateOnce) {
          refuseCreateOnce = false;
          await json(
            route,
            { code: "22023", message: "Fixture create refused" },
            400,
          );
          return true;
        }
        side = request.p_market_side;
        draft = request.p_draft;
        revision = 1;
        await json(route, [
          {
            offer_id: offerId,
            offer_version_id: versionId,
            version_number: 1,
            draft_revision: revision,
            changed: true,
          },
        ]);
        return true;
      }
      case "start_structured_offer_revision":
        expect(args).toEqual({ p_offer_id: offerId });
        status = "draft";
        revision++;
        await json(route, [
          {
            offer_version_id: versionId,
            version_number: 2,
            draft_revision: revision,
            changed: true,
          },
        ]);
        return true;
      case "set_structured_offer_status": {
        const request: StructuredOfferOperations["set_structured_offer_status"]["args"] =
          args;
        expect(request.p_offer_id).toBe(offerId);
        offerStatus =
          request.p_action === "pause"
            ? "suspended"
            : request.p_action === "resume"
              ? "active"
              : "expired";
        status =
          request.p_action === "pause"
            ? "paused"
            : request.p_action === "resume"
              ? "published"
              : "expired";
        await json(route, [{ offer_status: offerStatus, changed: true }]);
        return true;
      }
      case "set_partner_offer_image_path":
        expect(args.p_offer_id).toBe(offerId);
        imagePath = args.p_image_path;
        await json(route, null);
        return true;
      case "save_structured_offer_draft":
        expect(args.p_expected_revision).toBe(revision);
        if (stale) {
          draft = { ...draft, title: "Changed by a teammate" };
          revision++;
          await json(route, { code: "40001", message: "Stale revision" }, 500);
          return true;
        }
        draft = args.p_draft;
        acknowledged = false;
        await json(route, [
          {
            draft_revision: ++revision,
            issues: ["merchant_terms_not_acknowledged"],
          },
        ]);
        return true;
      case "preview_structured_offer": {
        expect(args).toEqual({ p_offer_version_id: versionId });
        const preview: DraftPreview = {
          ready: acknowledged,
          issues: acknowledged ? [] : ["merchant_terms_not_acknowledged"],
          offer: {
            offer_id: offerId,
            offer_version_id: versionId,
            version_number: 1,
            organization_id: org.id,
            business_name: org.public_name,
            market_side: side,
            title: draft.title ?? "",
            summary: draft.summary ?? null,
            details: draft.details ?? null,
            terms: draft.terms ?? null,
            per_guardian_limit: draft.per_guardian_limit ?? null,
            per_pet_limit: draft.per_pet_limit ?? null,
            availability_limit: draft.availability_limit ?? null,
            redemption_instructions: draft.redemption_instructions ?? null,
            disclosure: draft.disclosure ?? null,
            destination_url: draft.destination_url ?? null,
            image_path: null,
            applicability: [draft.applicability ?? "online"],
            starts_at: draft.starts_at ?? null,
            ends_at: draft.ends_at ?? null,
            published_at: null,
            scope_kind: draft.scope?.kind ?? null,
            scope_group_name: draft.scope?.kind === "group" ? group.name : null,
            scope_item_names:
              draft.scope?.kind === "items" ? [item.display_name] : [],
            reward_form: draft.reward_form ?? null,
            standard_benefit: publicBenefit(draft.benefits?.standard),
            certified_benefit: publicBenefit(draft.benefits?.certified),
          },
        };
        await json(route, [preview]);
        return true;
      }
      case "save_business_address":
        expect(args).toMatchObject({
          p_organization_id: org.id,
          p_street_address_1: "215 S Main St",
          p_city: "Royal Oak",
          p_state: "MI",
          p_postal_code: "48067",
        });
        await json(route, [
          {
            location_id: shopLocation.id,
            confirmed_at: shopLocation.address_confirmed_at,
          },
        ]);
        return true;
      case "acknowledge_structured_offer_terms":
        expect(args).toEqual({
          p_offer_version_id: versionId,
          p_expected_revision: revision,
        });
        acknowledged = true;
        await json(route, [
          { draft_revision: revision, acknowledged_at: "2026-12-05T12:00:00Z" },
        ]);
        return true;
      case "publish_structured_offer":
        expect(acknowledged).toBe(true);
        expect(args).toEqual({
          p_offer_version_id: versionId,
          p_expected_revision: revision,
        });
        if (refusePublish) {
          await json(
            route,
            {
              code: "23514",
              message: "Offer is not ready",
              details: "scope_group_retired,market_side_not_active",
            },
            400,
          );
          return true;
        }
        if (holdPublish) {
          await json(route, [
            {
              offer_id: offerId,
              offer_version_id: versionId,
              version_number: 1,
              version_status: "held",
              published_at: null,
            },
          ]);
          return true;
        }
        status = draft.starts_at ? "scheduled" : "published";
        offerStatus = "active";
        await json(route, [
          {
            offer_id: offerId,
            offer_version_id: versionId,
            version_number: 1,
            version_status: status,
            published_at: "2026-12-05T12:00:00Z",
          },
        ]);
        return true;
      default:
        return false;
    }
  });
  return {
    requests,
    requestIds,
    publicReceiptReads: () => publicReceiptReads,
    draft: () => draft,
    allowList: () => {
      refuseList = false;
    },
    makeStale: () => {
      stale = true;
    },
  };
}

const sideLabels = {
  pets: "Pet care and products",
  people: "Something for the person",
} as const;
const scopeLabels = {
  all: "Everything I sell",
  items: "Only some things",
  group: "A catalog group",
} as const;

function continueButton(page: Page) {
  return page.getByRole("button", {
    name: /^(Continue|Confirm and continue)$/,
  });
}

async function expectStep(page: Page, title: string, number: number) {
  await expect(
    page.getByRole("heading", { level: 2, name: title, exact: true }),
  ).toBeFocused();
  await expect(page.getByText(`Step ${number} of 6`)).toBeAttached();
}

/** Step 1, then Continue: the first draft is created here. */
async function startOffer(
  page: Page,
  {
    side = "pets",
    scope = "group",
  }: { side?: "pets" | "people"; scope?: "all" | "items" | "group" } = {},
) {
  await page.goto(path);
  await page.getByRole("button", { name: "Create structured offer" }).click();
  await expect(page.getByText("Step 1 of 6")).toBeAttached();
  await page.getByRole("radio", { name: sideLabels[side] }).check();
  await page
    .getByRole("group", { name: "What does it cover?" })
    .getByRole("radio", { name: scopeLabels[scope] })
    .check();
  if (scope === "group")
    await page
      .getByRole("combobox", { name: "Catalog group", exact: true })
      .selectOption(group.id);
  if (scope === "items")
    await page.getByRole("checkbox", { name: item.display_name }).check();
  await continueButton(page).click();
  await expectStep(page, "The reward", 2);
}

async function nameOffer(page: Page) {
  await page.getByLabel("Offer title").fill("Grooming special");
  await page.getByLabel("Summary", { exact: true }).fill("Save on a service.");
  await page.locator('input[name="standardPrice"]').fill("45.00");
}

/** Step 2 for a percent reward, then Continue. */
async function fillPercentOffer(page: Page) {
  await page.getByRole("radio", { name: "% off" }).check();
  await page.getByLabel("Shelter pet Guardian discount (%)").fill("20.5");
  await page.getByLabel("Everyone else discount (%)").fill("10.25");
  await expect(
    page.getByText(
      "For example, on a $60.00 purchase a shelter pet Guardian pays $47.70 and everyone else pays $53.85.",
    ),
  ).toBeVisible();
  await nameOffer(page);
  await continueButton(page).click();
  await expectStep(page, "When and where", 3);
}

/** Step 3: no end date unless dates are given, then Continue. */
async function fillWhen(
  page: Page,
  { start, end }: { start?: string; end?: string } = {},
) {
  if (start) {
    await page
      .getByRole("group", { name: "When does it start?" })
      .getByRole("radio", { name: "On a date" })
      .check();
    await page.getByLabel("Start date and time").fill(start);
  }
  const ends = page.getByRole("group", { name: "When does it end?" });
  if (end) {
    await ends.getByRole("radio", { name: "On a date" }).check();
    await page.getByLabel("End date and time").fill(end);
  } else {
    await ends.getByRole("radio", { name: "No expiration" }).check();
  }
  await continueButton(page).click();
  await expectStep(page, "How to use it", 4);
}

/** Step 4 terms; the claim limit stays as chosen. */
async function fillTerms(page: Page, side: "pets" | "people" = "pets") {
  await page
    .getByRole("textbox", { name: "Merchant terms" })
    .fill("Once per visit. Appointment required.");
  if (side === "pets")
    await page
      .getByLabel("Redemption instructions", { exact: true })
      .fill("Tell us before checkout.");
}

/** Confirm step 4, skip step 5 and arrive at Review with its preview. */
async function reviewOffer(page: Page) {
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expectStep(page, "Shelter donation (optional)", 5);
  await expect(page.getByText("Coming soon", { exact: true })).toBeVisible();
  await continueButton(page).click();
  await expectStep(page, "Review and publish", 6);
  await expect(
    page.getByRole("region", { name: "Offer preview" }),
  ).toBeVisible();
}

async function percentOfferToReview(page: Page) {
  await startOffer(page);
  await fillPercentOffer(page);
  await fillWhen(page);
  await fillTerms(page);
  await reviewOffer(page);
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => {
  expect(blocked).toEqual([]);
});

test("inserts editable title and terms suggestions only when requested", async ({
  page,
}) => {
  const fixture = await install(page);
  await startOffer(page);
  await page.getByRole("radio", { name: "% off" }).check();
  await page.getByLabel("Shelter pet Guardian discount (%)").fill("20.5");
  await page.getByLabel("Everyone else discount (%)").fill("10.25");
  const title = page.getByLabel("Offer title");
  const useTitle = page.getByRole("button", { name: "Use suggested title" });
  await expect(title).toBeEmpty();
  await useTitle.click();
  await expect(title).toBeFocused();
  await expect(title).toHaveValue("20.5% off for shelter pet Guardians");
  await title.fill("20.5% off a dog bath");
  await expect(useTitle).toBeHidden();
  await page.getByLabel("Summary", { exact: true }).fill("Save on a bath.");
  await page.locator('input[name="standardPrice"]').fill("45.00");
  await continueButton(page).click();
  await fillWhen(page);
  await fillTerms(page);

  const terms = page.getByRole("textbox", { name: "Merchant terms" });
  const claimTerm = page.getByRole("button", {
    name: "Limit of 1 claim per Guardian.",
  });
  const placeTerm = page.getByRole("button", {
    name: "Valid at all business locations.",
  });
  await expect(terms).toHaveValue("Once per visit. Appointment required.");
  await claimTerm.focus();
  await page.keyboard.press("Enter");
  await expect(terms).toBeFocused();
  await expect(terms).toHaveValue(
    "Once per visit. Appointment required.\nLimit of 1 claim per Guardian.",
  );
  await expect(claimTerm).toHaveCount(0);
  await expect(placeTerm).toBeVisible();
  const edited = "Appointment required. Limit of 1 claim per Guardian.";
  await terms.fill(edited);
  await reviewOffer(page);
  const options = page.getByText("More options", { exact: true });
  await options.focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Details (optional)").fill("For dog baths.");
  await page.getByLabel("Disclosure (optional)").fill("Appointment required.");
  await expect(
    page.getByRole("button", { name: "Publish offer" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(
    page.getByRole("region", { name: "Offer preview" }),
  ).toBeVisible();
  expect(fixture.draft()).toMatchObject({
    title: "20.5% off a dog bath",
    terms: edited,
    details: "For dog baths.",
    disclosure: "Appointment required.",
  });
});

test("previews and schedules a group offer using separate eligibility tiers", async ({
  page,
}) => {
  const fixture = await install(page);
  await startOffer(page);
  await fillPercentOffer(page);
  await fillWhen(page, { start: "2099-07-01T09:00", end: "2099-07-31T17:00" });
  await fillTerms(page);
  // Owner decision 2026-12-15: once per Guardian unless the Partner changes it.
  await expect(
    page
      .getByRole("group", {
        name: "Each Guardian can use it once. Is that right?",
      })
      .getByRole("radio", { name: "Yes, once per Guardian" }),
  ).toBeChecked();
  await reviewOffer(page);
  const preview = page.getByRole("region", { name: "Offer preview" });
  await expect(preview.getByText("10.25% off", { exact: true })).toBeVisible();
  await expect(preview.getByText("20.5% off", { exact: true })).toBeVisible();
  await expect(preview.getByText("Grooming", { exact: true })).toBeVisible();
  await expect(
    preview.getByText("Once per visit. Appointment required."),
  ).toBeVisible();
  const publish = page.getByRole("button", { name: /Publish (offer|changes)/ });
  await expect(publish).toBeDisabled();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await publish.click();
  const receipt = page.getByRole("region", { name: "Offer scheduled" });
  await expect(receipt.getByText(/^Starts/)).toContainText("2099");
  await expect(
    receipt.getByRole("button", { name: "Manage offers" }),
  ).toBeVisible();
  await expect(
    receipt.getByRole("link", { name: "View public reward" }),
  ).toHaveCount(0);
  expect(fixture.publicReceiptReads()).toBe(0);
  expect(fixture.draft().benefits).toEqual({
    standard: { kind: "percent_off", percent_bps: 1025 },
    certified: { kind: "percent_off", percent_bps: 2050 },
  });
  expect(fixture.draft()).toMatchObject({
    per_guardian_limit: 1,
    per_pet_limit: null,
    availability_limit: null,
  });
  // A draft is saved on each Continue; the untouched Shelter donation step adds none.
  expect(fixture.requests).toEqual([
    "create_structured_offer",
    "save_structured_offer_draft",
    "save_structured_offer_draft",
    "save_structured_offer_draft",
    "preview_structured_offer",
    "acknowledge_structured_offer_terms",
    "publish_structured_offer",
  ]);
  await page.getByRole("button", { name: "Back to structured offers" }).click();
  await page
    .getByRole("button", { name: "View offer Grooming special" })
    .click();
  await expect(preview.getByText("20.5% off", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Publish (offer|changes)/ }),
  ).toHaveCount(0);
});

test("asks for double the discount and warns about wording while typing", async ({
  page,
}) => {
  await install(page);
  await startOffer(page);
  await page.getByRole("radio", { name: "% off" }).check();
  await page.getByLabel("Everyone else discount (%)").fill("15");
  await expect(page.getByText("30% or more here.")).toBeVisible();
  await page.getByLabel("Shelter pet Guardian discount (%)").fill("20");
  await nameOffer(page);
  await continueButton(page).click();
  await expect(page.getByRole("alert")).toContainText("at least double");
  await page.getByLabel("Shelter pet Guardian discount (%)").fill("30");
  await continueButton(page).click();
  await expectStep(page, "When and where", 3);
  await fillWhen(page);
  await page
    .getByRole("textbox", { name: "Merchant terms" })
    .fill("Call 248-555-0100");
  const warning = page.getByText("We would review this offer first");
  await expect(warning).toBeVisible();
  await expect(
    page.getByText("Remove phone numbers from the offer text."),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Merchant terms" })
    .fill("Once per visit");
  await expect(warning).toHaveCount(0);
});

test("a held offer says it is under review, not published", async ({
  page,
}) => {
  await install(page, { holdPublish: true });
  await percentOfferToReview(page);
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
  await expect(
    page.getByRole("heading", { name: "Offer sent for review" }),
  ).toBeFocused();
  await expect(
    page.getByText("Remove phone numbers from the offer text."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View public reward" }),
  ).toHaveCount(0);
});

test("leaves a refused publication as a draft and displays the returned blockers", async ({
  page,
}) => {
  await install(page, { refusePublish: true });
  await percentOfferToReview(page);
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
  await expect(page.getByRole("alert")).toContainText(
    "The selected catalog group is retired",
  );
  await expect(page.getByRole("alert")).toContainText(
    "Activate this market side before publishing",
  );
  await expect(
    page.getByRole("heading", { name: "Offer published" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Publish (offer|changes)/ }),
  ).toBeDisabled();
});

test("keeps edits on a revision refusal and reloads persisted fields on request", async ({
  page,
}) => {
  const fixture = await install(page);
  await startOffer(page, { scope: "items" });
  await page.getByRole("radio", { name: "A free item" }).check();
  await page
    .getByRole("group", { name: "What does everyone else get?" })
    .getByRole("radio", { name: "No offer" })
    .check();
  await page.getByLabel("Shelter pet Guardian reward quantity").fill("1");
  await page
    .getByRole("combobox", { name: "Reward item", exact: true })
    .selectOption(item.id);
  await nameOffer(page);
  await continueButton(page).click();
  await expectStep(page, "When and where", 3);
  await fillWhen(page);
  await fillTerms(page);
  await reviewOffer(page);
  const preview = page.getByRole("region", { name: "Offer preview" });
  await expect(
    preview.getByText("No benefit for this eligibility tier."),
  ).toBeVisible();
  await expect(preview.getByText("Get 1 free item (Nail trim)")).toBeVisible();
  expect(fixture.draft().scope).toEqual({ kind: "items", item_ids: [item.id] });
  // A teammate saves first; this editor's next save is refused as stale.
  fixture.makeStale();
  const steps = page.getByRole("navigation", { name: "Reward builder steps" });
  await steps.getByRole("button", { name: /The reward/ }).click();
  await expectStep(page, "The reward", 2);
  await page.getByLabel("Offer title").fill("My unsaved title");
  await continueButton(page).click();
  await expect(page.getByRole("alert")).toContainText("This draft changed");
  await expect(page.getByLabel("Offer title")).toHaveValue("My unsaved title");
  await expect(continueButton(page)).toBeDisabled();
  await page.getByRole("button", { name: "Reload saved draft" }).click();
  await expect(page.getByText("Step 1 of 6")).toBeAttached();
  await expect(page.getByRole("checkbox", { name: "Nail trim" })).toBeChecked();
  await steps.getByRole("button", { name: /The reward/ }).click();
  await expect(page.getByLabel("Offer title")).toHaveValue(
    "Changed by a teammate",
  );
});

test("a read-only member cannot create a structured offer", async ({
  page,
}) => {
  await install(page, { role: "member" });
  await page.goto(path);
  await expect(
    page.getByText("Your role can preview saved offers."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create structured offer" }),
  ).toHaveCount(0);
});

for (const width of [390, 768, 1280]) {
  test(`offer list shows readable status chips at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 950 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const cases = [
      {
        title: "First visit",
        status: "draft",
        version: "draft",
        label: "Draft",
        side: "pets",
        audience: "Pets",
      },
      {
        title: "Weekend special",
        status: "active",
        version: "published",
        label: "Live",
        side: "people",
        audience: "People",
      },
      {
        title: "Spring offer",
        status: "suspended",
        version: "paused",
        label: "Paused",
        side: "pets",
        audience: "Pets",
      },
      {
        title: "Winter offer",
        status: "expired",
        version: "expired",
        label: "Ended",
        side: "pets",
        audience: "Pets",
      },
    ] as const;
    await install(page, {
      listedOffers: cases.map(({ title, status, version, side }, index) => {
        const id = `17000000-0000-4000-8000-00000000032${index}`;
        const versionId = `18000000-0000-4000-8000-00000000032${index}`;
        return {
          id,
          title,
          status,
          image_path: null,
          market_side: side,
          current_version_id: versionId,
          versions: [
            {
              id: versionId,
              title,
              version_number: 1,
              status: version,
              ends_at: null,
            },
          ],
          scopes: [{ scope_kind: "all" }],
        };
      }),
    });
    await page.goto(path);

    const list = page.getByRole("region", { name: /^Structured offers/ });
    for (const { title, label, audience } of cases) {
      const row = list.getByRole("listitem").filter({
        has: page.getByRole("heading", { name: title, exact: true }),
      });
      await expect(row.locator(".managedOfferStatus")).toBeVisible();
      await expect(row.locator(".managedOfferStatus")).toHaveText(label);
      await expect(row.getByText(audience, { exact: true })).toBeVisible();
      const details = row.getByRole("button", { name: "Details for " + title });
      await expect(details).toHaveAttribute(
        "aria-expanded",
        String(width >= 640),
      );
      if (width < 640) {
        await expect(row.getByRole("button")).toHaveCount(2);
        await expect(row.getByRole("button").first()).toHaveText(
          label === "Draft"
            ? "Edit draft"
            : label === "Ended"
              ? "View offer"
              : "Edit offer",
        );
      }
    }
    await expect(list.getByText(/^(?:draft|participant)$/)).toHaveCount(0);
    expect(
      await list.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);

    await list.getByRole("button", { name: "Create structured offer" }).focus();
    await page.keyboard.press("Tab");
    await expect(
      list.getByRole("button", { name: "Edit draft First visit" }),
    ).toBeFocused();
    const audit = await new AxeBuilder({ page })
      .include(".structuredOfferPanel[aria-labelledby]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    await list.screenshot({ path: info.outputPath(`offer-list-${width}.png`) });
    if (width === 390) {
      const details = list.getByRole("button", {
        name: "Details for Weekend special",
      });
      await details.press("Enter");
      await expect(
        list.getByRole("button", { name: "Pause offer" }),
      ).toBeVisible();
      await expect(
        list.getByRole("button", { name: "Duplicate as draft" }),
      ).toHaveCount(1);
      await list.screenshot({
        path: info.outputPath("offer-expanded-390.png"),
      });
      await details.press("Space");
      await expect(details).toBeFocused();
      await expect(
        list.getByRole("button", { name: "Pause offer" }),
      ).toBeHidden();
    }
  });

  test(`preview exposes accessible names and keyboard publication at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 950 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const fixture = await install(page);
    await startOffer(page, { side: "people", scope: "all" });
    await page.getByRole("radio", { name: "Bundle deal" }).check();
    await page
      .getByRole("group", { name: "What does everyone else get?" })
      .getByRole("radio", { name: "A smaller reward" })
      .check();
    await page.getByLabel("Everyone else reward quantity").fill("2");
    await page.getByLabel("Purchase quantity").fill("3");
    await nameOffer(page);
    // The live card follows the unsaved values: a bar on phones, a rail from 768 px.
    const rail = page.getByRole("complementary", { name: "Live preview" });
    const bar = page.locator("details.rewardPreviewBar");
    if (width < 768) {
      await expect(rail).toBeHidden();
      await bar.locator("summary").click();
      await expect(
        bar.getByText("Buy 3, get 4 free", { exact: true }),
      ).toBeVisible();
    } else {
      await expect(bar).toBeHidden();
      await expect(
        rail.getByText("Buy 3, get 4 free", { exact: true }),
      ).toBeVisible();
    }
    await continueButton(page).click();
    await expectStep(page, "When and where", 3);
    await fillWhen(page);
    const help = page.getByRole("button", { name: "Help with merchant terms" });
    await help.focus();
    await page.keyboard.press("Enter");
    await expect(help).toHaveAttribute("aria-expanded", "true");
    await expect(
      page.getByText(/Include any requirements a Guardian/),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(help).toHaveAttribute("aria-expanded", "false");
    await expect(help).toBeFocused();
    await fillTerms(page, "people");
    // People rewards have no per-pet preset.
    const limit = page.getByRole("group", {
      name: "Each Guardian can use it once. Is that right?",
    });
    await expect(
      limit.getByRole("radio", { name: "Once per pet" }),
    ).toHaveCount(0);
    await limit.getByRole("radio", { name: "Set my own limits" }).check();
    await page.getByRole("button", { name: "Confirm and continue" }).focus();
    await page.keyboard.press("Enter");
    await expectStep(page, "Shelter donation (optional)", 5);
    await continueButton(page).focus();
    await page.keyboard.press("Enter");
    const form = page.getByRole("region", { name: "Structured offer builder" });
    const preview = form.getByRole("region", { name: "Offer preview" });
    await expectStep(page, "Review and publish", 6);
    const moreOptions = page.getByText("More options", { exact: true });
    await moreOptions.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Details (optional)")).toBeHidden();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Details (optional)")).toBeVisible();
    const destination = page.getByLabel("Destination link (optional)");
    const event = page.getByLabel("Event (optional)");
    await destination.fill("https://example.com/reward");
    await event.selectOption({ label: "Adoption fair" });
    const guardianLimit = page.getByLabel("Uses per Guardian (optional)");
    const totalLimit = page.getByLabel("Total uses available (optional)");
    // A People offer belongs to the account, so it has no per-pet limit.
    await expect(page.getByLabel("Uses per pet (optional)")).toHaveCount(0);
    await guardianLimit.fill("2");
    await totalLimit.fill("20");
    await page.getByRole("button", { name: "Save and preview" }).click();
    await expect(preview).toBeVisible();
    expect(fixture.draft()).toMatchObject({
      destination_url: "https://example.com/reward",
      event_id: "fixture-event",
      per_guardian_limit: 2,
      availability_limit: 20,
    });
    const accessibilityTree = await preview.ariaSnapshot();
    expect(accessibilityTree).toContain('region "Standard benefit"');
    expect(accessibilityTree).toContain(
      'region "Certified Shelter Pet benefit"',
    );
    expect(accessibilityTree).toContain("verified shelter adoption");
    await expect(
      preview.getByText("Buy 3, get 2 free", { exact: true }),
    ).toBeVisible();
    await expect(
      preview.getByText("Buy 3, get 4 free", { exact: true }),
    ).toBeVisible();
    await expect(
      preview.getByRole("region", { name: "Claim limits" }),
    ).toContainText("Uses per Guardian 2");
    expect(
      await form.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    await expect(preview).toHaveCSS("transition-duration", "0s");
    const audit = await new AxeBuilder({ page })
      .include(".structuredOfferPage")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    if (width === 390) {
      const confirmation = preview.page().locator("label", {
        has: page.getByRole("checkbox", {
          name: /I confirm the merchant terms/,
        }),
      });
      await confirmation.scrollIntoViewIfNeeded();
      const backToTop = page.getByRole("button", { name: "Back to top" });
      await expect(backToTop).toBeVisible();
      const [labelBox, buttonBox] = await Promise.all([
        confirmation.boundingBox(),
        backToTop.boundingBox(),
      ]);
      expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(buttonBox!.x);
    }
    await preview.screenshot({
      path: info.outputPath(`offer-preview-${width}.png`),
    });
    await moreOptions.focus();
    for (const field of [destination, event, guardianLimit, totalLimit]) {
      await page.keyboard.press("Tab");
      await expect(field).toBeFocused();
    }
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Details (optional)")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Disclosure (optional)")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      form.getByRole("checkbox", { name: /I confirm the merchant terms/ }),
    ).toBeFocused();
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await expect(
      form.getByRole("button", { name: "Back", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      form.getByRole("button", { name: /Publish (offer|changes)/ }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Offer published" }),
    ).toBeFocused();
    const receipt = page.getByRole("region", { name: "Offer published" });
    await expect(
      receipt.getByRole("link", { name: "View public reward" }),
    ).toHaveAttribute("href", `/offers/structured/${offerId}`);
    await expect(
      receipt.getByRole("button", { name: "Manage offers" }),
    ).toBeVisible();
  });
}

for (const width of [390, 768, 1280]) {
  for (const { shape, label, value, shown, benefit } of [
    {
      shape: "% off",
      label: "Shelter pet Guardian discount (%)",
      value: "25",
      shown: "25% off",
      benefit: { kind: "percent_off", percent_bps: 2500 },
    },
    {
      shape: "$ off",
      label: "Shelter pet Guardian discount (USD)",
      value: "7.5",
      shown: "$7.50 off",
      benefit: {
        kind: "amount_off",
        amount_minor: 750,
        currency_code: "USD",
      },
    },
  ]) {
    test(`offers ${shape} to shelter pets only by keyboard at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 950 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const fixture = await install(page);
      await startOffer(page);
      await page.getByRole("radio", { name: shape }).check();
      const others = page.getByRole("group", {
        name: "What does everyone else get?",
      });
      const smaller = others.getByRole("radio", { name: "A smaller reward" });
      // A smaller reward stays the default for a discount.
      await expect(smaller).toBeChecked();
      await smaller.focus();
      await page.keyboard.press("ArrowDown");
      await expect(
        others.getByRole("radio", { name: "No offer" }),
      ).toBeChecked();
      await expect(page.getByLabel(/^Everyone else /)).toHaveCount(0);
      await expect(
        page.getByText("Only they can claim this reward."),
      ).toBeVisible();
      await page.getByLabel(label).fill(value);
      await nameOffer(page);
      const audit = await new AxeBuilder({ page })
        .include(".structuredOfferPage")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
      await continueButton(page).click();
      await expectStep(page, "When and where", 3);
      await fillWhen(page);
      await fillTerms(page);
      await reviewOffer(page);
      const preview = page.getByRole("region", { name: "Offer preview" });
      await expect(
        preview.getByText("Certified Shelter Pets only", { exact: true }),
      ).toBeVisible();
      await expect(preview.getByText(shown, { exact: true })).toBeVisible();
      await expect(
        preview.getByRole("region", { name: "Standard benefit" }),
      ).toContainText("No benefit for this eligibility tier.");
      expect(fixture.draft()).toMatchObject({
        reward_form: "certified_only",
        benefits: { standard: null, certified: benefit },
      });

      // The saved choice reopens unchanged.
      await page
        .getByRole("button", { name: "Back to structured offers" })
        .click();
      await page.getByRole("button", { name: /^Edit draft/ }).click();
      await continueButton(page).click();
      await expectStep(page, "The reward", 2);
      await expect(
        others.getByRole("radio", { name: "No offer" }),
      ).toBeChecked();
      await expect(page.getByLabel(label)).toHaveValue(value);
    });
  }

  test(`managed list says who an offer is for and what is left at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 950 });
    await install(page, {
      listedOffers: [
        {
          id: offerId,
          title: "Shelter bath",
          status: "active",
          image_path: null,
          market_side: "pets",
          current_version_id: versionId,
          versions: [
            {
              id: versionId,
              title: "Shelter bath",
              version_number: 1,
              status: "published",
              ends_at: null,
              per_user_limit: 1,
              per_pet_limit: null,
              availability_limit: 20,
            },
          ],
          scopes: [{ scope_kind: "all" }],
        },
      ],
      listedRewards: [
        { offer_version_id: versionId, reward_form: "certified_only" },
      ],
      listedCounts: [
        {
          offer_id: offerId,
          claimed_count: 11,
          redeemed_count: 8,
          remaining_count: 12,
        },
      ],
    });
    await page.goto(path);
    const row = page
      .getByRole("region", { name: /^Structured offers/ })
      .getByRole("listitem");
    await expect(row.getByText("12 of 20 left")).toBeVisible();
    if (width < 640) {
      await expect(row.getByText("Limit per Guardian: 1")).toBeHidden();
      await row
        .getByRole("button", { name: "Details for Shelter bath" })
        .click();
    }
    for (const fact of [
      "Pets",
      "Certified shelter pets only",
      "Limit per Guardian: 1",
      "11 claimed",
      "8 used",
      "12 of 20 left",
    ])
      await expect(row.getByText(fact, { exact: true })).toBeVisible();
    expect(
      await row.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    const audit = await new AxeBuilder({ page })
      .include(".structuredOfferPanel[aria-labelledby]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
  });
}

for (const publicReceipt of ["missing", "superseded"] as const) {
  test(`returns to management when the public reward is ${publicReceipt}`, async ({
    page,
  }) => {
    await install(page, { publicReceipt });
    await percentOfferToReview(page);
    await page
      .getByRole("checkbox", { name: /I confirm the merchant terms/ })
      .check();
    const publicRead = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith(
        "/rpc/public_structured_offers",
      ),
    );
    await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
    await (await publicRead).finished();
    const receipt = page.getByRole("region", { name: "Offer published" });
    await expect(
      receipt.getByRole("link", { name: "View public reward" }),
    ).toHaveCount(0);
    await receipt.getByRole("button", { name: "Manage offers" }).click();
    await expect(
      page.getByRole("region", { name: "Structured offers" }),
    ).toBeVisible();
  });
}

test("shows one primary action per step and fits a 360 px phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await install(page);
  const primaries = page.locator(
    ".structuredOfferPage .sp-btn--primary:visible, .structuredOfferPage .sp-btn--publish:visible",
  );
  const fits = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    );
  await startOffer(page);
  await expect(primaries).toHaveCount(1);
  await fillPercentOffer(page);
  await expect(primaries).toHaveCount(1);
  expect(await fits()).toBe(true);
  await fillWhen(page);
  await expect(primaries).toHaveCount(1);
  expect(await fits()).toBe(true);
  await fillTerms(page);
  await reviewOffer(page);
  await expect(primaries).toHaveCount(1);
  await expect(primaries).toHaveText("Publish offer");
  expect(await fits()).toBe(true);
});

test("manages cover media, a separate duplicate, pause, resume, and a live revision", async ({
  page,
}) => {
  const fixture = await install(page);
  await percentOfferToReview(page);
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: /Publish (offer|changes)/ }).click();
  await expect(
    page.getByRole("heading", { name: "Offer published" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to structured offers" }).click();
  await page
    .getByText("Cover photo for Grooming special", { exact: true })
    .click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: Buffer.from([1, 2, 3]),
  });
  await expect(page.getByText("Photo uploaded and attached.")).toBeVisible();
  const pause = page.getByRole("button", { name: "Pause offer" });
  await pause.click();
  const pauseDialog = page.getByRole("dialog", {
    name: "Confirm pausing Grooming special",
  });
  await pauseDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(pause).toBeFocused();
  expect(fixture.requests).not.toContain("set_structured_offer_status");
  await pause.click();
  await pauseDialog
    .getByRole("button", { name: "Confirm pause offer" })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Offer paused." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Resume offer" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Offer resumed." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Duplicate as draft" }).click();
  const steps = page.getByRole("navigation", { name: "Reward builder steps" });
  await steps.getByRole("button", { name: /The reward/ }).click();
  await expect(page.getByLabel("Offer title")).toHaveValue("Grooming special");
  await expect(continueButton(page)).toBeEnabled();
  expect(
    fixture.requests.filter((name) => name === "create_structured_offer"),
  ).toHaveLength(1);
  await page.getByRole("button", { name: "Back to structured offers" }).click();
  await page.getByRole("button", { name: "Edit offer" }).click();
  await steps.getByRole("button", { name: /The reward/ }).click();
  await expect(page.getByLabel("Offer title")).toHaveValue("Grooming special");
  expect(fixture.requests).toContain("start_structured_offer_revision");
  expect(fixture.requests).toContain("set_partner_offer_image_path");
});

test("requires a separate confirmation to end an offer", async ({ page }) => {
  const fixture = await install(page);
  await percentOfferToReview(page);
  await page.getByRole("button", { name: "Back to structured offers" }).click();
  const end = page.getByRole("button", { name: "End offer", exact: true });
  await end.click();
  const confirm = page.getByRole("dialog", {
    name: "Confirm ending Grooming special",
  });
  await expect(confirm).toBeVisible();
  expect(fixture.requests).not.toContain("set_structured_offer_status");
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await expect(end).toBeFocused();
  expect(fixture.requests).not.toContain("set_structured_offer_status");
  await end.click();
  await confirm.getByRole("button", { name: "Confirm end offer" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Offer ended." }),
  ).toBeVisible();
});

test("keeps retired rows out of structured management", async ({ page }) => {
  await install(page, { endedLegacyRow: true });
  await page.goto(path);
  await expect(page.getByText("No structured offers yet.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Retired seasonal offer" }),
  ).toHaveCount(0);
});

test("retries a refused offer list", async ({ page }) => {
  const fixture = await install(page, { refuseListOnce: true });
  await page.goto(path);
  await expect(page.getByRole("alert")).toContainText(
    "We couldn’t load the catalog and structured offers",
  );
  fixture.allowList();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("button", { name: "Create structured offer" }),
  ).toBeVisible();
});

test("guards duplicate draft submissions and reuses the request ID on retry", async ({
  page,
}) => {
  let release!: () => void;
  const delay = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fixture = await install(page, {
    refuseCreateOnce: true,
    createDelay: delay,
  });
  await page.goto(path);
  await page.getByRole("button", { name: "Create structured offer" }).click();
  await page.getByRole("radio", { name: sideLabels.pets }).check();
  await continueButton(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect.poll(() => fixture.requestIds.length).toBe(1);
  release();
  await expect(page.getByRole("alert")).toContainText(
    "Some offer details were refused",
  );
  await continueButton(page).click();
  await expectStep(page, "The reward", 2);
  expect(fixture.requestIds).toEqual([
    fixture.requestIds[0],
    fixture.requestIds[0],
  ]);
});

test("refuses invalid claim limits and saves a certified-only buy-X reward", async ({
  page,
}) => {
  const fixture = await install(page);
  await startOffer(page, { side: "people", scope: "all" });
  await page.getByRole("radio", { name: "Bundle deal" }).check();
  await page
    .getByRole("group", { name: "What does everyone else get?" })
    .getByRole("radio", { name: "No offer" })
    .check();
  await page.getByLabel("Purchase quantity").fill("5");
  await page.getByLabel("Shelter pet Guardian reward quantity").fill("2");
  await nameOffer(page);
  await continueButton(page).click();
  await expectStep(page, "When and where", 3);
  await fillWhen(page);
  await fillTerms(page, "people");
  const limit = page.getByRole("group", {
    name: "Each Guardian can use it once. Is that right?",
  });
  await limit.getByRole("radio", { name: "Set my own limits" }).check();
  await reviewOffer(page);
  await page.getByLabel("Uses per Guardian (optional)").fill("1.5");
  const sent = fixture.requests.length;
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Uses per Guardian must be a whole number",
  );
  expect(fixture.requests).toHaveLength(sent);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await limit.getByRole("radio", { name: "Unlimited" }).check();
  await reviewOffer(page);
  await expect(
    page.getByRole("region", { name: "Offer preview" }),
  ).toContainText("Buy 5, get 2 free");
  expect(fixture.draft()).toMatchObject({
    per_guardian_limit: null,
    per_pet_limit: null,
    availability_limit: null,
    benefits: { standard: null, certified: { buy_quantity: 5 } },
  });
});

test("saves a partial draft with whole-catalog scope before publication is available", async ({
  page,
}) => {
  const fixture = await install(page);
  await page.goto(path);
  await page.getByRole("button", { name: "Create structured offer" }).click();
  await page.getByRole("radio", { name: sideLabels.pets }).check();
  await expect(
    page.getByRole("radio", { name: scopeLabels.all }),
  ).toBeChecked();
  await continueButton(page).click();
  await expectStep(page, "The reward", 2);
  await page.getByLabel("Offer title").fill("Draft in progress");
  await expect(
    page.getByRole("button", { name: /Publish (offer|changes)/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
  expect(fixture.draft()).toMatchObject({
    title: "Draft in progress",
    scope: { kind: "all" },
  });
  // Continue checks the step before it saves anything.
  const sent = fixture.requests.length;
  await continueButton(page).click();
  await expect(page.getByRole("alert")).toContainText(
    "Choose what people get.",
  );
  await expect(page.getByRole("alert")).toBeFocused();
  expect(fixture.requests).toHaveLength(sent);
  await page
    .getByRole("navigation", { name: "Reward builder steps" })
    .getByRole("button", { name: /Who it’s for/ })
    .click();
  await expect(
    page.getByRole("heading", { name: "Who it’s for" }),
  ).toBeFocused();
});

/** The review screenshots of issue 607 go to this folder when it is set. */
async function addressShot(page: Page, name: string) {
  if (process.env.SA1_SHOTS)
    await page.screenshot({
      path: `${process.env.SA1_SHOTS}/${name}-390.png`,
      fullPage: true,
    });
}

async function saveAddress(page: Page) {
  const address = page.getByRole("group", { name: "Pawtner address" });
  await address.getByLabel("Street address").fill("215 S Main St");
  await address.getByLabel("City").fill("Royal Oak");
  await address.getByLabel("State").fill("mi");
  await address.getByLabel("ZIP code").fill("48067");
  await address.getByRole("button", { name: "Save and show address" }).click();
}

test("an in-store offer waits for the shop address", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await install(page, { locations: [] });
  await percentOfferToReview(page);
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  const publish = page.getByRole("button", { name: "Publish offer" });
  await expect(
    page.getByRole("heading", { name: "Where is your Pawtner location?" }),
  ).toBeVisible();
  await expect(publish).toBeDisabled();
  await addressShot(page, "builder-address-needed");
  await saveAddress(page);
  await expect(
    page.getByRole("heading", { name: "Where is your Pawtner location?" }),
  ).toHaveCount(0);
  await publish.click();
  await expect(
    page.getByRole("region", { name: "Offer published" }),
  ).toBeVisible();
  expect(fixture.requests).toContain("publish_structured_offer");
});

test("a shop with a live offer and no address is asked for it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, {
    locations: [],
    listedOffers: [
      {
        id: offerId,
        title: "Shelter bath",
        status: "active",
        image_path: null,
        market_side: "pets",
        current_version_id: versionId,
        versions: [
          {
            id: versionId,
            title: "Shelter bath",
            version_number: 1,
            status: "published",
            ends_at: null,
          },
        ],
        scopes: [{ scope_kind: "all" }],
      },
    ],
    listedCounts: [],
  });
  await page.goto(path);
  await expect(
    page.getByText("Your live offers don’t show an address"),
  ).toBeVisible();
  const audit = await new AxeBuilder({ page })
    .include(".shopAddressForm")
    .analyze();
  expect(audit.violations).toEqual([]);
  await addressShot(page, "live-offer-prompt");
  await saveAddress(page);
  await expect(
    page.getByText("Address saved. It shows on your offers."),
  ).toBeVisible();
});
