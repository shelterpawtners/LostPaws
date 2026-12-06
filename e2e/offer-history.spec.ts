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
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (method === "POST") {
      if (name === "offer_claim_details") {
        const claim = {
          claimed_at: when,
          status: "claimed",
          offer_terms: "Original terms are still honored.",
          offer_open_ended: true,
          offer_ends_at: null,
          tier_applied: "standard",
          benefit: { kind: "percent_off", percent_bps: 1000 },
        };
        await json(route, [
          {
            ...claim,
            claim_id: "pet-claim",
            pet_id: petId,
            pet_name: "Juniper",
            offer_title: "Original pet offer",
          },
          {
            ...claim,
            claim_id: "household-claim",
            pet_id: null,
            offer_title: "Household offer",
          },
          {
            ...claim,
            claim_id: "other-pet-claim",
            pet_id: otherPetId,
            offer_title: "Other pet only",
          },
        ]);
        return true;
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
      organization_market_sides: [{ market_side: "pets", status: "active" }],
      offers: [
        {
          id: offerId,
          title: "Managed offer",
          market_side: "pets",
          status: "active",
          current_version_id: versionId,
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
