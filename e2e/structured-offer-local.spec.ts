import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import type { Database } from "../supabase/types/database";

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

test("owner resumes a real draft, acknowledges terms and publishes an offer", async ({
  page,
  browser,
}, info) => {
  test.skip(
    !enabled || info.project.use.baseURL !== app,
    "Run only with the disposable structured-offer configuration.",
  );
  const admin = client(fixtureKey!);
  const owner = client(publicKey!);
  const visitor = client(publicKey!);
  const suffix = randomUUID().slice(0, 8);
  const email = `offer-${suffix}@example.invalid`;
  const password = `LocalOffer${randomUUID()}!`;
  const business = `Fern Pet Care ${suffix}`;
  const title = `Nail trim offer ${suffix}`;
  const createdUser = await admin.auth.admin.createUser({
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
  const eventTitle = `Grooming fair ${suffix}`;
  const event = await admin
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

  // Exercise conversion and fresh creation in separate runs on the same
  // disposable stack while the legacy fixture is still available.
  const convertFixture = process.env.R3_HELD_CONVERSION_FIXTURE === "1";
  if (convertFixture) {
    const legacy = await owner.rpc("create_partner_offer", {
      p_organization_id: orgId,
      p_terms: {
        title,
        summary: "A grooming reward.",
        terms: "Appointment required.",
        redemption_instructions: "Ask at checkout.",
        event_id: eventId,
      },
    });
    expect(legacy.error).toBeNull();
    const live = await owner.rpc("set_partner_offer_state", {
      p_offer_id: legacy.data!,
      p_action: "publish",
    });
    expect(live.error).toBeNull();
  }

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
  if (convertFixture) {
    await page
      .getByText(`Move ${title} to the new offer format`, { exact: true })
      .click();
    await page
      .getByRole("combobox", { name: `Market side for ${title}` })
      .selectOption("pets");
    await page
      .getByRole("button", { name: "Move to the new offer format" })
      .click();
    await expect(page.getByLabel("Offer title")).toHaveValue(title);
  } else {
    await page.getByRole("button", { name: "Create structured offer" }).click();
    await page
      .getByRole("combobox", { name: "Market side" })
      .selectOption("pets");
  }
  await page
    .getByRole("combobox", { name: "Offer scope" })
    .selectOption("group");
  await page
    .getByRole("combobox", { name: "Catalog group" })
    .selectOption(group.data!.group_id);
  await page
    .getByRole("combobox", { name: "Reward form" })
    .selectOption("doubled");
  await page
    .getByRole("combobox", { name: "Benefit type" })
    .selectOption("buy_x_get_y");
  await page.getByLabel("Standard reward quantity").fill("1");
  await page.getByLabel("Purchase quantity").fill("3");
  await page.getByLabel("Claims per Guardian (optional)").fill("2");
  await page.getByLabel("Claims per pet (optional)").fill("1");
  await page.getByLabel("Total claims available (optional)").fill("12");
  await page
    .getByRole("combobox", { name: "Reward item", exact: true })
    .selectOption(item.data!.item_id);
  await page.getByLabel("Offer title").fill(title);
  const eventPicker = page.getByRole("combobox", { name: "Event (optional)" });
  if (convertFixture) await expect(eventPicker).toHaveValue(eventId);
  await eventPicker.selectOption({ label: eventTitle });
  await page
    .getByRole("textbox", { name: "Summary", exact: true })
    .fill("A grooming reward.");
  await page.getByLabel("Merchant terms").fill("Appointment required.");
  await page
    .getByLabel("Redemption instructions")
    .fill("Show this offer at checkout.");
  await page.getByRole("button", { name: "Save and preview" }).click();
  const preview = page.getByRole("region", { name: "Offer preview" });
  await expect(preview.getByText(`Event: ${eventTitle}`)).toBeVisible();
  await expect(
    preview.getByText("Buy 3, get 1 free (Nail trim)"),
  ).toBeVisible();
  await expect(
    preview.getByText("Buy 3, get 2 free (Nail trim)"),
  ).toBeVisible();
  await expect(
    preview.getByRole("region", { name: "Claim limits" }),
  ).toContainText("Total claims available 12");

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

  await page.reload();
  await page.getByRole("button", { name: `Edit draft ${title}` }).click();
  await expect(eventPicker).toHaveValue(eventId);
  await eventPicker.selectOption({ label: "No event" });
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(preview).toBeVisible();
  await expect(preview.getByText(`Event: ${eventTitle}`)).toHaveCount(0);
  await eventPicker.selectOption({ label: eventTitle });
  await expect(page.getByLabel("Offer title")).toHaveValue(title);
  await expect(page.getByLabel("Purchase quantity")).toHaveValue("3");
  await expect(page.getByLabel("Claims per Guardian (optional)")).toHaveValue(
    "2",
  );
  await expect(page.getByLabel("Claims per pet (optional)")).toHaveValue("1");
  await expect(
    page.getByLabel("Total claims available (optional)"),
  ).toHaveValue("12");
  await page.getByLabel("Claims per pet (optional)").clear();
  await expect(
    page.getByRole("combobox", { name: "Catalog group" }),
  ).toHaveValue(group.data!.group_id);
  await expect(
    page.getByRole("combobox", { name: "Reward item", exact: true }),
  ).toHaveValue(item.data!.item_id);
  await page
    .getByLabel("Merchant terms")
    .fill("Book a grooming appointment before checkout.");
  await page.getByRole("button", { name: "Save and preview" }).click();
  await expect(
    preview.getByText("Book a grooming appointment before checkout."),
  ).toBeVisible();
  await preview
    .getByRole("checkbox", { name: /I confirm the merchant terms/ })
    .check();
  await preview.getByRole("button", { name: "Publish offer" }).click();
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
      terms: "Book a grooming appointment before checkout.",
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
  await expect(limits).toContainText("Claims per Guardian 2");
  await expect(limits).toContainText("Total claims available 12");
  await expect(limits.getByText("Claims per pet")).toHaveCount(0);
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
    await guardian
      .getByLabel("Email address")
      .fill("guardian-a@example.invalid");
    await guardian
      .getByLabel("Password", { exact: true })
      .fill("Demo-only-Guardian-A!");
    await guardian
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await expect(guardian).toHaveURL(app + offerPath);
    await guardian.getByRole("button", { name: "Get my code" }).click();
    await expect(
      guardian.getByRole("heading", { name: "Your private code" }),
    ).toBeFocused();
    const privateCode = guardian.locator(".marketCode code");
    await expect(privateCode).not.toBeEmpty();

    await page.goto("/redeem");
    await page
      .getByLabel("Manual redemption code")
      .fill(await privateCode.innerText());
    const confirm = page.getByRole("button", { name: "Confirm utilization" });
    await expect(confirm).toHaveCount(0);
    await page.getByRole("button", { name: "Validate code" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Valid claim");
    page.once("dialog", (dialog) => dialog.accept());
    await confirm.click();
    await expect(page.getByRole("status")).toContainText(
      "Utilization confirmed.",
    );
    await expect(confirm).toHaveCount(0);
  } finally {
    await guardianContext.close();
  }
});
