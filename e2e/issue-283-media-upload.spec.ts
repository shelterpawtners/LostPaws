import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import {
  fillStructuredOffer,
  managedOfferRow,
  openOfferOptions,
  publicOfferCard,
  publishStructuredOffer,
  saveStructuredOffer,
} from "./helpers/structured-offers";
import { acceptBusinessTerms } from "./helpers/business-terms";

// Uses a freshly signed-up vendor per run (not a shared seeded persona) so
// this file cannot race phase-2-offer-redemption.spec.ts or
// phase-2-partner-onboarding.spec.ts over the one-row-per-user
// organization_onboarding_drafts table when CI runs spec files in parallel
// workers -- see phase-2-partner-onboarding.spec.ts's own comment about that
// exact collision.
const runSuffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const vendorEmail = `media-upload-vendor-${runSuffix}@example.invalid`;
const vendorPassword = "Audit-only-Password9!";
const orgName = `Playwright Media Vendor ${runSuffix}`;
const offerTitle = `Playwright cover photo offer ${runSuffix}`;
const eventTitle = `Lost Lands cover photo ${runSuffix}`;

const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6nWQAAAAASUVORK5CYII=",
  "base64",
);

test.describe.serial("Issue #283 P1-D offer cover photo upload", () => {
  test.beforeAll(async () => {
    const supabaseUrl = process.env.PLAYWRIGHT_SUPABASE_URL;
    const supabaseKey = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY;
    expect(supabaseUrl).toBeTruthy();
    expect(supabaseKey).toBeTruthy();

    const vendorDb = createClient(supabaseUrl!, supabaseKey!);
    const signUpResult = await vendorDb.auth.signUp({
      email: vendorEmail,
      password: vendorPassword,
    });
    expect(signUpResult.error).toBeNull();
    const userId = signUpResult.data.user?.id;
    expect(userId).toBeTruthy();

    const { data: draft, error: draftError } = await vendorDb
      .from("organization_onboarding_drafts")
      .upsert(
        {
          created_by: userId!,
          partner_kind: "rave_vendor",
          form_data: {
            name: orgName,
            relationship: "independent",
            additionalLocations: [],
          },
          status: "editing",
          resolved_organization_id: null,
          resolution_note: null,
        },
        { onConflict: "created_by" },
      )
      .select("id")
      .single();
    expect(draftError).toBeNull();
    expect(draft?.id).toBeTruthy();

    const { data: organizationId, error: organizationError } =
      await vendorDb.rpc("create_partner_organization", {
        p_partner_kind: "rave_vendor",
        p_form: {
          name: orgName,
          relationship: "independent",
          additionalLocations: [],
        },
        p_draft_id: draft!.id,
      });
    expect(organizationError).toBeNull();
    expect(organizationId).toBeTruthy();
    await acceptBusinessTerms(vendorDb, organizationId!);
    const { error: activationError } = await vendorDb.rpc(
      "set_organization_market_side",
      {
        p_organization_id: organizationId,
        p_market_side: "people",
        p_action: "activate",
      },
    );
    expect(activationError).toBeNull();
  });

  async function signIn(page: Page) {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(vendorEmail);
    await page.getByLabel("Password", { exact: true }).fill(vendorPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }

  test("a People offer linked to a RAVE event keeps its uploaded cover on public surfaces", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/events");
    await page.getByRole("button", { name: /Add an event/ }).click();
    await page.getByLabel("Who is it for?").selectOption("human");
    await page.getByLabel("Title").fill(eventTitle);
    await page
      .getByLabel("Summary")
      .fill("A Lost Lands event for the offer cover-photo regression.");
    await page.getByRole("button", { name: "Save event" }).click();
    const draftItem = page.locator(".evDrafts li", { hasText: eventTitle });
    await expect(draftItem).toBeVisible();
    await draftItem.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText(/Published\. It now appears/)).toBeVisible();

    await page.goto("/partner/offers");
    const eventSelect = page.getByRole("combobox", {
      name: "Event (optional)",
    });
    await fillStructuredOffer(page, {
      side: "people",
      title: offerTitle,
      terms: "Demo only.",
    });
    await openOfferOptions(page);
    await eventSelect.selectOption({ label: eventTitle });
    const eventId = await eventSelect.inputValue();

    await saveStructuredOffer(page);
    await page
      .getByRole("button", { name: "Back to structured offers" })
      .click();
    const row = managedOfferRow(page, offerTitle);
    const cover = row.getByText("Cover photo for " + offerTitle, {
      exact: true,
    });
    await cover.click();
    await row.locator('input[type="file"]').setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: onePixelPng,
    });
    await expect(row.getByText("Photo uploaded and attached.")).toBeVisible();

    // The upload persists immediately, before any later save or publish.
    await page.reload();
    await cover.click();
    const image = row.locator(".mediaUploadPreview");
    await expect(image).toHaveAttribute(
      "src",
      /event-offer-media\/.+\/cover\.png/,
    );
    const uploadedSrc = await image.getAttribute("src");
    await row.getByRole("button", { name: "Edit draft " + offerTitle }).click();
    await expect(page.getByLabel("Offer title")).toHaveValue(offerTitle);
    await openOfferOptions(page);
    await expect(eventSelect).toHaveValue(eventId);
    await saveStructuredOffer(page);
    await publishStructuredOffer(page);

    await page.goto("/marketplace?channel=rave");
    const card = publicOfferCard(page, offerTitle);
    await expect(card.locator(".marketOfferPhoto")).toHaveAttribute(
      "src",
      uploadedSrc!,
    );
    await card.getByRole("link", { name: offerTitle, exact: true }).click();
    await expect(page).toHaveURL(/\/offers\/structured\//);
    await expect(page.locator(".marketOfferPhoto")).toHaveAttribute(
      "src",
      uploadedSrc!,
    );

    await page.goto(`/events/${eventId}`);
    const linkedOffers = page.getByRole("region", {
      name: "Offers for this event",
    });
    await expect(
      linkedOffers
        .locator(".offerCard", { hasText: offerTitle })
        .locator(".marketOfferPhoto"),
    ).toHaveAttribute("src", uploadedSrc!);
  });
});
