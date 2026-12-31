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

const offer = "10000000-0000-4000-8000-000000000405";
const pet = "20000000-0000-4000-8000-000000000405";
const pendingPet = "20000000-0000-4000-8000-000000000406";
const reviewId = "30000000-0000-4000-8000-000000000405";
const standard = { kind: "percent_off", percent_bps: 1000 };
const certified = { kind: "percent_off", percent_bps: 2000 };

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(
    "Guardian reviews a changed benefit before claiming at " + width + " px",
    async ({ page }) => {
      let changed = false;
      const attempts: unknown[] = [];
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await mockBackend(page, async (route, path, method) => {
        const name = path.split("/").at(-1);
        if (name === "public_structured_offers") {
          await json(route, [
            {
              offer_id: offer,
              offer_version_id: offer,
              market_side: "pets",
              business_name: "Fern Pet Care",
              title: "Weekend wash",
              terms: "Show the private code.",
              scope_kind: "all",
              applicability: ["all_organization_locations"],
              reward_form: "greater_value",
              standard_benefit: standard,
              certified_benefit: certified,
              open_ended: true,
            },
          ]);
        } else if (name === "preview_offer_claim") {
          await json(route, [
            {
              pet_id: null,
              offer_version_id: offer,
              tier: null,
              claimable: false,
              reason: "pet_required",
              benefit: null,
            },
            {
              pet_id: pet,
              offer_version_id: offer,
              tier: changed ? "standard" : "certified",
              claimable: true,
              reason: changed ? "transfer_pause" : "certified",
              certified_hold_until: "2098-01-03",
              benefit: changed ? standard : certified,
            },
            {
              pet_id: pendingPet,
              offer_version_id: offer,
              tier: null,
              claimable: false,
              reason: "verification_pending",
              benefit: null,
            },
          ]);
        } else if (name === "claim_structured_offer") {
          attempts.push(route.request().postDataJSON());
          if (!changed) {
            changed = true;
            await json(
              route,
              {
                code: "23514",
                hint: "preview_changed",
                message: "Your benefit for this offer changed.",
              },
              400,
            );
          } else {
            await json(route, [
              {
                claim_id: "fixture",
                tier_applied: "standard",
                benefit: standard,
                redeem_code: "K7QF-9M2X",
                pet_name: "Juniper",
                offer_open_ended: true,
              },
            ]);
          }
        } else if (name === "guardianships") {
          await json(route, [
            { relationship: "primary", pets: { id: pet, name: "Juniper" } },
            {
              relationship: "co_guardian",
              pets: { id: pendingPet, name: "Clover" },
            },
          ]);
        } else if (method === "GET" && path.startsWith("/rest/v1/")) {
          await json(route, []);
        } else return false;
        return true;
      });

      await page.goto("/offers/structured/" + offer);
      const panel = page.getByRole("region", { name: "Claim this offer" });
      const juniper = panel.getByRole("radio", { name: "Juniper" });
      // The only eligible pet is chosen; there is no claim without a pet.
      await expect(panel.getByRole("radio")).toHaveCount(1);
      await expect(juniper).toBeChecked();
      await expect(
        panel.getByText("Adoption verification is under review."),
      ).toBeVisible();
      await juniper.focus();
      await expect(
        panel.getByText("Juniper · Certified benefit"),
      ).toBeVisible();
      await expect(juniper).toBeFocused();
      const audit = await new AxeBuilder({ page })
        .include(".marketClaimPreview")
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
      await expect(
        panel.getByText(
          "The business sees your first name, last initial and pet’s name.",
        ),
      ).toBeVisible();
      const claim = panel.getByRole("button", { name: "Get my code" });
      await claim.click();
      await expect(panel.getByText(/Review the updated details/)).toBeVisible();
      await expect(panel.getByText("Juniper · Standard benefit")).toBeVisible();
      await expect(
        panel.getByText(/after a guardianship transfer/),
      ).toBeVisible();
      expect(attempts).toEqual([
        expect.objectContaining({
          p_pet_id: pet,
          p_expected_offer_version_id: offer,
          p_expected_tier: "certified",
        }),
      ]);
      await claim.click();
      await expect(
        page.getByRole("heading", { name: "Your private code" }),
      ).toBeFocused();
      await expect(page.getByText("K7QF-9M2X")).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Your private code" }),
      ).toContainText("Standard benefit");
      expect(attempts[1]).toMatchObject({
        p_pet_id: pet,
        p_expected_offer_version_id: offer,
        p_expected_tier: "standard",
      });
    },
  );
}

for (const width of [390, 768, 1280]) {
  test(`A People offer is claimed for the account, then sells out, at ${width} px`, async ({
    page,
  }) => {
    let remaining = 1;
    const attempts: unknown[] = [];
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockBackend(page, async (route, path, method) => {
      const name = path.split("/").at(-1);
      if (name === "public_structured_offers") {
        await json(route, [
          {
            offer_id: offer,
            offer_version_id: offer,
            market_side: "people",
            business_name: "Fern Cafe",
            title: "Family dinner",
            terms: "Dine in only.",
            scope_kind: "all",
            applicability: ["all_organization_locations"],
            reward_form: "greater_value",
            standard_benefit: standard,
            certified_benefit: certified,
            open_ended: true,
            per_pet_limit: 1,
            availability_limit: 20,
            remaining_quantity: remaining,
          },
        ]);
      } else if (name === "preview_offer_claim") {
        await json(route, [
          {
            pet_id: null,
            offer_version_id: offer,
            tier: "certified",
            claimable: remaining > 0,
            limit_reached: remaining > 0 ? null : "availability",
            reason: "certified",
            benefit: certified,
          },
        ]);
      } else if (name === "claim_structured_offer") {
        // Another Guardian takes the last one first.
        attempts.push(route.request().postDataJSON());
        remaining = 0;
        await json(
          route,
          {
            code: "23514",
            hint: "availability",
            message: "Offer inventory is no longer available",
          },
          400,
        );
      } else if (name === "guardianships") {
        await json(route, [
          { relationship: "primary", pets: { id: pet, name: "Juniper" } },
        ]);
      } else if (method === "GET" && path.startsWith("/rest/v1/")) {
        await json(route, []);
      } else return false;
      return true;
    });

    await page.goto("/offers/structured/" + offer);
    const panel = page.getByRole("region", { name: "Claim this offer" });
    await expect(page.getByText("1 of 20 left")).toBeVisible();
    await expect(page.getByText("Uses per Guardian")).toBeVisible();
    await expect(page.getByText("Uses per pet")).toHaveCount(0);
    await expect(
      panel.getByText("A claim does not reserve one.", { exact: false }),
    ).toBeVisible();
    await expect(
      panel.getByText("The business sees your first name and last initial."),
    ).toBeVisible();
    const claim = panel.getByRole("button", { name: "Get my code" });
    await expect(claim).toBeEnabled();
    await expect(panel.getByRole("radio")).toHaveCount(0);
    await claim.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("All used").first()).toBeVisible();
    await expect(
      panel.getByText("Every one of these offers has been used.").first(),
    ).toBeVisible();
    expect(attempts).toEqual([
      expect.objectContaining({ p_pet_id: null, p_expected_tier: "certified" }),
    ]);
    const audit = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: test.info().outputPath(`people-sold-out-${width}.png`),
      fullPage: true,
    });
  });
}

test("Administrator accepts a shelter confirmation and explicitly scopes the future approval", async ({
  page,
}) => {
  const reviews: unknown[] = [];
  const sender = "contact@fixture.example.invalid";
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1);
    if (name === "review_shelter_confirmation") {
      reviews.push(route.request().postDataJSON());
      await json(route, [
        {
          review_status: "verified",
          approved_contact_id: "fixture-contact",
          changed: true,
        },
      ]);
    } else if (name === "shelter_confirmation_reviews") {
      await json(
        route,
        reviews.length
          ? []
          : [
              {
                id: reviewId,
                shelter_name: "Example Shelter",
                shelter_email: sender,
                responded_at: "2026-12-06T12:00:00Z",
                response_adoption_date: "2026-10-01",
              },
            ],
      );
    } else if (name === "user_roles") {
      await json(route, [{ role_code: "platform_admin" }]);
    } else if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
    } else return false;
    return true;
  });
  await page.goto("/administration");
  const queue = page.getByRole("region", {
    name: "Shelter confirmations needing review",
  });
  const approve = queue.getByRole("checkbox", {
    name: /Approve this exact email/,
  });
  await expect(approve).not.toBeChecked();
  await queue.getByRole("button", { name: "Decline confirmation" }).click();
  await expect(
    queue.getByText("Enter a reason before declining this confirmation."),
  ).toBeVisible();
  expect(reviews).toEqual([]);
  await approve.check();
  const confirmation = page.waitForEvent("dialog").then(async (dialog) => {
    expect(dialog.message()).toContain(sender);
    await dialog.accept();
  });
  await queue.getByRole("button", { name: "Accept confirmation" }).click();
  await confirmation;
  await expect(queue.getByText(/exact shelter contact approved/)).toBeVisible();
  expect(reviews).toEqual([
    { p_decision: "verify", p_review_id: reviewId, p_approve_contact: "email" },
  ]);
});

test("Administrator records the shelter's confirmation beside the paperwork", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const recorded: unknown[] = [];
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1);
    if (name === "platform_record_shelter_confirmation") {
      recorded.push(route.request().postDataJSON());
      await json(route, [{ confirmation_id: reviewId, changed: true }]);
    } else if (name === "platform_adoption_proof") {
      await json(route, [
        recorded.length
          ? {
              review_id: reviewId,
              missing: null,
              confirmation_source: "recorded_by_admin",
              confirmed_shelter_name: "Example Shelter",
              confirmed_by: "Sam",
              method: "phone",
              confirmed_at: "2026-12-06T12:00:00Z",
              reported_adoption_date: null,
              note: "Called the listed number",
              shelter_name_matches: true,
            }
          : {
              review_id: reviewId,
              missing: "shelter_confirmation_needed",
              confirmation_source: null,
            },
      ]);
    } else if (name === "adoption_evidence_reviews") {
      await json(route, [
        {
          id: reviewId,
          pet_id: reviewId,
          shelter_name: "Example Shelter",
          evidence_kind: "adoption_contract",
          evidence_path: "fixture/contract.pdf",
          review_status: "pending",
          created_at: "2026-12-05T12:00:00Z",
        },
      ]);
    } else if (name === "user_roles") {
      await json(route, [{ role_code: "platform_admin" }]);
    } else if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
    } else return false;
    return true;
  });
  await page.goto("/administration");
  const queue = page.getByRole("region", { name: "Pending adoption evidence" });
  await queue.getByText("Record the shelter’s confirmation").click();
  await queue.getByLabel("How they confirmed").selectOption("phone");
  await queue.getByLabel("Who confirmed", { exact: true }).fill("Sam");
  await queue.getByLabel("When they confirmed").fill("2026-12-06T07:00");
  await queue
    .getByLabel("Note", { exact: true })
    .fill("Called the listed number");
  await page.screenshot({
    path: test.info().outputPath("record-confirmation.png"),
    fullPage: true,
  });
  await queue.getByRole("button", { name: "Save confirmation" }).click();
  await expect(queue.getByText("Confirmed by the shelter")).toBeVisible();
  await expect(queue.getByText("Called the listed number")).toBeVisible();
  expect(recorded).toHaveLength(1);
  expect(recorded[0]).toMatchObject({
    p_evidence_review_id: reviewId,
    p_method: "phone",
    p_confirmed_by: "Sam",
    p_note: "Called the listed number",
  });
});
