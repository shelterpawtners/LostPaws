import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { acceptBusinessTerms } from "./helpers/business-terms";

const origin = "http://127.0.0.1:57321";
const key = process.env.PLAYWRIGHT_SUPABASE_PUBLISHABLE_KEY;
const enabled = process.env.PLAYWRIGHT_SUPABASE_URL === origin && !!key;
const owner = ["partner-admin@example.invalid", "Demo-only-Partner!"] as const;
const publisher = [
  "partner-b@example.invalid",
  "Demo-only-Partner-B!",
] as const;
const outsider = [
  "guardian-b@example.invalid",
  "Demo-only-Guardian-B!",
] as const;
const saveEndpoint = origin + "/rest/v1/rpc/save_partner_profile";
const feedback = "partner-profile-save-status";
const name = "M3 synthetic business " + Date.now();
let orgId: string;
let ownerDb: ReturnType<typeof client>;
let publisherDb: ReturnType<typeof client>;

function client() {
  if (!enabled || !key)
    throw new Error("M3 tests require their disposable stack.");
  return createClient(origin, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function fixtureClient() {
  const fixtureKey = process.env.M3_DISPOSABLE_SERVICE_KEY;
  if (!enabled || !fixtureKey)
    throw new Error("The M3 disposable fixture key is required.");
  return createClient(origin, fixtureKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function login(page: Page, account: readonly [string, string] = owner) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(account[0]);
  await page.getByLabel("Password", { exact: true }).fill(account[1]);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function openProfile(page: Page) {
  await page.goto("/business");
  await page.getByLabel("Organization").selectOption(orgId);
  await expect(
    page.getByRole("button", { name: /Save (draft|changes)/ }),
  ).toBeEnabled();
}

async function openDetails(page: Page, label: string) {
  if (label === "Business hours") {
    await page
      .getByRole("button", { name: "Business hours", exact: true })
      .click();
    return;
  }
  if (
    [
      "More about your business",
      "Categories",
      "Social links",
      "Private contacts",
    ].includes(label)
  ) {
    await page
      .getByRole("button", { name: "Optional details", exact: true })
      .click();
  }
  const details = page
    .locator("details")
    .filter({ has: page.getByText(label, { exact: true }) });
  if ((await details.getAttribute("open")) === null)
    await details.locator("summary").click();
}

async function savedCopy() {
  const result = await ownerDb
    .from("organization_partner_profiles")
    .select("public_description,publication_status,updated_at")
    .eq("organization_id", orgId)
    .single();
  expect(result.error).toBeNull();
  return result.data!;
}

test.describe.serial("M3 atomic profile editor with pinned L3", () => {
  test.skip(!enabled, "Run only with the isolated M3 configuration.");

  test.beforeAll(async () => {
    ownerDb = client();
    publisherDb = client();
    const a = await ownerDb.auth.signInWithPassword({
      email: owner[0],
      password: owner[1],
    });
    const b = await publisherDb.auth.signInWithPassword({
      email: publisher[0],
      password: publisher[1],
    });
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    const draft = await ownerDb
      .from("organization_onboarding_drafts")
      .upsert(
        {
          created_by: a.data.user!.id,
          partner_kind: "petbiz",
          form_data: {
            name,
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
    expect(draft.error).toBeNull();
    const result = await ownerDb.rpc("create_partner_organization", {
      p_partner_kind: "petbiz",
      p_form: { name, relationship: "independent", additionalLocations: [] },
      p_draft_id: draft.data!.id,
    });
    expect(result.error).toBeNull();
    orgId = result.data;
    await acceptBusinessTerms(ownerDb, orgId);
    const membership = await fixtureClient()
      .from("organization_memberships")
      .insert({
        organization_id: orgId,
        user_id: b.data.user!.id,
        role: "publisher",
        status: "active",
      });
    expect(membership.error).toBeNull();
  });

  test("one save persists every section, then reload restores them", async ({
    page,
  }, info) => {
    await login(page);
    await openProfile(page);
    await page
      .getByLabel("Public description")
      .fill("Synthetic pet care and grooming.");
    await page
      .getByLabel("Public website")
      .fill("https://business.example.invalid");
    await page.getByLabel("Public email").fill("public@example.invalid");
    await page.getByLabel("Public phone").fill("313-555-0100");
    await page.getByLabel("How customers are served").selectOption("online");
    await openDetails(page, "More about your business");
    await page
      .getByLabel("About your business")
      .fill("Daytime appointments only.");
    await page
      .getByLabel("Booking URL")
      .fill("https://business.example.invalid/booking");
    await page
      .getByLabel("Order or ecommerce URL")
      .fill("https://business.example.invalid/shop");
    await page
      .getByLabel("Service area", { exact: true })
      .fill("Metro Detroit");
    await page
      .getByLabel("Species served (comma separated)")
      .fill("Dogs, Cats");
    await openDetails(page, "Categories");
    const category = page
      .locator("details")
      .filter({ has: page.getByText("Categories", { exact: true }) })
      .getByRole("checkbox")
      .first();
    await category.check();
    await openDetails(page, "Social links");
    await page
      .getByLabel("instagram URL", { exact: false })
      .fill("https://social.example.invalid/business");
    await openDetails(page, "Business hours");
    await page
      .getByRole("group", { name: "Monday", exact: true })
      .getByRole("checkbox")
      .uncheck();
    await page.getByLabel("Monday opening time").fill("08:30");
    await page.getByLabel("Monday closing time").fill("16:30");
    await openDetails(page, "Private contacts");
    await page.getByLabel("Primary contact name").fill("Sample Owner");
    await page
      .getByLabel("Primary contact email")
      .fill("owner@example.invalid");
    await page.getByLabel("Primary contact phone").fill("313-555-0101");
    await page
      .getByLabel("Operational/redemption contact name")
      .fill("Sample Manager");
    await page
      .getByLabel("Operational/redemption email")
      .fill("ops@example.invalid");
    await page.getByLabel("Operational/redemption phone").fill("313-555-0102");
    const writes: string[] = [];
    page.on("request", (request) => {
      if (
        request.url().startsWith(origin + "/rest/v1/") &&
        !["GET", "HEAD", "OPTIONS"].includes(request.method())
      )
        writes.push(new URL(request.url()).pathname);
    });
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByTestId(feedback)).toContainText(
      "Saved as a private draft",
    );
    expect(writes).toEqual(["/rest/v1/rpc/save_partner_profile"]);
    await page.reload();
    await expect(page.getByLabel("Public description")).toHaveValue(
      "Synthetic pet care and grooming.",
    );
    await expect(page.getByLabel("Public email")).toHaveValue(
      "public@example.invalid",
    );
    await expect(page.getByLabel("Public website")).toHaveValue(
      "https://business.example.invalid",
    );
    await expect(page.getByLabel("Public phone")).toHaveValue("313-555-0100");
    await expect(page.getByLabel("How customers are served")).toHaveValue(
      "online",
    );
    await openDetails(page, "More about your business");
    await expect(page.getByLabel("About your business")).toHaveValue(
      "Daytime appointments only.",
    );
    await expect(page.getByLabel("Booking URL")).toHaveValue(
      "https://business.example.invalid/booking",
    );
    await expect(page.getByLabel("Order or ecommerce URL")).toHaveValue(
      "https://business.example.invalid/shop",
    );
    await expect(page.getByLabel("Service area", { exact: true })).toHaveValue(
      "Metro Detroit",
    );
    await expect(
      page.getByLabel("Species served (comma separated)"),
    ).toHaveValue("Dogs, Cats");
    await openDetails(page, "Categories");
    await expect(category).toBeChecked();
    await openDetails(page, "Social links");
    await expect(
      page.getByLabel("instagram URL", { exact: false }),
    ).toHaveValue("https://social.example.invalid/business");
    await openDetails(page, "Business hours");
    await expect(page.getByLabel("Monday opening time")).toHaveValue("08:30");
    await expect(page.getByLabel("Monday closing time")).toHaveValue("16:30");
    await openDetails(page, "Private contacts");
    await expect(page.getByLabel("Primary contact name")).toHaveValue(
      "Sample Owner",
    );
    await expect(page.getByLabel("Primary contact email")).toHaveValue(
      "owner@example.invalid",
    );
    await expect(page.getByLabel("Primary contact phone")).toHaveValue(
      "313-555-0101",
    );
    await expect(
      page.getByLabel("Operational/redemption contact name"),
    ).toHaveValue("Sample Manager");
    await expect(page.getByLabel("Operational/redemption email")).toHaveValue(
      "ops@example.invalid",
    );
    await expect(page.getByLabel("Operational/redemption phone")).toHaveValue(
      "313-555-0102",
    );
    if (process.env.M3_CAPTURE === "1")
      await page.screenshot({
        path: info.outputPath("m3-desktop-editor.png"),
        fullPage: true,
      });
  });

  test("category failure rolls back the actual transaction and preserves entered values", async ({
    page,
  }) => {
    await login(page);
    await openProfile(page);
    const existing = await savedCopy();
    await page
      .getByLabel("Public description")
      .fill("A draft edit that should roll back.");
    await page.route(saveEndpoint, (route) => {
      const args = route.request().postDataJSON();
      args.p_profile.categories = ["00000000-0000-4000-8000-000000abcdef"];
      return route.continue({ postData: JSON.stringify(args) });
    });
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Unknown or retired category",
    );
    await expect(page.getByLabel("Public description")).toHaveValue(
      "A draft edit that should roll back.",
    );
    expect(await savedCopy()).toEqual(existing);
    await page.unroute(saveEndpoint);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByTestId(feedback)).toContainText(
      "Saved as a private draft",
    );
  });

  test("concurrent saves leave one winner and keep the stale editor recoverable", async ({
    page,
  }) => {
    await login(page);
    await openProfile(page);
    const other = await page.context().newPage();
    await openProfile(other);
    await page.getByLabel("Public description").fill("Concurrent edit A");
    await other.getByLabel("Public description").fill("Concurrent edit B");
    const responses = await Promise.all(
      [page, other].map(async (tab) => {
        const response = tab.waitForResponse(
          (result) => result.url() === saveEndpoint,
        );
        await tab.getByRole("button", { name: "Save draft" }).click();
        return { tab, ok: (await response).ok() };
      }),
    );
    expect(responses.filter((result) => result.ok)).toHaveLength(1);
    const losing = responses.find((result) => !result.ok)!.tab;
    await expect(losing.getByRole("alert")).toContainText(
      "Your edits are still here",
    );
    await expect(
      losing.getByRole("button", { name: "Save draft" }),
    ).toBeDisabled();
    const winningCopy = (await savedCopy()).public_description;
    await expect(losing.getByLabel("Public description")).not.toHaveValue(
      winningCopy,
    );
    losing.once("dialog", (dialog) => dialog.accept());
    await losing.getByRole("button", { name: "Reload saved profile" }).click();
    await expect(losing.getByLabel("Public description")).toHaveValue(
      winningCopy,
    );
    await other.close();
  });

  test("publisher can save their fields and unauthorized sections and tenants fail", async ({
    page,
  }) => {
    await login(page, publisher);
    await openProfile(page);
    await expect(page.getByLabel("Public email")).toBeDisabled();
    await expect(
      page.getByText("Private contacts", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Categories", { exact: true })).toHaveCount(0);
    await page
      .getByLabel("Public description")
      .fill("Publisher can update public copy.");
    const request = page.waitForRequest(saveEndpoint);
    await page.getByRole("button", { name: "Save draft" }).click();
    expect((await request).postDataJSON().p_profile).toEqual({
      public_description: "Publisher can update public copy.",
    });
    await expect(page.getByTestId(feedback)).toContainText(
      "Saved as a private draft",
    );
    const saved = await savedCopy();
    const forbidden = await publisherDb.rpc("save_partner_profile", {
      p_organization_id: orgId,
      p_profile: { contacts: { primary_contact_name: "Unauthorized" } },
      p_expected_updated_at: saved.updated_at,
    });
    expect(forbidden.error?.code).toBe("42501");
    const other = client();
    const result = await other.auth.signInWithPassword({
      email: outsider[0],
      password: outsider[1],
    });
    expect(result.error).toBeNull();
    const cross = await other.rpc("save_partner_profile", {
      p_organization_id: orgId,
      p_profile: { public_description: "Wrong tenant" },
      p_expected_updated_at: saved.updated_at,
    });
    expect(cross.error?.code).toBe("42501");
    expect(await savedCopy()).toEqual(saved);

    const identity = await publisherDb.auth.getUser();
    expect(identity.error).toBeNull();
    const admin = await fixtureClient()
      .from("organization_memberships")
      .update({ role: "administrator" })
      .eq("organization_id", orgId)
      .eq("user_id", identity.data.user!.id);
    expect(admin.error).toBeNull();
    await page.reload();
    await expect(page.getByLabel("Public email")).toBeEnabled();
    await openDetails(page, "Private contacts");
    await page.getByLabel("Primary contact name").fill("Sample Administrator");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByTestId(feedback)).toContainText(
      "Saved as a private draft",
    );
    const contacts = await ownerDb
      .from("organization_private_contacts")
      .select("primary_contact_name")
      .eq("organization_id", orgId)
      .single();
    expect(contacts.error).toBeNull();
    expect(contacts.data?.primary_contact_name).toBe("Sample Administrator");
  });

  test("missing RPC fails closed, and logo and publication still work at phone width", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page);
    await openProfile(page);
    const dock = page.getByRole("navigation", { name: "Business navigation" });
    await expect(dock).toBeVisible();
    const dockHeight = await dock.evaluate((element) => element.offsetHeight);
    const stickyOffset = await page
      .locator(".partnerOnboardingSticky")
      .evaluate((element) => parseFloat(getComputedStyle(element).bottom));
    expect(stickyOffset).toBeGreaterThanOrEqual(dockHeight);
    await page
      .getByLabel("Public description")
      .fill("Mobile publication fixture.");
    let directWrites = 0;
    page.on("request", (request) => {
      if (
        request.url().startsWith(origin + "/rest/v1/") &&
        request.url() !== saveEndpoint &&
        !["GET", "HEAD", "OPTIONS"].includes(request.method())
      )
        directWrites++;
    });
    const prior = await savedCopy();
    await page.route(saveEndpoint, (route) =>
      route.fulfill({
        status: 404,
        json: { code: "PGRST202", message: "Fixture missing procedure" },
        headers: { "access-control-allow-origin": "*" },
      }),
    );
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "saving is unavailable",
    );
    expect(directWrites).toBe(0);
    expect(await savedCopy()).toEqual(prior);
    await expect(page.getByLabel("Public description")).toHaveValue(
      "Mobile publication fixture.",
    );
    await page.unroute(saveEndpoint);
    await page
      .getByRole("button", { name: "Optional details", exact: true })
      .click();
    await page.getByLabel("Business logo").setInputFiles({
      name: "m3-synthetic.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBj0AAAAASUVORK5CYII=",
        "base64",
      ),
    });
    await expect(page.getByText("Logo uploaded.")).toBeVisible();
    await page
      .getByRole("button", { name: "Publish profile", exact: true })
      .click();
    await expect(page.getByTestId(feedback)).toContainText("Published.");
    expect((await savedCopy()).publication_status).toBe("published");
    const visible = await client().rpc("public_partner_profile_details", {
      p_organization_id: orgId,
    });
    expect(visible.error).toBeNull();
    expect(visible.data?.description).toBe("Mobile publication fixture.");
    await page.reload();
    await expect(page.getByLabel("Public description")).toHaveValue(
      "Mobile publication fixture.",
    );
    await page
      .getByRole("button", { name: "Optional details", exact: true })
      .click();
    await expect(page.locator(".partnerProfileLogoPreview")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    if (process.env.M3_CAPTURE === "1")
      await page.screenshot({
        path: info.outputPath("m3-mobile-editor.png"),
        fullPage: true,
      });
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Unpublish profile" }).click();
    await expect(page.getByTestId(feedback)).toContainText("Unpublished.");
    expect((await savedCopy()).publication_status).toBe("unpublished");
    const hidden = await client().rpc("public_partner_profile_details", {
      p_organization_id: orgId,
    });
    expect(hidden.error).toBeNull();
    expect(hidden.data).toBeNull();
  });

  test("a moderated profile can save changes without becoming public", async ({
    page,
  }) => {
    const moderated = await fixtureClient()
      .from("organization_partner_profiles")
      .update({ publication_status: "suspended" })
      .eq("organization_id", orgId);
    expect(moderated.error).toBeNull();
    await login(page);
    await openProfile(page);
    await expect(
      page.getByRole("button", { name: "Publish profile", exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Unpublish profile" }),
    ).toBeDisabled();
    await page
      .getByLabel("Public description")
      .fill("Edited during moderation.");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId(feedback)).toContainText(
      "moderation status is unchanged",
    );
    expect((await savedCopy()).publication_status).toBe("suspended");
  });
});
