import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// PawsPort P2/P3 (#558): the book renders from pawsport_view and every offer
// stamp opens that pet's claim. Synthetic record shaped like the P1/P1c view.
const petId = "10000000-0000-4000-8000-000000000558";
const photo = fileURLToPath(
  new URL("../public/images/placeholder/guardian-hero.webp", import.meta.url),
);
const view = {
  pet_id: petId,
  edition: "certified",
  issued_on: "2026-11-08",
  pawsport_number: "SP0001847",
  identity: {
    name: "Biscuit",
    species: "dog",
    breed: "Weimaraner mix",
    sex: "female",
    altered_status: "spayed",
    birth_date: "2019-03-14",
    weight_minor: 580,
    weight_unit: "lb",
    coat: "Silver grey, short",
    eye_colour: "Amber",
    photo_path: "synthetic/biscuit.webp",
    microchip: { last4: "4821", verification_status: "unverified" },
  },
  certification: {
    code: "SC-4F7A-21QX",
    issued_at: "2026-11-08T15:00:00Z",
    shelter_name: "Synthetic County Animal Shelter",
    status: "active",
  },
  certified_offers: { eligible: true },
  location: { city: "Royal Oak", state_province: "MI", postal_code: "48067" },
  care: {
    good_with_dogs: true,
    good_with_cats: false,
    good_with_children: true,
    tricks: "Sit, down, shake, spin",
    feeding: "2 cups twice a day",
    exercise: "Two long walks",
    house_trained: true,
    crate_trained: true,
    fears_triggers: "Thunder and loud trucks",
    sitter_notes: "Gentle with small dogs. Needs a slow introduction.",
  },
  guardian: {
    relationship: "primary",
    since: "2026-11-08T15:00:00Z",
    co_guardian_count: 1,
    preferences: {
      contact_method: "platform_messages",
      sharing_preference: "ask_me_first",
      offer_interests: ["grooming", "food"],
      event_invites: "nearby",
      rehoming_wish: null,
    },
    emergency_contact_on_file: true,
  },
  journey: [
    {
      at: "2026-09-02T12:00:00Z",
      kind: "shelter",
      type: "stray_intake",
      source: "Synthetic County Animal Shelter",
    },
    {
      at: "2026-11-08T15:00:00Z",
      kind: "verified",
      type: "adoption_verified",
      source: "Synthetic County Animal Shelter",
    },
    {
      at: "2026-11-08T15:05:00Z",
      kind: "guardian",
      type: "guardianship_started",
      source: "primary",
    },
  ],
  offers: {
    summary: { open_claims: 1, redeemed: 1 },
    claims: [
      {
        claim_id: "c1",
        claim_code: "SPX-7KQ2-M4D",
        business_name: "Synthetic Grooming Co",
        benefit: { kind: "percent_off", percent_bps: 1500 },
        tier_applied: "certified",
        claimed_at: "2026-11-20T15:00:00Z",
        available_until: "2027-01-20T15:00:00Z",
        redeemed_at: null,
        display_state: "claimed",
      },
      {
        claim_id: "c2",
        claim_code: "SPX-C3N7-22H",
        business_name: "Synthetic Pet Supply",
        benefit: { kind: "percent_off", percent_bps: 1000 },
        tier_applied: "standard",
        claimed_at: "2026-11-12T15:00:00Z",
        available_until: null,
        redeemed_at: "2026-11-15T15:00:00Z",
        display_state: "redeemed",
      },
    ],
  },
  events: [
    {
      event_id: "50000000-0000-4000-8000-000000000558",
      title: "Royal Oak Adoption Day",
      starts_at: "2027-01-16T15:00:00Z",
      ends_at: "2027-01-16T19:00:00Z",
      is_online: false,
      service_area: "Royal Oak, MI",
      host: "Synthetic Pet Supply",
      attendance: "attending",
      responded_at: "2026-12-01T15:00:00Z",
    },
  ],
  visit_log: {
    visits: [
      { visit_on: "2026-11-30", practice_name: "Synthetic Animal Hospital" },
    ],
    due_next: [
      {
        kind: "vaccination",
        name: "Bordetella",
        due_on: "2026-12-20",
        due_soon: true,
        overdue: false,
      },
      {
        kind: "vaccination",
        name: "Rabies",
        due_on: "2027-11-30",
        due_soon: false,
        overdue: false,
      },
    ],
  },
  health: {
    allergies: [
      { allergen: "Chicken", reaction: "Itchy skin", severity: "mild" },
    ],
    medications: [
      {
        name: "Apoquel",
        dose: "16 mg",
        frequency: "Once daily",
        current: true,
      },
    ],
    conditions: [{ name: "Seasonal allergies", status: "chronic" }],
  },
};

// One claim as pawsport_claim (P4) returns it; never a redemption code.
const claim = {
  claim_id: "20000000-0000-4000-8000-000000000558",
  claim_code: "SPX-7KQ2-M4D",
  status: "claimed",
  display_state: "claimed",
  claimed_at: "2026-11-20T15:00:00Z",
  expires_at: "2026-12-31T23:59:00Z",
  available_until: "2026-12-31T23:59:00Z",
  redeemed_at: null,
  offer_id: "20000000-0000-4000-8000-000000000001",
  offer_title: "Spa bath",
  offer_summary: null,
  offer_details: null,
  offer_terms: "One bath per pet. Weekdays only.",
  offer_disclosure: null,
  business_name: "Synthetic Grooming Co",
  business_logo_path: null,
  redemption_instructions: "Show your private code at the front desk.",
  offer_starts_at: null,
  offer_ends_at: null,
  offer_open_ended: true,
  scope_group_name: null,
  scope_item_names: null,
  claimed_item_name: null,
  tier_applied: "certified",
  benefit: { kind: "percent_off", percent_bps: 1500 },
  pet_id: petId,
  pet_name: "Biscuit",
  attribution: "pet",
};

async function install(page: Page) {
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    if (method === "POST" && path === "/rest/v1/rpc/pawsport_view") {
      expect(route.request().postDataJSON()).toEqual({ p_pet_id: petId });
      await json(route, view);
      return true;
    }
    if (method === "POST" && path === "/rest/v1/rpc/pawsport_claim") {
      const body = route.request().postDataJSON();
      expect(body.p_pet_id).toBe(petId);
      await json(route, body.p_claim_code === "SPX-7KQ2-M4D" ? [claim] : []);
      return true;
    }
    if (
      method === "POST" &&
      path === "/rest/v1/rpc/verify_pawsport_certificate"
    ) {
      expect(route.request().postDataJSON()).toEqual({
        p_code: "SC-4F7A-21QX",
      });
      await json(route, [
        {
          certified: true,
          shelter_name: "Synthetic County Animal Shelter",
          issued_on: "2026-11-08",
          revoked: false,
        },
      ]);
      return true;
    }
    if (
      method === "POST" &&
      path.startsWith("/storage/v1/object/sign/pet-photos/")
    ) {
      await json(route, {
        signedURL: "/object/sign/pet-photos/synthetic/biscuit.webp?token=t",
      });
      return true;
    }
    if (
      method === "GET" &&
      path.startsWith("/storage/v1/object/sign/pet-photos/")
    ) {
      await route.fulfill({ path: photo, contentType: "image/webp" });
      return true;
    }
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(
        route,
        route.request().headers().accept?.includes("vnd.pgrst.object")
          ? null
          : [],
      );
      return true;
    }
    return false;
  });
}

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await install(page);
});
test.afterEach(() => expect(blocked).toEqual([]));

test("PawsPort opens from the database and an offer stamp links to its claim", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/pets/${petId}/pawsport`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Biscuit’s PawsPort" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Shelter Certified PawsPort. The shelter confirmed this adoption.",
    ),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("desktop-cover.png") });

  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("button", { name: "Identity" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page.getByRole("region", { name: "Identity" })).toContainText(
    "SP0001847",
  );

  // Hidden pages stay inert: the offer stamp is not reachable until its page opens.
  const stamp = page.getByRole("link", {
    name: /Open claimed offer\. Synthetic Grooming Co: 15% off/,
  });
  await expect(stamp).toHaveCount(0);
  await page.getByRole("button", { name: "Offers" }).click();
  await expect(stamp).toHaveAttribute(
    "href",
    `/pets/${petId}/offers/SPX-7KQ2-M4D`,
  );
  await page.waitForTimeout(1200); // the page turn settles before the screenshot
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath("desktop-offers.png") });

  const axe = await new AxeBuilder({ page }).include(".ppScreen").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);

  await page.getByRole("button", { name: "Certified" }).click();
  await expect(page.getByRole("region", { name: "Certified" })).toContainText(
    "SHBI0001847",
  );
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath("desktop-certified.png") });

  await page.getByRole("button", { name: "Offers" }).click();
  await stamp.click();
  await expect(page).toHaveURL(
    new RegExp(`/pets/${petId}/offers/SPX-7KQ2-M4D$`),
  );
});

test("an offer stamp opens its claim with terms and no redemption code", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/pets/${petId}/offers/SPX-7KQ2-M4D`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Spa bath" }),
  ).toBeVisible();
  const main = page.locator(".ppClaim");
  await expect(main).toContainText("Ready to use");
  await expect(main).toContainText("SPX-7KQ2-M4D");
  await expect(main).toContainText("One bath per pet. Weekdays only.");
  await expect(main).toContainText("Show your private code at the front desk.");
  await expect(main).toContainText("cannot be redeemed");
  const axe = await new AxeBuilder({ page }).include(".ppClaim").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  await page.screenshot({
    path: info.outputPath("phone-claim.png"),
    fullPage: true,
  });
  await page.getByRole("link", { name: "Back to the PawsPort" }).click();
  await expect(page).toHaveURL(new RegExp(`/pets/${petId}/pawsport$`));

  await page.goto(`/pets/${petId}/offers/SPX-2222-222`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Claim not found" }),
  ).toBeVisible();
});

test("phone shows both pages and enlarges one to read", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/pets/${petId}/pawsport`);
  await page.getByRole("button", { name: "Health" }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({
    path: info.outputPath("phone-health.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Read left page" }).click();
  const dialog = page.getByRole("dialog", { name: "Left page, enlarged" });
  await expect(dialog.getByRole("region", { name: "Identity" })).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath("phone-enlarged.png") });
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("the certificate QR opens a public check that shows only the four fields", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/verify/SC-4F7A-21QX");
  await expect(
    page.getByRole("heading", { level: 2, name: "Shelter Certified" }),
  ).toBeVisible();
  await expect(page.getByText("Synthetic County Animal Shelter")).toBeVisible();
  await expect(page.getByText("8 Nov 2026")).toBeVisible();
  await expect(page.locator(".ppVerify")).not.toContainText("Biscuit");
  const axe = await new AxeBuilder({ page }).include(".ppVerify").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  await page.screenshot({ path: info.outputPath("phone-verify.png") });
});
