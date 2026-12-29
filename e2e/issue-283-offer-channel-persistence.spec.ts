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
const vendorEmail = `channel-persist-vendor-${runSuffix}@example.invalid`;
const vendorPassword = "Audit-only-Password9!";
const orgName = `Playwright Channel Vendor ${runSuffix}`;
const offerTitle = `Playwright channel persistence offer ${runSuffix}`;
const eventTitle = `Playwright Lost Lands ${runSuffix}`;

test.describe("Issue #283 marketplace side and event persistence", () => {
  let organizationId: string;
  let vendorDb: ReturnType<typeof createClient<Database>>;

  test.beforeAll(async () => {
    const supabaseUrl = process.env.PLAYWRIGHT_SUPABASE_URL;
    const supabaseKey = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY;
    expect(supabaseUrl).toBeTruthy();
    expect(supabaseKey).toBeTruthy();

    vendorDb = createClient<Database>(supabaseUrl!, supabaseKey!);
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
          partner_kind: "petbiz",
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

    const { data: createdOrganization, error: organizationError } =
      await vendorDb.rpc("create_partner_organization", {
        p_partner_kind: "petbiz",
        p_form: {
          name: orgName,
          relationship: "independent",
          additionalLocations: [],
        },
        p_draft_id: draft!.id,
      });
    expect(organizationError).toBeNull();
    expect(createdOrganization).toBeTruthy();
    organizationId = createdOrganization!;
    await acceptBusinessTerms(vendorDb, organizationId);
    const active = await vendorDb.rpc("set_organization_market_side", {
      p_organization_id: organizationId,
      p_market_side: "people",
      p_action: "activate",
    });
    expect(active.error).toBeNull();
  });

  async function signIn(page: Page) {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(vendorEmail);
    await page.getByLabel("Password", { exact: true }).fill(vendorPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  }

  test("a People revision keeps its side and adds an event when published", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/events");
    await page.getByRole("button", { name: /Add an event/ }).click();
    await page.getByLabel("Who is it for?").selectOption("human");
    await page.getByLabel("Title").fill(eventTitle);
    await page
      .getByLabel("Summary")
      .fill("A regression check event for a structured offer.");
    await page.getByRole("button", { name: "Save event" }).click();
    const eventDraft = page.locator(".evDrafts li", { hasText: eventTitle });
    await eventDraft.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText(/Published\. It now appears/)).toBeVisible();

    await page.goto("/partner/offers");
    await page
      .getByRole("combobox", { name: "Business" })
      .selectOption(organizationId);
    await fillStructuredOffer(page, {
      side: "people",
      title: offerTitle,
      terms: "Initial offer terms.",
    });
    await saveStructuredOffer(page);
    await publishStructuredOffer(page);
    await page
      .getByRole("button", { name: "Back to structured offers" })
      .click();

    const row = managedOfferRow(page, offerTitle);
    await row.getByRole("button", { name: "Edit offer" }).click();
    const side = page.locator('[data-form-step="who"]');
    await expect(side).toContainText(
      "This reward is for Something for the person",
    );
    await expect(
      side.getByRole("radio", { name: "Something for the person" }),
    ).toHaveCount(0);
    await goToOfferStep(page, 3);
    await goToOfferStep(page, 4);
    await page
      .getByRole("textbox", { name: "Merchant terms" })
      .fill("Revised terms for the event.");
    await openOfferOptions(page);
    const event = page.getByLabel("Event (optional)");
    await event.selectOption({ label: eventTitle });
    const eventId = await event.inputValue();
    expect(eventId).toBeTruthy();
    await saveStructuredOffer(page);

    await page.goto("/marketplace?channel=rave");
    const card = publicOfferCard(page, offerTitle);
    await expect(card).toContainText("Initial offer terms.");
    await expect(card.getByRole("link", { name: eventTitle })).toHaveCount(0);

    await page.goto("/partner/offers");
    await row.getByRole("button", { name: "Edit draft " + offerTitle }).click();
    await expect(side).toContainText(
      "This reward is for Something for the person",
    );
    await goToOfferStep(page, 4);
    await expect(
      page.getByRole("textbox", { name: "Merchant terms" }),
    ).toHaveValue("Revised terms for the event.");
    await openOfferOptions(page);
    await expect(event).toHaveValue(eventId);
    await expect(await saveStructuredOffer(page)).toContainText(eventTitle);
    await publishStructuredOffer(page);

    const listed = await vendorDb.rpc("public_structured_offers", {
      p_market_side: "people",
      p_organization_id: organizationId,
      p_event_id: eventId,
    });
    expect(listed.error).toBeNull();
    expect(listed.data).toEqual([
      expect.objectContaining({
        title: offerTitle,
        market_side: "people",
        version_number: 2,
        event_id: eventId,
      }),
    ]);

    await page.goto("/marketplace?channel=rave");
    await expect(card).toContainText("People");
    await expect(card).toContainText("Revised terms for the event.");
    await expect(card.getByRole("link", { name: eventTitle })).toHaveAttribute(
      "href",
      "/events/" + eventId,
    );
    await page.goto("/events/" + eventId);
    const eventOffers = page.getByRole("region", {
      name: "Offers for this event",
    });
    await expect(
      eventOffers.getByRole("link", { name: offerTitle, exact: true }),
    ).toBeVisible();
    await page.goto("/marketplace?channel=pet");
    await expect(
      page.getByRole("heading", { name: /marketplace/i, level: 1 }),
    ).toBeVisible();
    await expect(card).toHaveCount(0);
  });
});
