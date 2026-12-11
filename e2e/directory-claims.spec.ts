import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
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
      "This page was prepared by ShelterPawtners from information this organization publishes. It is unregistered and ready to be claimed by the organization's admin team or the people who run it.",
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
    const claim = page.getByRole("button", { name: "Claim Fern Pet Services" });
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
  await page.getByRole("button", { name: "Claim Fern Pet Services" }).click();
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
