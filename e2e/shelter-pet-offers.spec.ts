import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// issue 607 S5: shelter staff use offers on the ShelterCARD of a pet in their
// care. Synthetic data only.
const orgId = "40000000-0000-4000-8000-000000000055";
const shelterPetId = "70000000-0000-4000-8000-000000000055";
const claimId = "80000000-0000-4000-8000-000000000055";
const offerId = "90000000-0000-4000-8000-000000000055";
const versionId = "91000000-0000-4000-8000-000000000055";

const pet = {
  shelter_pet_id: shelterPetId,
  pet_id: "60000000-0000-4000-8000-000000000055",
  pet_status: "draft",
  invite_status: null,
  pet_name: "Pepper",
  species: "dog",
  report_card: {},
  needs_recertify: false,
  certificate_code: "SC-ABCD-2345",
  can_edit: true,
  can_withdraw_pet: true,
  created_at: "2026-12-10T12:00:00Z",
  total_count: 1,
};
const offer = {
  offer_id: offerId,
  offer_version_id: versionId,
  business_name: "Synthetic Pet Shop",
  title: "Food for shelter pets",
  summary: "Save on food",
  terms: "One bag each visit.",
  redemption_instructions: "Show the code before you pay.",
  disclosure: null,
  scope_group_name: null,
  scope_item_names: [],
  ends_at: null,
  tier: "certified",
  benefit: { kind: "percent_off", percent_bps: 2000 },
  claimable: true,
  reason: "certified",
  limit_reached: null as string | null,
  open_claim_id: null as string | null,
};
const usedUp = {
  ...offer,
  offer_id: "90000000-0000-4000-8000-000000000056",
  title: "Free nail trim",
  claimable: false,
  limit_reached: "per_pet",
};
const claim = {
  claim_id: claimId,
  shelter_pet_id: shelterPetId,
  pet_name: "Pepper",
  offer_id: offerId,
  offer_title: offer.title,
  business_name: offer.business_name,
  tier_applied: "certified",
  claimed_by_name: "Sam Staff",
  claimed_at: "2026-12-20T12:00:00Z",
  expires_at: "2099-01-01T12:00:00Z",
  display_state: "claimed",
  redeemed_at: null,
};

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`staff get and reopen a code for a pet at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const claimed: unknown[] = [];
    let refuse = true;
    await blockEverythingElse(page);
    await mockBackend(page, async (route, path, method) => {
      const name = path.split("/").at(-1);
      if (method === "GET" && name === "organization_memberships") {
        await json(route, [
          {
            organization_id: orgId,
            organizations: {
              public_name: "Synthetic Royal Oak Shelter",
              organization_type_code: "shelter",
              status: "active",
            },
          },
        ]);
        return true;
      }
      if (method !== "POST") return false;
      const made = claimed.length > 1;
      switch (name) {
        case "list_shelter_pets":
          await json(route, [pet]);
          return true;
        case "list_shelter_pet_offers":
          await json(route, [
            { ...offer, open_claim_id: made ? claimId : null },
            usedUp,
          ]);
          return true;
        case "shelter_pet_fosters":
          await json(route, []);
          return true;
        case "list_shelter_offer_claims":
          await json(route, made ? [claim] : []);
          return true;
        case "claim_shelter_pet_offer":
          claimed.push(route.request().postDataJSON());
          if (refuse) {
            refuse = false;
            await json(
              route,
              { code: "23514", hint: "preview_changed", message: "changed" },
              400,
            );
          } else
            await json(route, [
              { claim_id: claimId, redeem_code: "WXYZ-6789" },
            ]);
          return true;
        case "shelter_claim_code":
          await json(route, [{ claim_id: claimId, redeem_code: "WXYZ-6789" }]);
          return true;
      }
      return false;
    });
    await page.goto(`/shelter/adoptions?record=${shelterPetId}`);
    await page.getByRole("tab", { name: "Offers" }).click();
    await expect(
      page.getByRole("heading", { name: "Offers for Pepper" }),
    ).toBeVisible();
    await expect(
      page.getByText("This pet has used this offer as often as it allows."),
    ).toBeVisible();

    const get = page.getByRole("button", {
      name: "Get a code for Food for shelter pets",
    });
    await get.click();
    await expect(page.getByRole("alert")).toHaveText(
      "This offer just changed. Check it below, then get the code.",
    );
    await get.click();
    await expect(page.getByText("WXYZ-6789", { exact: true })).toBeVisible();
    expect(claimed[1]).toEqual({
      p_shelter_pet_id: shelterPetId,
      p_offer_id: offerId,
      p_expected_offer_version_id: versionId,
      p_expected_tier: "certified",
    });
    await expect(page.getByText(/Sam Staff/)).toBeVisible();

    const [scroll, client] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    expect(scroll).toBeLessThanOrEqual(client);
    const axe = await new AxeBuilder({ page })
      .include(".recordPage")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`pet-offers-${width}.png`),
      fullPage: true,
    });

    // A colleague opens the same code later.
    await page.reload();
    await page.getByRole("tab", { name: "Offers" }).click();
    await page
      .getByRole("button", { name: "Show my code for Food for shelter pets" })
      .click();
    await expect(page.getByText("WXYZ-6789", { exact: true })).toBeVisible();
  });
}

test("an adopted pet shows only what the shelter used", async ({ page }) => {
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1);
    if (method === "GET" && name === "organization_memberships") {
      await json(route, [
        {
          organization_id: orgId,
          organizations: {
            public_name: "Synthetic Royal Oak Shelter",
            organization_type_code: "shelter",
            status: "active",
          },
        },
      ]);
      return true;
    }
    if (method === "POST" && name === "list_shelter_pets") {
      await json(route, [{ ...pet, pet_status: "adopted", can_edit: false }]);
      return true;
    }
    if (method === "POST" && name === "list_shelter_offer_claims") {
      await json(route, [{ ...claim, display_state: "cancelled" }]);
      return true;
    }
    return false;
  });
  await page.goto(`/shelter/adoptions?record=${shelterPetId}`);
  await page.getByRole("tab", { name: "Offers" }).click();
  await expect(page.getByText(/no longer in your care/)).toBeVisible();
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /code/i })).toHaveCount(0);
});
