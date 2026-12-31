import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import type { Database } from "../supabase/types/database";
import {
  backToOfferStep,
  goToOfferStep,
  managedOfferRow,
  offerSideLabels,
  openOfferOptions,
  publishStructuredOffer,
  saveStructuredOffer,
} from "./helpers/structured-offers";
import { acceptBusinessTerms } from "./helpers/business-terms";

const backend = "http://127.0.0.1:56821";
const app = "http://127.0.0.1:5366";
const publicKey = process.env.STRUCTURED_OFFER_LOCAL_PUBLIC_KEY;
const fixtureKey = process.env.STRUCTURED_OFFER_LOCAL_FIXTURE_KEY;
const enabled =
  process.env.STRUCTURED_OFFER_LOCAL_URL === backend &&
  !!publicKey &&
  !!fixtureKey;

function client(key: string) {
  if (!enabled) throw new Error("The disposable stack is required.");
  return createClient<Database>(backend, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

test("R4 real backend: publish, certified claim, edit history and redemption", async ({
  page,
  browser,
}, info) => {
  test.skip(
    !enabled || info.project.use.baseURL !== app,
    "Run only with the disposable structured-offer configuration.",
  );
  test.slow();
  const fixtures = client(fixtureKey!);
  const reviewer = client(publicKey!);
  const owner = client(publicKey!);
  const visitor = client(publicKey!);
  const guardianClient = client(publicKey!);
  const guardianEmail = "guardian-a@example.invalid";
  const guardianPassword = "Demo-only-Guardian-A!";
  const suffix = randomUUID().slice(0, 8);
  const email = `offer-${suffix}@example.invalid`;
  const password = `LocalOffer${randomUUID()}!`;
  const business = `Fern Pet Care ${suffix}`;
  const title = `Nail trim offer ${suffix}`;
  const originalTerms = "Book a grooming appointment before checkout.";
  const revisedTerms = "Book a grooming appointment at least a day ahead.";
  const petName = `Certified dog ${suffix}`;
  const guardianSignIn = await guardianClient.auth.signInWithPassword({
    email: guardianEmail,
    password: guardianPassword,
  });
  expect(guardianSignIn.error).toBeNull();
  const { data: petId, error: petError } = await guardianClient.rpc(
    "save_guardian_onboarding_pet",
    {
      p_submission_id: randomUUID(),
      p_name: petName,
      p_species: "dog",
    },
  );
  expect(petError).toBeNull();
  if (!petId) throw new Error("Guardian onboarding did not return a pet ID.");
  const evidencePath = `${guardianSignIn.data.user!.id}/contract.pdf`;
  const upload = await guardianClient.storage
    .from("adoption-evidence")
    .upload(
      evidencePath,
      new Blob(["%PDF-fixture"], { type: "application/pdf" }),
    );
  expect(upload.error).toBeNull();
  const evidence = await guardianClient
    .rpc("submit_adoption_evidence", {
      p_pet_id: petId,
      p_shelter_name: "Disposable fixture shelter",
      p_evidence_kind: "adoption_contract",
      p_evidence_path: evidencePath,
    })
    .single();
  expect(evidence.error).toBeNull();
  const reviewerSignIn = await reviewer.auth.signInWithPassword({
    email: "platform-admin@example.invalid",
    password: "Demo-only-Platform!",
  });
  expect(reviewerSignIn.error).toBeNull();
  const confirmation = await reviewer.rpc(
    "platform_record_shelter_confirmation",
    {
      p_evidence_review_id: evidence.data!.evidence_review_id,
      p_method: "phone",
      p_confirmed_by: "Fixture staff",
      p_confirmed_at: new Date().toISOString(),
      p_note: "Synthetic confirmation",
    },
  );
  expect(confirmation.error).toBeNull();
  const verification = await reviewer
    .rpc("review_adoption_evidence", {
      p_evidence_review_id: evidence.data!.evidence_review_id,
      p_decision: "verify",
    })
    .single();
  expect(verification.error).toBeNull();
  expect(verification.data?.review_status).toBe("verified");
  const createdUser = await fixtures.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  expect(createdUser.error).toBeNull();
  const signIn = await owner.auth.signInWithPassword({ email, password });
  expect(signIn.error).toBeNull();
  const organizationForm = {
    name: business,
    relationship: "independent",
    additionalLocations: [],
  };
  const onboarding = await owner
    .from("organization_onboarding_drafts")
    .insert({
      created_by: signIn.data.user!.id,
      partner_kind: "petbiz",
      form_data: organizationForm,
      status: "editing",
    })
    .select("id")
    .single();
  expect(onboarding.error).toBeNull();
  const organization = await owner.rpc("create_partner_organization", {
    p_partner_kind: "petbiz",
    p_form: organizationForm,
    p_draft_id: onboarding.data!.id,
  });
  expect(organization.error).toBeNull();
  const orgId = organization.data!;
  await acceptBusinessTerms(owner, orgId);
  const eventTitle = `Grooming fair ${suffix}`;
  const event = await fixtures
    .from("events")
    .insert({
      organization_id: orgId,
      created_by: signIn.data.user!.id,
      audience: "pet",
      category: "Community",
      title: eventTitle,
      summary: "Local test event.",
      status: "active",
      published_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  expect(event.error).toBeNull();
  const eventId = event.data!.id;
  const activation = await owner.rpc("set_organization_market_side", {
    p_organization_id: orgId,
    p_market_side: "pets",
    p_action: "activate",
  });
  expect(activation.error).toBeNull();
  const group = await owner
    .rpc("create_catalog_item_group", {
      p_organization_id: orgId,
      p_market_side: "pets",
      p_name: "Grooming",
    })
    .single();
  expect(group.error).toBeNull();
  const item = await owner
    .rpc("create_catalog_item", {
      p_organization_id: orgId,
      p_market_side: "pets",
      p_display_name: "Nail trim",
      p_item_group_id: group.data!.group_id,
    })
    .single();
  expect(item.error).toBeNull();

  await page.context().route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === app || origin === backend
      ? route.continue()
      : route.abort("blockedbyclient");
  });
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/partner/offers", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Create structured offer" }).click();
  await page.getByRole("radio", { name: offerSideLabels.pets }).check();
  await page.getByRole("radio", { name: "A catalog group" }).check();
  await page
    .getByRole("combobox", { name: "Catalog group" })
    .selectOption(group.data!.group_id);
  await goToOfferStep(page, 2);
  await page.getByRole("radio", { name: "Bundle deal" }).check();
  await page
    .getByRole("group", { name: "What does everyone else get?" })
    .getByRole("radio", { name: "A smaller reward" })
    .check();
  await page.getByLabel("Everyone else reward quantity").fill("1");
  await page.getByLabel("Purchase quantity").fill("3");
  await page
    .getByRole("combobox", { name: "Reward item", exact: true })
    .selectOption(item.data!.item_id);
  await page.getByLabel("Offer title").fill(title);
  await page
    .getByRole("textbox", { name: "Summary", exact: true })
    .fill("A grooming reward.");
  await page.locator('input[name="standardPrice"]').fill("45.00");
  await goToOfferStep(page, 3);
  const eventPicker = page.getByRole("combobox", { name: "Event (optional)" });
  await page.getByRole("radio", { name: "No expiration" }).check();
  await goToOfferStep(page, 4);
  await page
    .getByRole("textbox", { name: "Merchant terms" })
    .fill("Appointment required.");
  await page
    .getByLabel("Redemption instructions")
    .fill("Show this offer at checkout.");
  await page.getByRole("radio", { name: "Set my own limits" }).check();
  await openOfferOptions(page);
  await eventPicker.selectOption({ label: eventTitle });
  await page.getByLabel("Uses per Guardian (optional)").fill("2");
  await page.getByLabel("Uses per pet (optional)").fill("1");
  await page.getByLabel("Total uses available (optional)").fill("12");
  const preview = await saveStructuredOffer(page);
  await expect(preview.getByText(`Event: ${eventTitle}`)).toBeVisible();
  await expect(
    preview.getByText("Buy 3, get 1 free (Nail trim)"),
  ).toBeVisible();
  await expect(
    preview.getByText("Buy 3, get 2 free (Nail trim)"),
  ).toBeVisible();
  await expect(
    preview.getByRole("region", { name: "Claim limits" }),
  ).toContainText("Total uses available 12");

  const draft = await owner
    .from("offer_versions")
    .select("id,draft_revision")
    .eq("title", title)
    .eq("status", "draft")
    .single();
  expect(draft.error).toBeNull();
  const earlyPublish = await owner.rpc("publish_structured_offer", {
    p_offer_version_id: draft.data!.id,
    p_expected_revision: draft.data!.draft_revision,
  });
  expect(earlyPublish.error).toMatchObject({
    code: "23514",
    details: expect.stringContaining("merchant_terms_not_acknowledged"),
  });

  await expect(
    page.getByRole("button", { name: "Publish offer" }),
  ).toBeDisabled();
  await page.reload();
  await page.getByRole("button", { name: `Edit draft ${title}` }).click();
  await goToOfferStep(page, 3);
  await page.getByRole("radio", { name: "No expiration" }).check();
  await openOfferOptions(page);
  await expect(eventPicker).toHaveValue(eventId);
  await eventPicker.selectOption({ label: "No event" });
  await saveStructuredOffer(page);
  await expect(preview.getByText(`Event: ${eventTitle}`)).toHaveCount(0);
  await eventPicker.selectOption({ label: eventTitle });
  await backToOfferStep(page, 1);
  await expect(
    page.getByRole("combobox", { name: "Catalog group" }),
  ).toHaveValue(group.data!.group_id);
  await goToOfferStep(page, 2);
  await expect(page.getByLabel("Offer title")).toHaveValue(title);
  await expect(page.getByLabel("Purchase quantity")).toHaveValue("3");
  await expect(
    page.getByRole("combobox", { name: "Reward item", exact: true }),
  ).toHaveValue(item.data!.item_id);
  await goToOfferStep(page, 4);
  await page
    .getByRole("textbox", { name: "Merchant terms" })
    .fill(originalTerms);
  await openOfferOptions(page);
  await expect(page.getByLabel("Uses per Guardian (optional)")).toHaveValue(
    "2",
  );
  await expect(page.getByLabel("Uses per pet (optional)")).toHaveValue("1");
  await expect(page.getByLabel("Total uses available (optional)")).toHaveValue(
    "12",
  );
  await page.getByLabel("Uses per pet (optional)").clear();
  await saveStructuredOffer(page);
  await expect(preview.getByText(originalTerms)).toBeVisible();
  await page
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await page.getByRole("button", { name: "Publish offer" }).click();
  await expect(
    page.getByRole("heading", { name: "Offer published" }),
  ).toBeVisible();

  const listed = await visitor.rpc("public_structured_offers", {
    p_organization_id: orgId,
    p_market_side: "pets",
    p_event_id: eventId,
  });
  expect(listed.error).toBeNull();
  expect(listed.data).toEqual([
    expect.objectContaining({
      title,
      event_title: eventTitle,
      terms: originalTerms,
      open_ended: true,
      scope_group_name: "Grooming",
      reward_form: "doubled",
      per_guardian_limit: 2,
      per_pet_limit: null,
      availability_limit: 12,
      standard_benefit: expect.objectContaining({
        buy_quantity: 3,
        reward_quantity: 1,
      }),
      certified_benefit: expect.objectContaining({
        buy_quantity: 3,
        reward_quantity: 2,
      }),
    }),
  ]);
  await page.getByRole("button", { name: "Back to structured offers" }).click();
  await page.getByRole("button", { name: `View offer ${title}` }).click();
  await expect(
    preview.getByText("Buy 3, get 2 free (Nail trim)"),
  ).toBeVisible();
  await expect(
    preview.getByRole("button", { name: "Publish offer" }),
  ).toHaveCount(0);
  await page.goto("/partner/offers/structured");
  await expect(page).toHaveURL(/\/partner\/offers$/);
  await expect(
    page.getByRole("button", { name: `View offer ${title}` }),
  ).toBeVisible();
  await page.goto(`/events/${eventId}`);
  const eventOffers = page.getByRole("region", {
    name: "Offers for this event",
  });
  await expect(
    eventOffers.getByRole("link", { name: title, exact: true }),
  ).toBeVisible();
  await page.goto("/marketplace?channel=pet");
  const offerLink = page.getByRole("link", { name: title, exact: true });
  const card = page.getByRole("article").filter({ has: offerLink });
  await expect(card).toContainText("Buy 3, get 1 free (Nail trim)");
  await expect(card).toContainText("Buy 3, get 2 free (Nail trim)");
  await expect(card.getByRole("link", { name: eventTitle })).toHaveAttribute(
    "href",
    `/events/${eventId}`,
  );
  await offerLink.click();
  await expect(page.getByRole("link", { name: eventTitle })).toBeVisible();
  const limits = page.getByRole("region", { name: "Claim limits" });
  await expect(limits).toContainText("Uses per Guardian 2");
  await expect(limits).toContainText("Total uses available 12");
  await expect(limits.getByText("Uses per pet")).toHaveCount(0);
  const offerPath = new URL(page.url()).pathname;
  const guardianContext = await browser.newContext({
    baseURL: app,
    viewport: info.project.use.viewport,
    serviceWorkers: "block",
  });
  try {
    await guardianContext.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return origin === app || origin === backend
        ? route.continue()
        : route.abort("blockedbyclient");
    });
    const guardian = await guardianContext.newPage();
    await guardian.goto("/login?next=" + encodeURIComponent(offerPath));
    await guardian.getByLabel("Email address").fill(guardianEmail);
    await guardian
      .getByLabel("Password", { exact: true })
      .fill(guardianPassword);
    await guardian
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await expect(guardian).toHaveURL(app + offerPath);
    const claimPanel = guardian.getByRole("region", {
      name: "Claim this offer",
    });
    await claimPanel.getByRole("radio", { name: petName }).check();
    await expect(
      claimPanel.getByText(`${petName} · Certified benefit`, { exact: true }),
    ).toBeVisible();
    await expect(
      claimPanel.getByText("Buy 3, get 2 free (Nail trim)"),
    ).toBeVisible();
    await claimPanel.getByRole("button", { name: "Get my code" }).click();
    await expect(
      guardian.getByRole("heading", { name: "Your private code" }),
    ).toBeFocused();
    const privateCode = guardian.locator(".marketCode code");
    await expect(privateCode).toHaveText(
      /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/,
    );
    const code = await privateCode.innerText();

    await page.goto("/partner/offers");
    const offer = managedOfferRow(page, title);
    await offer
      .getByRole("button", { name: "Edit offer", exact: true })
      .click();
    await goToOfferStep(page, 4);
    await page
      .getByRole("textbox", { name: "Merchant terms" })
      .fill(revisedTerms);
    await saveStructuredOffer(page);
    await publishStructuredOffer(page);
    await page
      .getByRole("button", { name: "Back to structured offers" })
      .click();
    await offer.getByText("Offer change history", { exact: true }).click();
    const version = offer.getByRole("listitem").filter({
      has: page.getByText("Version 2", { exact: true }),
    });
    await expect(version).toContainText("Changed: Merchant terms");
    await expect(version.locator("time").first()).toHaveAttribute(
      "datetime",
      /\d{4}-\d{2}-\d{2}/,
    );

    await guardian.goto(offerPath);
    await expect(
      guardian.getByText(revisedTerms, { exact: true }),
    ).toBeVisible();
    await guardian.goto("/pets/" + petId);
    const card = guardian.getByRole("article").filter({ hasText: title });
    await card.getByText("As claimed", { exact: true }).click();
    await expect(card.getByText(originalTerms, { exact: true })).toBeVisible();
    await expect(card.getByText(revisedTerms, { exact: true })).toHaveCount(0);
    await expect(card).toContainText("Certified tier");

    await page.goto("/redeem");
    await page.getByLabel("Customer’s code").fill(code);
    const confirm = page.getByRole("button", { name: "Mark as used" });
    await expect(confirm).toHaveCount(0);
    await page.getByRole("button", { name: "Check code" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Valid code");
    page.once("dialog", (dialog) => dialog.accept());
    await confirm.click();
    await expect(page.getByRole("status")).toContainText("Marked as used.");
    await expect(confirm).toHaveCount(0);
  } finally {
    await guardianContext.close();
  }
});
