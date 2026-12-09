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

test.beforeEach(async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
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
}) => {
  let status = "";
  let storagePath = "";
  let uploads = 0;
  let attachments = 0;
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
    } else if (endpoint === "submit_organization_claim") {
      expect(route.request().postDataJSON()).toEqual({
        p_listing_id: listingId,
        p_role_title: "Manager",
        p_message: "I manage this location.",
      });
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
  await page.getByLabel("Message (optional)").fill("I manage this location.");
  await page.getByRole("button", { name: "Submit claim" }).click();
  await expect(page.getByText("Claim submitted for review.")).toBeVisible();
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
