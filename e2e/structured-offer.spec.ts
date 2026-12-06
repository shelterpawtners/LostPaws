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
    staleSave = false,
    role = "owner",
    legacy = false,
    refuseConversion = false,
    refuseListOnce = false,
    refuseCreateOnce = false,
    createDelay,
  }: {
    refusePublish?: boolean;
    staleSave?: boolean;
    role?: string;
    legacy?: boolean;
    refuseConversion?: boolean;
    refuseListOnce?: boolean;
    refuseCreateOnce?: boolean;
    createDelay?: Promise<void>;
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
  let hasLegacy = legacy;
  const requests: string[] = [];
  const requestIds: string[] = [];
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
          if (
            hasLegacy &&
            !query.get("select")?.includes("offer_market_sides(")
          ) {
            await json(
              route,
              {
                code: "42703",
                message: "column offers.market_side does not exist",
              },
              400,
            );
            return true;
          }
          const current: Omit<ManagedOffer, "side"> = {
            id: offerId,
            title: draft.title ?? "Legacy grooming special",
            status: hasLegacy ? "active" : offerStatus,
            classification: "partner_published",
            image_path: imagePath,
            current_version_id: versionId,
            versions: [
              {
                id: versionId,
                title: draft.title ?? "Legacy grooming special",
                version_number: 1,
                status: hasLegacy
                  ? "published"
                  : (status as ManagedOffer["versions"][number]["status"]),
                ends_at: null,
              },
            ],
          };
          await json(
            route,
            hasLegacy
              ? [{ ...current, offer_market_sides: null }]
              : revision
                ? [{ ...current, market_side: side }]
                : [],
          );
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
          await json(route, [{ reward_form: draft.reward_form }]);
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
        case "offer_locations":
          await json(route, [{ applicability: draft.applicability }]);
          return true;
        default:
          return false;
      }
    }
    if (method !== "POST" || !url.startsWith("/rest/v1/rpc/")) return false;
    const args = route.request().postDataJSON();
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
      case "convert_legacy_offer": {
        const request: StructuredOfferOperations["convert_legacy_offer"]["args"] =
          args;
        expect(request.p_offer_id).toBe(offerId);
        if (refuseConversion) {
          await json(
            route,
            { code: "42501", message: "Offer not found or not authorized" },
            403,
          );
          return true;
        }
        hasLegacy = false;
        side = request.p_market_side;
        draft = {
          title: "Legacy grooming special",
          summary: "Existing offer text",
          terms: "Existing appointment terms",
          scope: { kind: "all" },
          applicability: "online",
        };
        revision = 1;
        offerStatus = "suspended";
        await json(route, [
          {
            offer_id: offerId,
            offer_version_id: versionId,
            version_number: 1,
            draft_revision: revision,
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
        if (staleSave) {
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
    draft: () => draft,
    allowList: () => {
      refuseList = false;
    },
  };
}

async function startOffer(page: Page, { side = "pets", scope = "group" } = {}) {
  await page.goto(path);
  await page.getByRole("button", { name: "Create structured offer" }).click();
  await page
    .getByRole("combobox", { name: "Market side", exact: true })
    .selectOption(side);
  await page.getByRole("combobox", { name: "Offer scope" }).selectOption(scope);
  if (scope === "group")
    await page
      .getByRole("combobox", { name: "Catalog group", exact: true })
      .selectOption(group.id);
  if (scope === "items")
    await page.getByRole("checkbox", { name: item.display_name }).check();
  await page.getByLabel("Offer title").fill("Grooming special");
  await page.getByLabel("Summary", { exact: true }).fill("Save on a service.");
  await page
    .getByLabel("Merchant terms", { exact: true })
    .fill("Once per visit. Appointment required.");
  if (side === "pets")
    await page
      .getByLabel("Redemption instructions", { exact: true })
      .fill("Tell us before checkout.");
}

async function fillPercentOffer(page: Page) {
  await page
    .getByRole("combobox", { name: "Reward form" })
    .selectOption("greater_value");
  await page
    .getByRole("combobox", { name: "Benefit type" })
    .selectOption("percent_off");
  await page.getByLabel("Standard discount (%)").fill("10.25");
  await page.getByLabel("Certified discount (%)").fill("20.5");
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => {
  expect(blocked).toEqual([]);
});

test("previews and schedules a group offer using separate eligibility tiers", async ({
  page,
}) => {
  const fixture = await install(page);
  await startOffer(page);
  await fillPercentOffer(page);
  await page.getByLabel("Starts (optional)").fill("2099-07-01T09:00");
  await page.getByLabel("Ends (optional)").fill("2099-07-31T17:00");
  await page.getByRole("button", { name: "Save and preview" }).click();
  const preview = page.getByRole("region", { name: "Offer preview" });
  await expect(preview.getByText("10.25% off", { exact: true })).toBeVisible();
  await expect(preview.getByText("20.5% off", { exact: true })).toBeVisible();
  await expect(preview.getByText("Grooming", { exact: true })).toBeVisible();
  await expect(
    preview.getByText("Once per visit. Appointment required."),
  ).toBeVisible();
  await expect(
    preview.getByRole("button", { name: "Publish offer" }),
  ).toBeDisabled();
  await preview
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await preview.getByRole("button", { name: "Publish offer" }).click();
  await expect(
    page.getByRole("heading", { name: "Offer scheduled" }),
  ).toBeVisible();
  expect(fixture.draft().benefits).toEqual({
    standard: { kind: "percent_off", percent_bps: 1025 },
    certified: { kind: "percent_off", percent_bps: 2050 },
  });
  expect(fixture.requests).toEqual([
    "create_structured_offer",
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
    preview.getByRole("button", { name: "Publish offer" }),
  ).toHaveCount(0);
});

test("leaves a refused publication as a draft and displays the returned blockers", async ({
  page,
}) => {
  await install(page, { refusePublish: true });
  await startOffer(page);
  await fillPercentOffer(page);
  await page.getByRole("button", { name: "Save and preview" }).click();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: "Publish offer" }).click();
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
    page.getByRole("button", { name: "Publish offer" }),
  ).toBeDisabled();
});

test("keeps edits on a revision refusal and reloads persisted fields on request", async ({
  page,
}) => {
  const fixture = await install(page, { staleSave: true });
  await startOffer(page, { scope: "items" });
  await page
    .getByRole("combobox", { name: "Reward form" })
    .selectOption("certified_only");
  await page
    .getByRole("combobox", { name: "Benefit type" })
    .selectOption("free_item");
  await page.getByLabel("Certified reward quantity").fill("1");
  await page
    .getByRole("combobox", { name: "Reward item", exact: true })
    .selectOption(item.id);
  await page.getByRole("button", { name: "Save and preview" }).click();
  const preview = page.getByRole("region", { name: "Offer preview" });
  await expect(
    preview.getByText("No benefit for this eligibility tier."),
  ).toBeVisible();
  await expect(preview.getByText("Get 1 free item (Nail trim)")).toBeVisible();
  expect(fixture.draft().scope).toEqual({ kind: "items", item_ids: [item.id] });
  await page.getByLabel("Offer title").fill("My unsaved title");
  await expect(preview).toHaveCount(0);
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(page.getByRole("alert")).toContainText("This draft changed");
  await expect(page.getByLabel("Offer title")).toHaveValue("My unsaved title");
  await page.getByRole("button", { name: "Reload saved draft" }).click();
  await expect(page.getByLabel("Offer title")).toHaveValue(
    "Changed by a teammate",
  );
  await expect(page.getByRole("checkbox", { name: "Nail trim" })).toBeChecked();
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
  test(`preview exposes accessible names and keyboard publication at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 950 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await install(page);
    await startOffer(page, { side: "people", scope: "all" });
    const help = page.getByRole("button", { name: "Help with merchant terms" });
    await help.focus();
    await page.keyboard.press("Enter");
    await expect(help).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/Explain who can use the offer/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(help).toHaveAttribute("aria-expanded", "false");
    await expect(help).toBeFocused();
    await page
      .getByRole("combobox", { name: "Reward form" })
      .selectOption("doubled");
    await page
      .getByRole("combobox", { name: "Benefit type" })
      .selectOption("buy_x_get_y");
    await page.getByLabel("Standard reward quantity").fill("2");
    await page.getByLabel("Purchase quantity").fill("3");
    await page.getByLabel("Claims per Guardian (optional)").fill("2");
    await page.getByLabel("Total claims available (optional)").fill("20");
    await page.getByRole("button", { name: "Save and preview" }).focus();
    await page.keyboard.press("Enter");
    const form = page.getByRole("region", { name: "Structured offer builder" });
    const preview = form.getByRole("region", { name: "Offer preview" });
    await expect(
      preview.getByRole("heading", { name: "Offer preview" }),
    ).toBeFocused();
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
    ).toContainText("Claims per Guardian 2");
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
      const confirmation = preview.locator("label", {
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
    await page.keyboard.press("Tab");
    await expect(preview.getByRole("checkbox")).toBeFocused();
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await expect(
      preview.getByRole("button", { name: "Publish offer" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Offer published" }),
    ).toBeFocused();
  });
}

for (const width of [390, 768, 1280]) {
  test(`opens a converted business offer as a draft at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 950 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const fixture = await install(page, { legacy: true });
    await page.goto(path);
    const move = page.locator("summary").filter({
      hasText: "Move Legacy grooming special to the new offer format",
    });
    await move.press("Enter");
    const sides = page.getByRole("combobox", {
      name: "Market side for Legacy grooming special",
    });
    await expect(sides).toBeVisible();
    await sides.selectOption("people");
    await page
      .getByRole("button", { name: "Move to the new offer format" })
      .press("Enter");
    await expect(page.getByLabel("Offer title")).toHaveValue(
      "Legacy grooming special",
    );
    await expect(
      page.getByRole("textbox", { name: "Merchant terms", exact: true }),
    ).toHaveValue("Existing appointment terms");
    await expect(
      page.getByRole("region", { name: "Market side and catalog" }),
    ).toContainText("Market side People");
    await expect(
      page.getByRole("combobox", { name: "Market side", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("combobox", { name: "Offer scope" }),
    ).toHaveValue("all");
    expect(fixture.requests).toEqual(["convert_legacy_offer"]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(
      (await new AxeBuilder({ page }).include(".structuredOfferPage").analyze())
        .violations,
    ).toEqual([]);
    await expect(page.locator(".structuredOfferPage button").first()).toHaveCSS(
      "transition-duration",
      "0s",
    );
    await page.screenshot({
      path: info.outputPath(`r3-converted-draft-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
  });
}

test("shows a refused conversion and leaves the legacy offer available to retry", async ({
  page,
}) => {
  const fixture = await install(page, { legacy: true, refuseConversion: true });
  await page.goto(path);
  await page
    .getByText("Move Legacy grooming special to the new offer format", {
      exact: true,
    })
    .click();
  await page
    .getByRole("combobox", { name: "Market side for Legacy grooming special" })
    .selectOption("pets");
  await page
    .getByRole("button", { name: "Move to the new offer format" })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "your role can’t make this change",
  );
  await expect(page.getByLabel("Offer title")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Move to the new offer format" }),
  ).toBeEnabled();
  expect(fixture.requests).toEqual(["convert_legacy_offer"]);
});

test("manages cover media, a separate duplicate, pause, resume, and a live revision", async ({
  page,
}) => {
  const fixture = await install(page);
  await startOffer(page);
  await fillPercentOffer(page);
  await page.getByRole("button", { name: "Save and preview" }).click();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: "Publish offer" }).click();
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
  await page.getByRole("button", { name: "Pause offer" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Offer paused." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Resume offer" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Offer resumed." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Duplicate as draft" }).click();
  await expect(page.getByLabel("Offer title")).toHaveValue("Grooming special");
  await expect(
    page.getByRole("button", { name: "Save and preview" }),
  ).toBeEnabled();
  expect(
    fixture.requests.filter((name) => name === "create_structured_offer"),
  ).toHaveLength(1);
  await page.getByRole("button", { name: "Back to structured offers" }).click();
  await page.getByRole("button", { name: "Start revision" }).click();
  await expect(page.getByLabel("Offer title")).toHaveValue("Grooming special");
  expect(fixture.requests).toContain("start_structured_offer_revision");
  expect(fixture.requests).toContain("set_partner_offer_image_path");
});

test("requires a separate confirmation to end an offer", async ({ page }) => {
  const fixture = await install(page);
  await startOffer(page);
  await fillPercentOffer(page);
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(
    page.getByRole("region", { name: "Offer preview" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to structured offers" }).click();
  await page.getByRole("button", { name: "End offer", exact: true }).click();
  const confirm = page.getByRole("group", {
    name: "Confirm ending Grooming special",
  });
  await expect(confirm).toBeVisible();
  expect(fixture.requests).not.toContain("set_structured_offer_status");
  await confirm.getByRole("button", { name: "Confirm end offer" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Offer ended." }),
  ).toBeVisible();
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
  await startOffer(page);
  await fillPercentOffer(page);
  await page
    .getByRole("button", { name: "Save and preview" })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect.poll(() => fixture.requestIds.length).toBe(1);
  release();
  await expect(page.getByRole("alert")).toContainText(
    "Some offer details were refused",
  );
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(
    page.getByRole("region", { name: "Offer preview" }),
  ).toBeVisible();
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
  await page
    .getByRole("combobox", { name: "Reward form" })
    .selectOption("certified_only");
  await page
    .getByRole("combobox", { name: "Benefit type" })
    .selectOption("buy_x_get_y");
  await page.getByLabel("Purchase quantity").fill("5");
  await page.getByLabel("Certified reward quantity").fill("2");
  await page.getByLabel("Claims per pet (optional)").fill("1.5");
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Claims per pet must be a whole number",
  );
  expect(fixture.requests).toEqual([]);
  await page.getByLabel("Claims per pet (optional)").clear();
  await page.getByRole("button", { name: "Save and preview" }).click();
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
