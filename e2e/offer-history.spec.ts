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

const petId = "10000000-0000-4000-8000-000000000407";
const otherPetId = "10000000-0000-4000-8000-000000000408";
const offerId = "20000000-0000-4000-8000-000000000407";
const versionId = "30000000-0000-4000-8000-000000000407";
const org = {
  id: "40000000-0000-4000-8000-000000000407",
  public_name: "Synthetic business",
  status: "active",
  organization_type: "pet_business",
};
const when = "2026-12-06T12:00:00Z";

async function install(page: Page) {
  let pageAttempts = 0;
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    if (path.startsWith("/storage/")) {
      await route.fulfill(
        path.endsWith(".webp")
          ? {
              contentType: "image/webp",
              path: "public/images/placeholder/petbiz-hero.webp",
            }
          : {
              contentType: "image/svg+xml",
              body: '<svg xmlns="http://www.w3.org/2000/svg" width="380" height="100"><rect width="380" height="100" rx="16" fill="navy"/><text x="190" y="62" font-family="sans-serif" font-size="34" text-anchor="middle" fill="white">EXAMPLE LOGO</text></svg>',
            },
      );
      return true;
    }
    const name = path.split("/").at(-1) ?? "";
    if (method === "POST") {
      const respond = async (rows: unknown, status = 200) => {
        await json(route, rows, status);
        return true;
      };
      if (name === "pawsport_offer_history") {
        const args = route.request().postDataJSON();
        const claim = {
          claimed_at: when,
          status: "claimed",
          display_state: "claimed",
          business_name: "Synthetic business",
          offer_terms: "Original terms are still honored.",
          offer_open_ended: true,
          offer_ends_at: null,
          available_until: "2026-12-31T12:00:00Z",
          tier_applied: "standard",
          benefit: { kind: "percent_off", percent_bps: 1000 },
        };
        if (args.p_attribution === "household") {
          expect(args.p_pet_id).toBeUndefined();
          return respond([
            {
              ...claim,
              claim_id: "household-claim",
              pet_id: otherPetId,
              attribution: "household",
              offer_title: "Household offer",
            },
          ]);
        }
        expect(args.p_attribution).toBe("pet");
        expect(args.p_pet_id).toBe(petId);
        expect(args.p_limit).toBe(26);
        const petClaim = {
          ...claim,
          attribution: "pet",
          pet_id: petId,
          pet_name: "Juniper",
        };
        if (args.p_before) {
          expect(args.p_before).toBe(when);
          expect(args.p_before_claim_id).toBe("claim-24");
          pageAttempts += 1;
          if (pageAttempts === 1) {
            return respond({ message: "Synthetic paging failure" }, 400);
          }
          return respond([
            {
              ...petClaim,
              claim_id: "claim-25",
              display_state: "disputed",
              offer_title: "Older disputed offer",
            },
          ]);
        }
        return respond(
          Array.from({ length: 26 }, (_, index) => ({
            ...petClaim,
            claim_id: `claim-${index}`,
            offer_title:
              index === 0
                ? "Original pet offer"
                : index === 1
                  ? "Redeemed pet offer"
                  : `Pet offer ${index}`,
            ...(index === 1
              ? { display_state: "redeemed", redeemed_at: when }
              : {}),
          })),
        );
      }
      if (name === "pawsport_offer_summary") {
        const args = route.request().postDataJSON();
        if (args.p_pet_id) expect(args.p_pet_id).toBe(petId);
        return respond([
          {
            open_claims: 25,
            redeemed: 3,
            expired: 0,
            household_redeemed: 2,
            pet_redeemed: 1,
          },
        ]);
      }
      if (name === "structured_offer_history") {
        await json(route, [
          {
            offer_version_id: versionId,
            version_number: 2,
            is_current: true,
            created_at: when,
            created_by_name: "Sam",
            created_by_kind: "member",
            published_at: when,
            changed_fields: ["terms", "ends_at"],
          },
        ]);
        return true;
      }
      if (name === "structured_offer_change_events") {
        await json(route, [
          {
            occurred_at: when,
            action: "structured_offer.publish",
            actor_kind: "member",
            actor_name: "Sam",
          },
        ]);
        return true;
      }
      return false;
    }
    if (method !== "GET" || !path.startsWith("/rest/v1/")) return false;
    const tables: Record<string, unknown[]> = {
      guardianships: [
        {
          relationship: "primary",
          pets: {
            id: petId,
            name: "Juniper",
            species: "dog",
            weight_minor: null,
          },
        },
      ],
      organization_memberships: [{ role: "owner", organizations: org }],
      organizations: [{ logo_path: "synthetic/logo.svg" }],
      organization_market_sides: [{ market_side: "pets", status: "active" }],
      offers: [
        {
          id: offerId,
          title: "Managed offer",
          market_side: "pets",
          status: "active",
          current_version_id: versionId,
          image_path: "synthetic/cover.webp",
          versions: [
            {
              id: versionId,
              title: "Managed offer",
              status: "published",
              version_number: 2,
            },
          ],
        },
      ],
    };
    const rows = tables[name] ?? [];
    await json(
      route,
      route.request().headers().accept?.includes("vnd.pgrst.object")
        ? (rows[0] ?? null)
        : rows,
    );
    return true;
  });
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await install(page);
});
test.afterEach(() => expect(blocked).toEqual([]));

test("Guardian sees frozen terms for this pet and separate household claims", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pets/" + petId);
  const petClaim = page
    .getByRole("article")
    .filter({ hasText: "Original pet offer" });
  await petClaim.getByText("As claimed", { exact: true }).click();
  await expect(
    petClaim.getByText("Original terms are still honored."),
  ).toBeVisible();
  await expect(petClaim.getByText("10% off")).toBeVisible();
  await expect(petClaim.getByText("No expiration")).toBeVisible();
  await expect(page.getByText("Other pet only")).toHaveCount(0);
  await expect(
    page.getByText("Household offer", { exact: true }),
  ).toBeVisible();
});

test("Guardian history pages by both keys and retries without losing loaded claims", async ({
  page,
}) => {
  await page.goto("/pets/" + petId);
  const pet = page.getByRole("region", { name: "Pet offers", exact: true });
  await expect(
    pet.getByText(/Available until .*December 31, 2026/).first(),
  ).toBeVisible();
  const redemption = pet
    .getByRole("article")
    .filter({ hasText: "Redeemed pet offer" });
  await expect(redemption.getByText("Redeemed", { exact: true })).toBeVisible();
  await expect(
    redemption.getByText(/Redeemed .*December 6, 2026/),
  ).toBeVisible();
  await expect(
    page.getByText("1 redeemed for Juniper · 2 redeemed for your household"),
  ).toBeVisible();
  await pet
    .getByRole("button", { name: "Load older pet offers" })
    .press("Enter");
  await expect(pet.getByText("Could not load older pet offers.")).toBeVisible();
  await expect(pet.getByText("Original pet offer")).toBeVisible();
  await pet
    .getByRole("button", { name: "Retry older pet offers" })
    .press("Enter");
  const older = pet
    .getByRole("article")
    .filter({ hasText: "Older disputed offer" });
  await expect(older.getByText("Disputed", { exact: true })).toBeVisible();
  await expect(pet.getByRole("article")).toHaveCount(26);
});

test("Business can read version changes and dated activity", async ({
  page,
}) => {
  await page.goto("/partner/offers");
  await page.getByText("Offer change history", { exact: true }).click();
  await expect(page.getByText("Version 2", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Changed: Merchant terms, End date"),
  ).toBeVisible();
  await expect(
    page.getByText("Published an offer version", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Created by Sam/)).toBeVisible();
});

for (const width of [390, 768, 1280]) {
  test(`Business previews its logo and cover photo at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/partner/offers");
    if (width === 390)
      await page
        .getByRole("button", { name: "Details for Managed offer" })
        .press("Enter");
    const summary = page.getByText("Cover photo for Managed offer");
    await summary.focus();
    await page.keyboard.press("Enter");
    const preview = page.getByRole("figure");
    await expect(
      preview.getByRole("img", {
        name: "Offer photo from Synthetic business",
      }),
    ).toBeVisible();
    await expect(preview.locator(".offerLogoPlate img")).toBeVisible();
    await preview.scrollIntoViewIfNeeded();
    expect(
      (await new AxeBuilder({ page }).include("figure").analyze()).violations,
    ).toEqual([]);
    const file = `after-pawtner-preview-${width}.png`;
    await page.locator(".managedOfferCard").screenshot({
      path: process.env.EVIDENCE_DIR
        ? `${process.env.EVIDENCE_DIR}/${file}`
        : info.outputPath(file),
      animations: "disabled",
    });
  });
}
