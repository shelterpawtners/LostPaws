import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { selectedOrgStorageKey } from "../src/lib/organization-selection";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  userId,
} from "./helpers/intercepted-harness";

const listingId = "20000000-0000-4000-8000-000000000010";
const requestId = "20000000-0000-4000-8000-000000000011";
const listing = {
  listing_id: listingId,
  display_name: "Fern Pet Services",
  city: "Royal Oak",
  state_province: "MI",
  category: "Grooming",
  listing_status: "unclaimed",
  is_participating: false,
};
const path = "/directory?browse=listings";
const detailPath = `${path}&listing=${listingId}`;
const shelter = {
  ...listing,
  display_name: "Fern Animal Shelter",
  category: "Animal welfare",
  organization_type_code: "shelter",
  street_address_1: "10 Sample Road",
  postal_code: "48067",
  website_url: "https://shelter.example.invalid/",
  public_email: "hello@shelter.example.invalid",
  source_reference: "https://shelter.example.invalid/about",
  source_observed_at: "2026-12-09T00:00:00Z",
};

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
});

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`public shelter listing and claim entry at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockBackend(
      page,
      async (route, routePath) => {
        switch (routePath) {
          case "/rest/v1/rpc/public_directory_listings":
            await json(route, [shelter]);
            return true;
          case "/rest/v1/rpc/public_directory_listing":
            expect(route.request().postDataJSON()).toEqual({
              p_listing_id: listingId,
            });
            await json(route, [shelter]);
            return true;
          case "/rest/v1/organization_access_requests":
            await json(route, []);
            return true;
          default:
            return false;
        }
      },
      { mockPasswordSignIn: true },
    );
    await page.goto(path);
    await page
      .getByRole("link", { name: shelter.display_name, exact: true })
      .click();
    await expect(page).toHaveURL(detailPath);
    await expect(
      page.getByRole("heading", { name: shelter.display_name, level: 1 }),
    ).toBeFocused();
    const detail = page.locator(".dirListingDetail");
    await expect(detail).toContainText(
      "This page was prepared by ShelterPawtners from public sources, such as the state shelter list or the organization's own site. It is unregistered and ready to be claimed by the organization's admin team or the people who run it.",
    );
    await expect(detail).toContainText("10 Sample Road");
    await expect(detail).toContainText("December 9, 2026");
    await expect(
      detail.getByRole("link", { name: "Source information" }),
    ).toHaveAttribute("href", shelter.source_reference);
    await expect(
      detail.getByRole("link", { name: "Contact us" }),
    ).toHaveAttribute("href", "/support");
    await expect(detail).not.toContainText(
      /\b(partner|member|joined|participating|certified|verified|approved|endorsed)\b/i,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: info.outputPath("claimable-listing.png"),
      fullPage: true,
    });
    const claim = detail.getByRole("link", {
      name: "Is this your organization? Claim this page",
    });
    await claim.focus();
    await page.keyboard.press("Enter");
    await expect(
      detail.getByRole("heading", { name: `Claim ${shelter.display_name}` }),
    ).toBeFocused();

    await expect(detail.getByText(/Guardian account/)).toHaveCount(0);
    const signUp = await detail
      .getByRole("link", { name: "Create a free shelter account" })
      .getAttribute("href");
    const signUpUrl = new URL(signUp!, "http://localhost");
    expect(signUpUrl.pathname).toBe("/register");
    expect(signUpUrl.searchParams.get("type")).toBe("shelter");
    expect(signUpUrl.searchParams.get("next")).toBe(
      `${detailPath}&claim=${listingId}`,
    );
    if (width === 390) {
      await detail
        .getByRole("link", { name: "Create a free shelter account" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Create your free account" }),
      ).toBeVisible();
      await expect(
        page.getByText("you’ll come back to the listing to finish your claim"),
      ).toBeVisible();
      await page.goBack();
      await detail.getByRole("link", { name: "Sign in to claim" }).click();
      await page
        .getByLabel("Email address", { exact: true })
        .fill("owner@example.invalid");
      await page.getByLabel(/^Password/).fill("synthetic-password");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(`${detailPath}&claim=${listingId}`);
      await expect(
        detail.getByLabel("Your role at the organization"),
      ).toBeVisible();
      await expect(detail).toContainText(
        "A ShelterPawtners administrator will review your claim after email verification.",
      );
    }
    expect(blocked).toEqual([]);
  });
}

test("a pending public listing offers correction and a hidden listing is not found", async ({
  page,
}) => {
  let visible = true;
  await mockBackend(page, async (route, routePath) => {
    if (!routePath.endsWith("/public_directory_listing")) return false;
    await json(
      route,
      visible ? [{ ...shelter, listing_status: "claim_pending" }] : [],
    );
    return true;
  });
  await page.goto(detailPath);
  await expect(
    page.getByText("A claim on this page is being reviewed."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: "Is this your organization? Claim this page",
    }),
  ).toHaveCount(0);
  await expect(
    page.locator(".dirListingDetail").getByRole("link", { name: "Contact us" }),
  ).toBeVisible();
  visible = false;
  await page.reload();
  await expect(
    page.getByRole("heading", {
      name: "That trail does not lead anywhere yet.",
    }),
  ).toBeVisible();
  expect(blocked).toEqual([]);
});

for (const width of [360, 1280]) {
  test(`a listing shows how to adopt, ways to help and where to follow at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockBackend(page, async (route, routePath) => {
      if (routePath.endsWith("/public_directory_listing")) {
        await json(route, [shelter]);
      } else if (routePath.endsWith("/public_directory_listing_profile")) {
        expect(route.request().postDataJSON()).toEqual({
          p_listing_id: listingId,
        });
        const adopt = {
          source_url: "https://shelter.example.invalid/adopt",
          checked_at: "2026-12-11T00:00:00Z",
        };
        const about = {
          source_url: "https://shelter.example.invalid/about",
          checked_at: "2026-12-10T00:00:00Z",
        };
        await json(route, [
          {
            ...adopt,
            section_code: "adopt",
            item_kind: "hours",
            text_value: "Tue to Sat, 10 AM to 4 PM",
            url: null,
            sort_order: 1,
          },
          {
            ...adopt,
            section_code: "adopt",
            item_kind: "fee",
            text_value: "Cats $57.50, dogs $144",
            url: null,
            sort_order: 2,
          },
          {
            ...adopt,
            section_code: "adopt",
            item_kind: "apply",
            text_value: null,
            url: "https://shelter.example.invalid/apply",
            sort_order: 3,
          },
          {
            ...about,
            section_code: "help",
            item_kind: "donate",
            text_value: null,
            url: "https://shelter.example.invalid/donate",
            sort_order: 1,
          },
          {
            ...about,
            section_code: "help",
            item_kind: "business",
            text_value: "Email the shelter about donating or volunteering.",
            url: null,
            sort_order: 2,
          },
          {
            ...about,
            section_code: "follow",
            item_kind: "facebook",
            text_value: null,
            url: "https://www.facebook.com/fern",
            sort_order: 1,
          },
          {
            ...about,
            section_code: "follow",
            item_kind: "facebook",
            text_value: null,
            url: "http://insecure.example.invalid",
            sort_order: 2,
          },
        ]);
      } else {
        return false;
      }
      return true;
    });
    await page.goto(detailPath);
    const adopt = page.getByRole("region", { name: "How to adopt" });
    await expect(adopt).toContainText("Hours");
    await expect(adopt).toContainText("Tue to Sat, 10 AM to 4 PM");
    await expect(adopt).toContainText("Cats $57.50, dogs $144");
    await expect(
      adopt.getByRole("link", { name: "Apply to adopt" }),
    ).toHaveAttribute("href", "https://shelter.example.invalid/apply");
    await expect(adopt).toContainText("checked December 11, 2026");
    await expect(adopt.getByRole("link", { name: "Source" })).toHaveAttribute(
      "href",
      "https://shelter.example.invalid/adopt",
    );
    const help = page.getByRole("region", { name: "Ways to help" });
    await expect(help.getByRole("link", { name: "Donate" })).toBeVisible();
    await expect(help).toContainText("For local businesses");
    const follow = page.getByRole("region", { name: "Follow along" });
    await expect(follow.getByRole("link", { name: "Facebook" })).toHaveCount(1);
    await expect(page.locator(".dirListingDetail")).not.toContainText(
      /\b(partner|member|joined|participating|certified|verified|approved|endorsed)\b/i,
    );
    const results = await new AxeBuilder({ page })
      .include(".dirListingProfile")
      .analyze();
    expect(results.violations).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    expect(blocked).toEqual([]);
  });
}

test("only an active manager sees the claimed listing's management link", async ({
  page,
}) => {
  const organizationId = "20000000-0000-4000-8000-000000000012";
  let hasMembership = true;
  await mockBackend(page, async (route, routePath) => {
    if (routePath.endsWith("/public_directory_listing")) {
      await json(route, [
        {
          ...shelter,
          listing_status: "claimed",
          organization_id: organizationId,
        },
      ]);
    } else if (routePath.endsWith("/organization_memberships")) {
      const filters = new URL(route.request().url()).searchParams;
      expect(filters.get("user_id")).toBe(`eq.${userId}`);
      expect(filters.get("status")).toBe("eq.active");
      expect(filters.get("organization_id")).toBe(`eq.${organizationId}`);
      await json(route, hasMembership ? [{ role: "owner" }] : []);
    } else {
      return false;
    }
    return true;
  });
  await page.goto(detailPath);
  const management = page.getByRole("link", { name: "Manage this page" });
  await expect(management).toHaveAttribute(
    "href",
    `/business?organization=${organizationId}`,
  );
  hasMembership = false;
  await Promise.all([
    page.waitForResponse((response) =>
      response.url().includes("/organization_memberships"),
    ),
    page.reload(),
  ]);
  await expect(management).toHaveCount(0);
  expect(blocked).toEqual([]);
});

for (const width of [390, 768, 1280]) {
  test(`claimed shelter staff profile follows the selected organization at ${width}px`, async ({
    page,
  }, info) => {
    const business = {
      id: "20000000-0000-4000-8000-000000000021",
      public_name: "Fern Pet Care",
      organization_type: "pet_business",
    };
    const claimedShelter = {
      id: "20000000-0000-4000-8000-000000000022",
      public_name: shelter.display_name,
      organization_type_code: "shelter",
      organization_type: "pet_business",
    };
    const rescue = {
      id: "20000000-0000-4000-8000-000000000023",
      public_name: "Fern Foster Rescue",
      organization_type_code: null,
      organization_type: "rescue",
    };
    const orgs = [business, claimedShelter, rescue];
    const revision = "2026-12-15T09:00:00Z";
    const updatedAt = "2026-12-15T09:01:00Z";
    const publishedAt = "2026-12-15T09:02:00Z";
    let publication = "draft";
    let description = "Local shelter with adoption and rehoming services.";
    const saves: unknown[] = [];
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      [selectedOrgStorageKey(userId), business.id],
    );
    await mockBackend(page, async (route, routePath) => {
      const query = new URL(route.request().url()).searchParams;
      const table = routePath.split("/").at(-1);
      const acceptsObject = route
        .request()
        .headers()
        .accept?.includes("vnd.pgrst.object");
      const rows = (list: unknown[]) =>
        json(route, acceptsObject ? (list[0] ?? null) : list);
      switch (table) {
        case "public_directory_listing":
          await rows([
            {
              ...shelter,
              listing_status: "claimed",
              organization_id: claimedShelter.id,
            },
          ]);
          return true;
        case "organization_memberships":
          if (query.has("organization_id")) {
            await rows([{ role: "owner" }]);
          } else {
            expect(query.get("select")).toContain(
              "organization_type_code,organization_type",
            );
            await rows(
              orgs.map((org) => ({
                role: org.id === rescue.id ? "publisher" : "owner",
                organizations: org,
              })),
            );
          }
          return true;
        case "user_roles":
          await rows(query.has("role_code") ? [] : [{ role_code: "guardian" }]);
          return true;
        case "organization_partner_profiles":
          await rows([
            {
              public_description:
                query.get("organization_id") === `eq.${claimedShelter.id}`
                  ? description
                  : "Organization profile.",
              publication_status:
                query.get("organization_id") === "eq." + claimedShelter.id
                  ? publication
                  : "draft",
              business_model: "physical",
              updated_at: saves.length ? updatedAt : revision,
            },
          ]);
          return true;
        case "organizations":
          await rows(
            query.has("id")
              ? [{ public_email: "contact@example.invalid" }]
              : [],
          );
          return true;
        case "organization_locations":
          await rows([
            {
              city: "Royal Oak",
              state_province: "MI",
              location_type: "physical",
            },
          ]);
          return true;
        case "partner_categories":
        case "organization_categories":
        case "organization_social_links":
        case "organization_business_hours":
        case "partner_contribution_commitments":
          await rows([]);
          return true;
        case "organization_private_contacts":
          expect(query.get("organization_id")).not.toBe("eq." + rescue.id);
          await rows([]);
          return true;
        case "public_partner_impact_summary":
          await json(route, null);
          return true;
        case "save_partner_profile": {
          const body = route.request().postDataJSON();
          saves.push(body);
          description = body.p_profile.public_description ?? description;
          if (body.p_publication === "publish") publication = "published";
          await json(route, {
            profile_updated_at:
              publication === "published" ? publishedAt : updatedAt,
            publication_status: publication,
          });
          return true;
        }
        default:
          return false;
      }
    });

    await page.goto(detailPath);
    await page.getByRole("link", { name: "Manage this page" }).press("Enter");
    await expect(page).toHaveURL(`/business?organization=${claimedShelter.id}`);
    const editor = page.locator(".partnerProfilePage");
    const org = editor.getByLabel("Organization", { exact: true });
    await expect(org).toHaveValue(claimedShelter.id);
    await expect(editor.getByRole("heading", { level: 1 })).toHaveText(
      claimedShelter.public_name,
    );
    await expect(editor.getByText("Profile status: Draft")).toBeVisible();
    await expect(
      editor.getByRole("link", { name: "Manage market sides and catalog" }),
    ).toHaveCount(0);
    await expect(editor.getByText("Give back, coming soon")).toHaveCount(0);
    const descriptionField = editor.getByLabel("Public description");
    await expect(descriptionField).toHaveValue(description);

    const hours = editor.getByRole("button", {
      name: "Visiting hours",
      exact: true,
    });
    await hours.press("Enter");
    await expect(
      editor.getByRole("heading", { name: "Visiting hours", exact: true }),
    ).toBeFocused();
    await editor
      .getByRole("button", { name: "Links and details", exact: true })
      .press("Enter");
    await expect(
      editor.getByText("Private team contacts", { exact: true }),
    ).toBeVisible();
    await editor
      .getByRole("button", { name: "Listing details", exact: true })
      .press("Enter");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    expect(
      (
        await new AxeBuilder({ page })
          .include(".partnerProfilePage")
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    await info.attach(`shelter-profile-${width}.png`, {
      body: await page.screenshot({ animations: "disabled", fullPage: true }),
      contentType: "image/png",
    });
    if (width === 390) {
      const edited = "Meet adoptable pets during visiting hours.";
      await descriptionField.fill(edited);
      await editor
        .getByRole("button", { name: "Save draft", exact: true })
        .click();
      await expect(
        editor.getByTestId("partner-profile-save-status"),
      ).toHaveText("Saved as a private draft.");
      expect(saves).toEqual([
        {
          p_organization_id: claimedShelter.id,
          p_profile: { public_description: edited },
          p_expected_updated_at: revision,
        },
      ]);
      await page.reload();
      await expect(descriptionField).toHaveValue(edited);
      await editor
        .getByRole("button", { name: "Publish profile", exact: true })
        .click();
      await expect(
        editor.getByTestId("partner-profile-save-status"),
      ).toHaveText("Profile published.");
      await expect(editor.getByText("Profile status: Published")).toBeVisible();
      expect(saves[1]).toEqual({
        p_organization_id: claimedShelter.id,
        p_profile: {},
        p_expected_updated_at: updatedAt,
        p_publication: "publish",
      });
      await org.selectOption(rescue.id);
      await expect(editor.getByRole("heading", { level: 1 })).toHaveText(
        rescue.public_name,
      );
      await expect(
        editor.getByRole("button", { name: "Visiting hours" }),
      ).toBeVisible();
      await expect(descriptionField).toHaveValue("Organization profile.");
      await expect(descriptionField).toBeEnabled();
      await expect(editor.getByLabel("Public email")).toBeDisabled();
      await editor
        .getByRole("button", { name: "Links and details", exact: true })
        .press("Enter");
      await expect(
        editor.getByRole("heading", { name: "Links and details" }),
      ).toBeFocused();
      await expect(
        editor.getByText("Private team contacts", { exact: true }),
      ).toHaveCount(0);
      await page.goto("/business?organization=unavailable");
      await expect(org).toHaveValue(rescue.id);
      await org.selectOption(business.id);
      await expect(editor.getByRole("heading", { level: 1 })).toHaveText(
        "Make your business easy to understand.",
      );
      await expect(
        editor.getByRole("link", { name: "Manage market sides and catalog" }),
      ).toBeVisible();
      await expect(editor.getByText("Give back, coming soon")).toBeVisible();
    }
    expect(blocked).toEqual([]);
  });
}

for (const width of [360, 390, 768, 1024, 1280, 1440]) {
  test(`signed-out listings link back to the claim after sign-in at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockBackend(
      page,
      async (route, routePath) => {
        if (routePath.endsWith("/organization_access_requests")) {
          await json(route, []);
          return true;
        }
        if (!routePath.endsWith("/public_directory_listings")) return false;
        await json(route, [listing]);
        return true;
      },
      { mockPasswordSignIn: true },
    );
    await page.goto(path);
    const returnLink = await page
      .getByRole("link", { name: "Browse published partner profiles" })
      .boundingBox();
    expect(returnLink?.height).toBeGreaterThanOrEqual(44);
    const claim = page.getByRole("button", {
      name: "Claim this listing: Fern Pet Services",
    });
    await claim.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Claim Fern Pet Services" }),
    ).toBeFocused();
    const signIn = await page
      .getByRole("link", { name: "Sign in to claim" })
      .getAttribute("href");
    const intent = new URL(signIn!, "http://localhost").searchParams.get(
      "next",
    );
    expect(intent).toContain(`claim=${listingId}`);
    await expect(
      page.getByText("Participating business", { exact: true }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: info.outputPath("directory-listing.png"),
      fullPage: true,
    });
    if (width === 390) {
      await page.getByRole("link", { name: "Sign in to claim" }).click();
      await page
        .getByLabel("Email address", { exact: true })
        .fill("owner@example.invalid");
      await page.getByLabel(/^Password/).fill("synthetic-password");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(/\/directory\?browse=listings&claim=/);
      await expect(
        page.getByRole("heading", { name: "Claim Fern Pet Services" }),
      ).toBeVisible();
    }
    expect(blocked).toEqual([]);
  });
}

test("a claimant can submit, retry a private attachment and withdraw", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  let status = "";
  let storagePath = "";
  let uploads = 0;
  let attachments = 0;
  let submissions = 0;
  let releaseFirstSubmission: () => void = () => {};
  const firstSubmission = new Promise<void>((resolve) => {
    releaseFirstSubmission = resolve;
  });
  await mockBackend(page, async (route, routePath, method) => {
    const endpoint = routePath.split("/").at(-1);
    if (endpoint === "public_directory_listings") {
      const filters = route.request().postDataJSON();
      if (filters.p_city) expect(filters.p_city).toBe("Royal Oak");
      await json(route, filters.p_city ? [listing] : []);
    } else if (
      endpoint === "organization_access_requests" &&
      method === "GET"
    ) {
      const params = new URL(route.request().url()).searchParams;
      expect(params.get("requester_id")).toBe(`eq.${userId}`);
      expect(params.get("directory_listing_id")).toBe(`eq.${listingId}`);
      await json(route, status ? [{ id: requestId, status }] : []);
    } else if (endpoint === "claim_verification_status") {
      await json(route, [
        { state: "none", request_status: "pending", reason_messages: [] },
      ]);
    } else if (endpoint === "submit_organization_claim") {
      submissions++;
      expect(route.request().postDataJSON()).toEqual({
        p_listing_id: listingId,
        p_role_title: "Manager",
        p_message: "I manage this location.",
      });
      if (submissions === 1) {
        await firstSubmission;
        await json(route, { message: "Try again" }, 503);
        return true;
      }
      status = "pending";
      await json(route, [{ request_id: requestId, changed: true }]);
    } else if (
      routePath.startsWith(
        `/storage/v1/object/organization-claim-evidence/${userId}/`,
      ) &&
      method === "POST"
    ) {
      uploads++;
      storagePath = routePath.split("/").slice(-2).join("/");
      await json(route, { Key: `organization-claim-evidence/${storagePath}` });
    } else if (endpoint === "attach_claim_evidence") {
      attachments++;
      expect(route.request().postDataJSON()).toEqual({
        p_request_id: requestId,
        p_evidence_kind: "business_license",
        p_storage_path: storagePath,
      });
      if (attachments === 1) await json(route, { message: "Try again" }, 503);
      else await json(route, requestId);
    } else if (endpoint === "withdraw_organization_claim") {
      expect(route.request().postDataJSON()).toEqual({
        p_request_id: requestId,
      });
      status = "withdrawn";
      await json(route, [{ request_id: requestId, changed: true }]);
    } else return false;
    return true;
  });
  await page.goto(path);
  await page
    .getByRole("textbox", { name: "City", exact: true })
    .fill("Royal Oak");
  await page.getByRole("button", { name: "Search listings" }).click();
  await page
    .getByRole("button", { name: "Claim this listing: Fern Pet Services" })
    .click();
  await page.getByLabel("Your role at the business").fill("Manager");
  const message = page.getByLabel("Message (optional)");
  await message.fill("I manage this location.");
  await message.press("Tab");
  const submit = page.getByRole("button", { name: "Submit claim" });
  await expect(submit).toBeFocused();
  await page.keyboard.press("Enter");
  try {
    const submitting = page.getByRole("button", { name: "Submitting…" });
    await expect(submitting).toBeDisabled();
    await expect(submitting).toBeFocused();
    await expect(submitting).not.toHaveCSS("box-shadow", "none");
    await page.keyboard.press("Enter");
    await page.screenshot({ path: info.outputPath("claim-submitting.png") });
    expect(submissions).toBe(1);
  } finally {
    releaseFirstSubmission();
  }
  await expect(
    page.getByText("Your claim could not be submitted. Try again."),
  ).toBeVisible();
  await expect(submit).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Claim submitted for review.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Claim Fern Pet Services" }),
  ).toBeFocused();
  expect(submissions).toBe(2);
  await page
    .getByText("Add private evidence (optional)", { exact: true })
    .click();
  await page.getByLabel("Evidence file").setInputFiles({
    name: "synthetic.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4"),
  });
  await page.getByRole("button", { name: "Attach evidence" }).click();
  await expect(
    page.getByText("Evidence could not be attached. Try again."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Attach evidence" }).click();
  await expect(page.getByText("Evidence attached for review.")).toBeVisible();
  expect(uploads).toBe(1);
  await page.getByRole("button", { name: "Withdraw claim" }).click();
  await expect(
    page.getByText("Claim withdrawn.", { exact: true }),
  ).toBeVisible();
  expect(blocked).toEqual([]);
});

for (const scenario of [
  { width: 390, result: "approved" },
  { width: 768, result: "pending" },
  { width: 1280, result: "manual" },
] as const) {
  test(`claim email verification reaches ${scenario.result} at ${scenario.width}px`, async ({
    page,
  }, info) => {
    const verificationId = "20000000-0000-4000-8000-000000000012";
    const destination = "o***@fern.example";
    const mockStatus = {
      verification_id: null as string | null,
      state: "none",
      destination_display: null as string | null,
      expires_at: null as string | null,
      attempts_left: 5,
      sends_left: null as number | null,
      resend_after: null as string | null,
      reason_messages: [] as string[],
      request_status: "pending",
    };
    let checks = 0;
    let resends = 0;
    await page.setViewportSize({ width: scenario.width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockBackend(page, async (route, routePath) => {
      switch (routePath) {
        case "/rest/v1/rpc/public_directory_listings":
          await json(route, [listing]);
          break;
        case "/rest/v1/organization_access_requests":
          await json(route, [
            { id: requestId, status: mockStatus.request_status },
          ]);
          break;
        case "/rest/v1/rpc/claim_verification_status":
          expect(route.request().postDataJSON()).toEqual({
            p_request_id: requestId,
          });
          await json(route, [mockStatus]);
          break;
        case "/functions/v1/claim-verification/start":
          expect(route.request().headers().authorization).toBe(
            "Bearer mock-access-token",
          );
          expect(route.request().postDataJSON()).toEqual({
            request_id: requestId,
            channel: "email",
            business_name: "Fern Pet Services",
            street_address: "100 Test Street",
            postal_code: "48067",
            domain_mailbox: null,
          });
          if (scenario.result === "manual") {
            await json(route, {
              state: "none",
              outcome: "manual_review",
              reasons: ["channel_unavailable"],
            });
            break;
          }
          Object.assign(mockStatus, {
            verification_id: verificationId,
            state: "awaiting_pin",
            destination_display: destination,
            expires_at: new Date(Date.now() + 600_000).toISOString(),
            sends_left: 2,
            resend_after: new Date(Date.now() - 1000).toISOString(),
          });
          await json(route, { state: "awaiting_pin", outcome: "sent" });
          break;
        case "/functions/v1/claim-verification/resend":
          resends++;
          expect(route.request().postDataJSON()).toEqual({
            verification_id: verificationId,
          });
          mockStatus.sends_left = 1;
          mockStatus.resend_after = new Date(Date.now() + 60_000).toISOString();
          await json(route, { state: "awaiting_pin", outcome: "sent" });
          break;
        case "/functions/v1/claim-verification/confirm": {
          checks++;
          const pin = checks === 1 ? "000000" : "012345";
          expect(route.request().postDataJSON()).toEqual({
            verification_id: verificationId,
            pin,
          });
          if (checks === 1) {
            mockStatus.attempts_left = 4;
            await json(route, {
              state: "wrong",
              attempts_left: 4,
              request_status: "pending",
            });
          } else {
            mockStatus.state = "verified";
            mockStatus.request_status = scenario.result;
            if (scenario.result === "pending")
              mockStatus.reason_messages = [
                "Shelter claims require administrator confirmation.",
              ];
            await json(route, {
              state: "verified",
              request_status: scenario.result,
            });
          }
          break;
        }
        default:
          return false;
      }
      return true;
    });
    await page.goto(path + `&claim=${listingId}`);
    const verification = page.getByRole("region", { name: "Verify by email" });
    await verification
      .getByLabel("Business or organization name")
      .fill("Fern Pet Services");
    await verification.getByLabel("Street address").fill("100 Test Street");
    await verification.getByLabel("Postal code").fill("48067");
    await verification
      .getByRole("button", { name: "Send verification code" })
      .click();

    if (scenario.result === "manual") {
      await expect(
        verification.getByText("Your claim will be reviewed manually."),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Withdraw claim" }),
      ).toBeEnabled();
    } else {
      const code = verification.getByLabel("Six-digit code");
      await expect(code).toBeFocused();
      await expect(
        verification.getByText(destination, { exact: false }),
      ).toBeVisible();
      await page.reload();
      await expect(code).toBeVisible();
      await verification.getByRole("button", { name: "Resend code" }).click();
      await expect(
        verification.getByRole("button", { name: "Resend code" }),
      ).toBeDisabled();
      await expect(code).toBeFocused();
      await code.fill("000000");
      await code.press("Enter");
      await expect(verification.getByRole("alert")).toHaveText(
        "That code did not match. Try again.",
      );
      await expect(
        verification.getByText("4 attempts remaining."),
      ).toBeVisible();
      await expect(code).toBeFocused();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await info.attach("claim-code-entry", {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
      await code.fill("012345");
      await code.press("Enter");
      if (scenario.result === "approved") {
        await expect(
          page.getByText("Claim approved.", { exact: true }),
        ).toBeVisible();
        await expect(
          page.getByRole("heading", { name: "Claim Fern Pet Services" }),
        ).toBeFocused();
        await expect(
          page.getByRole("button", { name: "Withdraw claim" }),
        ).toHaveCount(0);
      } else {
        await expect(
          verification.getByText(
            "Email verified. An administrator will review your claim.",
          ),
        ).toBeVisible();
        await expect(
          verification.getByText(
            "Shelter claims require administrator confirmation.",
          ),
        ).toBeVisible();
      }
      expect(resends).toBe(1);
      expect(checks).toBe(2);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(scenario.width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: info.outputPath("claim-verification.png"),
      fullPage: true,
    });
    expect(blocked).toEqual([]);
  });
}

test("a signed-out shelter claims with a work email link", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const checked: string[] = [];
  let otp: { url: URL; body: Record<string, unknown> } | undefined;
  await mockBackend(
    page,
    async (route, routePath, method) => {
      switch (routePath) {
        case "/rest/v1/rpc/public_directory_listing":
          await json(route, [shelter]);
          return true;
        case "/rest/v1/rpc/claim_email_eligibility": {
          const body = route.request().postDataJSON();
          expect(body.p_listing_id).toBe(listingId);
          checked.push(body.p_email);
          await json(
            route,
            body.p_email.endsWith("@shelter.example.invalid")
              ? "eligible"
              : "no_match",
          );
          return true;
        }
        case "/auth/v1/otp":
          expect(method).toBe("POST");
          otp = {
            url: new URL(route.request().url()),
            body: route.request().postDataJSON(),
          };
          await json(route, {});
          return true;
        default:
          return false;
      }
    },
    { mockPasswordSignIn: true },
  );
  await page.goto(`${detailPath}&claim=${listingId}`);
  const detail = page.locator(".dirListingDetail");
  await expect(
    detail.getByRole("heading", { name: `Claim ${shelter.display_name}` }),
  ).toBeVisible();
  await expect(detail.getByText(/Guardian account/)).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await detail.getByLabel("Your name").fill("Sam Rivera");
  await detail
    .getByLabel("Your role at the organization")
    .fill("Shelter director");
  await detail.getByLabel("Work email").fill("sam.rivera@gmail.com");
  await detail
    .getByRole("button", { name: "Email me a claim link and code" })
    .click();
  await expect(detail.getByRole("alert")).toContainText(
    "That email doesn’t match this listing.",
  );
  expect(otp).toBeUndefined();

  await detail
    .getByLabel("Work email")
    .fill("Director@Shelter.example.invalid");
  await detail
    .getByRole("button", { name: "Email me a claim link and code" })
    .click();
  await expect(
    detail.getByText(
      "Check director@shelter.example.invalid for an email from ShelterPawtners. Open its link, or enter its code below, within 30 minutes.",
    ),
  ).toBeFocused();
  expect(checked).toEqual([
    "sam.rivera@gmail.com",
    "director@shelter.example.invalid",
  ]);
  expect(otp?.body).toMatchObject({
    email: "director@shelter.example.invalid",
    create_user: true,
    data: { full_name: "Sam Rivera", onboarding_type: "shelter" },
  });
  const back = new URL(otp!.url.searchParams.get("redirect_to")!);
  expect(back.pathname).toBe("/directory");
  expect(back.searchParams.get("claim")).toBe(listingId);
  expect(back.searchParams.get("listing")).toBe(listingId);
  expect(back.searchParams.get("finish")).toBe("email");
  expect(back.searchParams.get("role")).toBe("Shelter director");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("claim-link-sent.png"),
    fullPage: true,
  });
  expect(blocked).toEqual([]);
});

test("a signed-out shelter finishes the claim with the emailed code", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const verified: Record<string, unknown>[] = [];
  let sends = 0;
  let finished = 0;
  await mockBackend(
    page,
    async (route, routePath, method) => {
      switch (routePath) {
        case "/rest/v1/rpc/public_directory_listing":
          await json(route, [shelter]);
          return true;
        case "/rest/v1/rpc/claim_email_eligibility":
          await json(route, "eligible");
          return true;
        case "/auth/v1/otp":
          sends++;
          await json(route, {});
          return true;
        case "/auth/v1/verify": {
          expect(method).toBe("POST");
          const body = route.request().postDataJSON();
          verified.push(body);
          if (body.token !== "246810") {
            await json(
              route,
              {
                code: 403,
                error_code: "otp_expired",
                msg: "Token has expired or is invalid",
              },
              403,
            );
            return true;
          }
          await json(route, {
            access_token: "mock-access-token",
            refresh_token: "mock-refresh-token",
            token_type: "bearer",
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: {
              id: userId,
              aud: "authenticated",
              role: "authenticated",
              email: "director@shelter.example.invalid",
              app_metadata: {},
              user_metadata: {},
              created_at: "2026-01-01T00:00:00Z",
            },
          });
          return true;
        }
        case "/rest/v1/organization_access_requests":
          await json(route, []);
          return true;
        case "/rest/v1/rpc/claim_listing_with_verified_email":
          finished++;
          expect(route.request().postDataJSON()).toEqual({
            p_listing_id: listingId,
            p_role_title: "Shelter director",
          });
          await json(route, [
            {
              request_id: requestId,
              request_status: "pending",
              verification_state: "verified",
              changed: true,
            },
          ]);
          return true;
        case "/rest/v1/rpc/claim_verification_status":
          await json(route, []);
          return true;
        default:
          return false;
      }
    },
    { mockPasswordSignIn: true },
  );
  await page.goto(`${detailPath}&claim=${listingId}`);
  const detail = page.locator(".dirListingDetail");
  await detail.getByLabel("Your name").fill("Sam Rivera");
  await detail
    .getByLabel("Your role at the organization")
    .fill("Shelter director");
  await detail
    .getByLabel("Work email")
    .fill("director@shelter.example.invalid");
  await detail
    .getByRole("button", { name: "Email me a claim link and code" })
    .click();
  const code = detail.getByLabel("Claim code");
  await expect(code).toBeVisible();
  await expect(code).toHaveAttribute("autocomplete", "one-time-code");
  await expect(code).toHaveAttribute("inputmode", "numeric");

  // The waiting screen survives a reload, as when the email app reopens the tab.
  await page.reload();
  await expect(detail.getByLabel("Claim code")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("claim-code-waiting.png"),
    fullPage: true,
  });

  await detail.getByRole("button", { name: "Send a new email" }).click();
  await expect(detail.getByText("A new email is on its way.")).toBeVisible();
  expect(sends).toBe(2);

  await detail.getByLabel("Claim code").fill("12345");
  await detail.getByRole("button", { name: "Confirm code" }).click();
  await expect(detail.getByRole("alert")).toContainText(
    "Enter the code from the email, numbers only.",
  );
  expect(verified).toEqual([]);

  await detail.getByLabel("Claim code").fill("111 111");
  await detail.getByRole("button", { name: "Confirm code" }).click();
  await expect(detail.getByRole("alert")).toContainText(
    "That code didn’t work.",
  );

  await detail.getByLabel("Claim code").fill("246 810");
  await detail.getByLabel("Claim code").press("Enter");
  await expect(
    detail.getByText(
      "Email verified. Your claim is waiting for our team’s review.",
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(`${detailPath}&claim=${listingId}`);
  expect(verified.map((body) => body.token)).toEqual(["111111", "246810"]);
  expect(verified[1]).toMatchObject({
    email: "director@shelter.example.invalid",
    type: "email",
  });
  expect(finished).toBe(1);
  await expect(
    detail.getByRole("button", { name: "Withdraw claim" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.keys(window.sessionStorage).filter((key) =>
        key.startsWith("claim-email:"),
      ),
    ),
  ).toEqual([]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("claim-code-finished.png"),
    fullPage: true,
  });
  expect(blocked).toEqual([]);
});

test("opening the claim link finishes the claim for review", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  let finished = 0;
  await mockBackend(page, async (route, routePath) => {
    switch (routePath) {
      case "/rest/v1/rpc/public_directory_listing":
        await json(route, [shelter]);
        return true;
      case "/rest/v1/organization_access_requests":
        await json(route, []);
        return true;
      case "/rest/v1/rpc/claim_listing_with_verified_email":
        finished++;
        expect(route.request().postDataJSON()).toEqual({
          p_listing_id: listingId,
          p_role_title: "Shelter director",
        });
        await json(route, [
          {
            request_id: requestId,
            request_status: "pending",
            verification_state: "verified",
            changed: true,
          },
        ]);
        return true;
      case "/rest/v1/rpc/claim_verification_status":
        await json(route, [
          {
            verification_id: "20000000-0000-4000-8000-000000000012",
            state: "verified",
            channel: "email",
            destination_display: "d***@shelter.example.invalid",
            expires_at: null,
            attempts_left: 5,
            sends_left: null,
            resend_after: null,
            reasons: ["organization_type"],
            reason_messages: [
              "Shelters and rescues are confirmed by our team after email verification.",
            ],
            request_status: "pending",
          },
        ]);
        return true;
      default:
        return false;
    }
  });
  await page.goto(
    `${detailPath}&claim=${listingId}&finish=email&role=Shelter+director`,
  );
  const detail = page.locator(".dirListingDetail");
  await expect(
    detail.getByText(
      "Email verified. Your claim is waiting for our team’s review.",
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(`${detailPath}&claim=${listingId}`);
  await expect(detail).toContainText(
    "Email verified. An administrator will review your claim.",
  );
  await expect(
    detail.getByRole("button", { name: "Withdraw claim" }),
  ).toBeVisible();
  expect(finished).toBe(1);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: info.outputPath("claim-link-finished.png"),
    fullPage: true,
  });
  expect(blocked).toEqual([]);
});
