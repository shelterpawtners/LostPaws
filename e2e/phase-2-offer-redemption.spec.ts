import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import type { Database } from "../supabase/types/database";
import {
  fillStructuredOffer,
  goToOfferStep,
  managedOfferRow,
  openOfferOptions,
  publicOfferCard,
  publishStructuredOffer,
  saveStructuredOffer,
} from "./helpers/structured-offers";
import { acceptBusinessTerms } from "./helpers/business-terms";

const runSuffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const offerTitle = `Playwright welcome offer ${runSuffix}`;
const destination =
  "https://www.etsy.com/listing/123456789/playwright-demo-item";
const offerTerms = "Demo only. One claim per guardian.";
const journeyOfferTitle = `Playwright persistence check ${runSuffix}`;
const vendorEmail = "structured-redemption-" + runSuffix + "@example.invalid";
const vendorPassword = "StructuredOffer-TestOnly9!";
const partnerOrganizationName = `Playwright real Partner ${runSuffix}`;

test.describe.serial("Phase 2 offer and redemption journey", () => {
  let redeemCode = "";
  let partnerOrganizationId = "";

  async function signIn(page: Page, email: string, password: string) {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }

  test.beforeAll(async () => {
    const supabaseUrl = process.env.PLAYWRIGHT_SUPABASE_URL;
    const supabaseKey = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY;
    expect(supabaseUrl).toBeTruthy();
    expect(supabaseKey).toBeTruthy();

    const partnerDb = createClient<Database>(supabaseUrl!, supabaseKey!);
    const signInResult = await partnerDb.auth.signUp({
      email: vendorEmail,
      password: vendorPassword,
    });
    expect(signInResult.error).toBeNull();
    const userId = signInResult.data.user?.id;
    expect(userId).toBeTruthy();

    const { data: draft, error: draftError } = await partnerDb
      .from("organization_onboarding_drafts")
      .upsert(
        {
          created_by: userId!,
          partner_kind: "petbiz",
          form_data: {
            name: partnerOrganizationName,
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
      await partnerDb.rpc("create_partner_organization", {
        p_partner_kind: "petbiz",
        p_form: {
          name: partnerOrganizationName,
          relationship: "independent",
          additionalLocations: [],
        },
        p_draft_id: draft!.id,
      });
    expect(organizationError).toBeNull();
    expect(organizationId).toBeTruthy();
    partnerOrganizationId = organizationId!;
    await acceptBusinessTerms(partnerDb, partnerOrganizationId);
    const activated = await partnerDb.rpc("set_organization_market_side", {
      p_organization_id: partnerOrganizationId,
      p_market_side: "pets",
      p_action: "activate",
    });
    expect(activated.error).toBeNull();

    const { data: createdOrganization, error: createdOrganizationError } =
      await partnerDb
        .from("organizations")
        .select("id,is_demo")
        .eq("id", partnerOrganizationId)
        .single();
    expect(createdOrganizationError).toBeNull();
    expect(createdOrganization).toMatchObject({
      id: partnerOrganizationId,
      is_demo: false,
    });
  });

  async function openStructuredOffers(page: Page) {
    await page.goto("/partner/offers");
    await page
      .getByRole("combobox", { name: "Business" })
      .selectOption(partnerOrganizationId);
  }

  test("Partner creates a structured offer, validates its link and publishes it", async ({
    page,
  }) => {
    await signIn(page, vendorEmail, vendorPassword);
    await openStructuredOffers(page);
    await fillStructuredOffer(page, {
      side: "pets",
      title: offerTitle,
      terms: offerTerms,
    });
    // The once-per-Guardian default saves a limit of 1 per Guardian.
    await expect(
      page.getByRole("radio", { name: "Yes, once per Guardian" }),
    ).toBeChecked();
    await openOfferOptions(page);
    const link = page.getByLabel("Destination link (optional)");
    await link.fill("http://insecure.example.com/listing");
    await page.getByRole("button", { name: "Save and preview" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Enter a destination link beginning with https://.",
    );
    await link.fill(destination);
    const preview = await saveStructuredOffer(page);
    await expect(preview).toContainText(offerTerms);
    await expect(preview).toContainText("10% off");
    await publishStructuredOffer(page);
    await page.goto("/marketplace?channel=pet");
    await expect(publicOfferCard(page, offerTitle)).toContainText("Pets");
  });

  test("Issue #250: draft and cover survive reload, and pause or resume changes public visibility", async ({
    page,
  }) => {
    await signIn(page, vendorEmail, vendorPassword);
    await openStructuredOffers(page);
    await fillStructuredOffer(page, {
      side: "pets",
      title: journeyOfferTitle,
      terms: "Persistence regression terms.",
    });
    await saveStructuredOffer(page);
    await page
      .getByRole("button", { name: "Back to structured offers" })
      .click();
    const row = managedOfferRow(page, journeyOfferTitle);
    const cover = row.getByText("Cover photo for " + journeyOfferTitle, {
      exact: true,
    });
    await cover.click();
    await row.locator('input[type="file"]').setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBj0AAAAASUVORK5CYII=",
        "base64",
      ),
    });
    await expect(row.getByText("Photo uploaded and attached.")).toBeVisible();
    await page.reload();
    await cover.click();
    const image = row.locator(".mediaUploadPreview");
    await expect(image).toHaveAttribute(
      "src",
      /event-offer-media\/.+\/cover\.png/,
    );
    const savedImage = await image.getAttribute("src");
    await row
      .getByRole("button", { name: "Edit draft " + journeyOfferTitle })
      .click();
    await goToOfferStep(page, 2);
    await expect(page.getByLabel("Offer title")).toHaveValue(journeyOfferTitle);
    await page
      .getByRole("textbox", { name: "Summary", exact: true })
      .fill("Persistence regression check, revised.");
    await saveStructuredOffer(page);
    await publishStructuredOffer(page);

    await page.goto("/marketplace?channel=pet");
    const card = publicOfferCard(page, journeyOfferTitle);
    await expect(card).toContainText("Persistence regression check, revised.");
    await expect(card.locator("img")).toHaveAttribute("src", savedImage!);

    await openStructuredOffers(page);
    await row.getByRole("button", { name: "Pause offer" }).click();
    await page
      .getByRole("dialog", { name: /^Confirm pausing / })
      .getByRole("button", { name: "Confirm pause offer" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Offer paused." }),
    ).toBeVisible();
    await page.goto("/marketplace?channel=pet");
    await expect(publicOfferCard(page, offerTitle)).toBeVisible();
    await expect(card).toHaveCount(0);

    await openStructuredOffers(page);
    await row.getByRole("button", { name: "Resume offer" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Offer resumed." }),
    ).toBeVisible();
    await page.goto("/marketplace?channel=pet");
    await expect(card).toBeVisible();
  });

  test("Guardian sees current terms, claims the exact offer, and sees Pending activity", async ({
    page,
  }) => {
    await page.goto("/marketplace");
    const card = page.locator(".offerCard", { hasText: offerTitle });
    await expect(card).toBeVisible();
    await card.getByRole("heading").getByRole("link").click();
    await expect(page).toHaveURL(/\/offers\/structured\/[0-9a-f-]+$/i);
    const offerUrl = page.url();
    await page
      .getByRole("button", { name: /Get my code|Sign in to check eligibility/ })
      .click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByLabel("Email address").fill("guardian-a@example.invalid");
    await page
      .getByLabel("Password", { exact: true })
      .fill("Demo-only-Guardian-A!");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(offerUrl);
    await page.reload();
    await expect(page.getByText(offerTerms)).toBeVisible();
    const provider = page.getByRole("link", { name: "Visit provider website" });
    await expect(provider).toHaveAttribute("href", destination);
    await expect(provider).toHaveAttribute("target", "_blank");

    // Other specs add pets to this account, and then the page asks which one.
    await page.getByRole("radio", { name: "Demo Pet A" }).check();
    await page.getByRole("button", { name: "Get my code" }).click();
    const result = page.getByRole("region", { name: "Your private code" });
    await expect(result).toContainText(
      "You can open this code again here any time",
    );
    await expect(
      result.getByRole("button", { name: "Copy code" }),
    ).toBeVisible();
    redeemCode = (await result.locator("code").textContent()) || "";
    expect(redeemCode).toMatch(
      /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/,
    );
    await expect(result).toContainText(
      "contains no name, email, or pet information",
    );
    expect(page.url()).not.toContain(redeemCode);
    expect(await page.title()).not.toContain(redeemCode);
    // Only the shop directions link may sit beside the code, and no link may
    // carry the code out of the page.
    for (const link of await result.locator("a").all()) {
      await expect(link).toHaveAccessibleName(/directions/i);
      const href = decodeURIComponent((await link.getAttribute("href")) ?? "");
      expect(href).not.toContain(redeemCode);
      expect(href).not.toContain(redeemCode.replace("-", ""));
    }

    await page.goto("/dashboard?tab=savings");
    await expect(page.getByText(redeemCode, { exact: true })).toHaveCount(0);
    const timelineItem = page.locator(".guardianTimelineItem", {
      hasText: offerTitle,
    });
    await expect(timelineItem).toBeVisible();
    await expect(
      timelineItem.getByText("Pending", { exact: true }),
    ).toBeVisible();
  });

  test("Partner captures candidate savings context, confirms once, replay fails safely, and Guardian sees Redeemed", async ({
    page,
  }) => {
    await signIn(page, vendorEmail, vendorPassword);
    await page.goto("/redeem");
    await page.getByLabel("Customer’s code").fill(redeemCode);
    await page.getByRole("button", { name: "Check code" }).click();
    await expect(page.getByRole("heading", { name: offerTitle })).toBeVisible();
    await expect(page.getByText("Valid code")).toBeVisible();

    await page
      .getByText("Add sale details (optional)", { exact: true })
      .click();
    await page.getByLabel("Regular price", { exact: true }).fill("25.00");
    await page.getByLabel("Amount paid").fill("18");
    await page.getByLabel("Currency code").fill("usd");
    await page.getByLabel("Type of regular price").selectOption("retail_price");
    await page.getByLabel("Where the price came from").selectOption("receipt");
    await page.getByLabel("Receipt or note").fill("qa-receipt-ui-001");
    await page
      .getByLabel("Customer", { exact: true })
      .selectOption("new_to_business");

    page.once("dialog", (dialog) => dialog.accept());
    await page
      .getByRole("button", { name: "Mark as used", exact: true })
      .click();
    const status = page.locator(".redemptionStatus");
    await expect(status).toContainText("Marked as used");
    await expect(status).toContainText("not a verified savings total");
    const statusText = (await status.textContent()) || "";
    const redemptionId = statusText.match(
      /Record ([0-9a-f]{8}-[0-9a-f-]{27,})\./i,
    )?.[1];
    expect(redemptionId).toBeTruthy();

    const supabaseUrl = process.env.PLAYWRIGHT_SUPABASE_URL;
    const supabaseKey = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY;
    expect(supabaseUrl).toBeTruthy();
    expect(supabaseKey).toBeTruthy();
    const partnerDb = createClient<Database>(supabaseUrl!, supabaseKey!);
    const signInResult = await partnerDb.auth.signInWithPassword({
      email: vendorEmail,
      password: vendorPassword,
    });
    expect(signInResult.error).toBeNull();
    const { data: captured, error: capturedError } = await partnerDb
      .from("redemptions")
      .select(
        "retail_amount_minor,paid_amount_minor,candidate_savings_minor,currency_code,reference_value_kind,reference_value_source,evidence_reference,partner_customer_attestation",
      )
      .eq("id", redemptionId!)
      .single();
    expect(capturedError).toBeNull();
    expect(captured).toMatchObject({
      retail_amount_minor: 2500,
      paid_amount_minor: 1800,
      candidate_savings_minor: 700,
      currency_code: "USD",
      reference_value_kind: "retail_price",
      reference_value_source: "receipt",
      evidence_reference: "qa-receipt-ui-001",
      partner_customer_attestation: "new_to_business",
    });

    await page.getByLabel("Customer’s code").fill(redeemCode);
    await page.getByRole("button", { name: "Check code" }).click();
    await expect(page.locator(".redemptionStatus")).toContainText(
      "Check the code and try again.",
    );

    await signIn(page, "guardian-a@example.invalid", "Demo-only-Guardian-A!");
    await page.goto("/dashboard?tab=savings");
    const timelineItem = page.locator(".guardianTimelineItem", {
      hasText: offerTitle,
    });
    await expect(timelineItem).toBeVisible();
    await expect(
      timelineItem.getByText("Redeemed", { exact: true }),
    ).toBeVisible();
  });

  test("manual code entry is available on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, vendorEmail, vendorPassword);
    await page.goto("/redeem");
    await expect(
      page.getByRole("button", { name: "Scan QR with camera" }),
    ).toHaveCount(0);
    await expect(page.getByLabel("Customer’s code")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Check code" }),
    ).toBeVisible();
    const layout = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
    const checkHeight = await page
      .getByRole("button", { name: "Check code" })
      .evaluate((button) => button.getBoundingClientRect().height);
    expect(checkHeight).toBeGreaterThanOrEqual(44);
  });

  test("scheduling and ending a structured offer never lists it early", async ({
    page,
  }) => {
    await signIn(page, vendorEmail, vendorPassword);
    await openStructuredOffers(page);
    const title = "Scheduled structured offer " + runSuffix;
    await fillStructuredOffer(page, {
      side: "pets",
      title,
      terms: "Available on its scheduled date.",
      start: "2099-07-01T09:00",
    });
    await saveStructuredOffer(page);
    await publishStructuredOffer(page, true);

    await page.goto("/marketplace?channel=pet");
    await expect(publicOfferCard(page, offerTitle)).toBeVisible();
    await expect(publicOfferCard(page, title)).toHaveCount(0);

    await openStructuredOffers(page);
    const row = managedOfferRow(page, title);
    await expect(row.locator(".managedOfferStatus")).toHaveText("Scheduled");
    await row.getByRole("button", { name: "End offer", exact: true }).click();
    await page
      .getByRole("dialog", { name: /^Confirm ending / })
      .getByRole("button", { name: "Confirm end offer" })
      .click();
    await expect(row).toContainText("Ended");
  });
});
