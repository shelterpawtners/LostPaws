// Issue 252 P2: platform admins review listing claims under Administration
// (claims fall back to admin review until the claim PIN email is live).
// Intercepted backend, synthetic data only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

const claim = {
  queue: "pending",
  request_id: "1d000000-0000-4000-8000-000000000001",
  listing_id: "1e000000-0000-4000-8000-000000000001",
  listing_name: "Synthetic Oak Rescue With A Long Listing Name",
  organization_type_code: "rescue",
  requester_id: "1f000000-0000-4000-8000-000000000001",
  claimant_role_title: "Volunteer coordinator",
  request_status: "pending",
  requested_at: "2026-12-15T15:00:00Z",
  verification_id: null,
  verification_status: null,
  channel: null,
  manual_reasons: ["organization_type", "no_usable_destination"],
  verified_at: null,
  verification_method: null,
  decided_at: null,
};
const second = {
  ...claim,
  request_id: "1d000000-0000-4000-8000-000000000002",
  listing_name: "Synthetic Groomer",
  manual_reasons: [],
  verification_status: "expired",
};
const pinApproved = {
  ...claim,
  queue: "pin_approved",
  request_id: "1d000000-0000-4000-8000-000000000003",
  listing_name: "Synthetic Vet",
  request_status: "approved",
  verified_at: "2026-12-14T12:00:00Z",
  verification_method: "email_pin",
};
const detail = {
  request_id: claim.request_id,
  requester_name: "Synthetic Claimant",
  requester_email: "claimant@example.invalid",
  claimant_role_title: "Volunteer coordinator",
  message: "I run intake on weekends.",
  listing_id: claim.listing_id,
  listing_name: claim.listing_name,
  listing_status: "claim_pending",
  listing_city: "Royal Oak",
  listing_state: "MI",
  listing_email: null,
  listing_phone: "(248) 555-0100",
  listing_website: "https://synthetic-oak-rescue.example",
};
const evidence = [
  {
    evidence_id: "1a000000-0000-4000-8000-000000000001",
    evidence_kind: "business_license",
    storage_path: "1f000000-0000-4000-8000-000000000001/license.pdf",
    notes: null,
    submitted_by: claim.requester_id,
    submitted_at: "2026-12-15T15:05:00Z",
  },
];

type Call = { name: string; args: Record<string, unknown> };

async function install(
  page: Page,
  role: string,
  { reviewError = "" }: { reviewError?: string } = {},
) {
  const calls: Call[] = [];
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    if (name === "user_roles") {
      await json(route, [{ role_code: role }]);
      return true;
    }
    if (
      method === "GET" &&
      path.startsWith("/storage/v1/object/organization-claim-evidence/")
    ) {
      calls.push({ name: "download", args: { path } });
      await route.fulfill({
        status: 200,
        contentType: "application/pdf",
        body: "%PDF-1.4 synthetic",
      });
      return true;
    }
    if (method === "POST" && path.startsWith("/rest/v1/rpc/")) {
      const args = route.request().postDataJSON() ?? {};
      calls.push({ name, args });
      if (name === "claim_review_queue") {
        await json(route, [claim, second, pinApproved]);
      } else if (name === "claim_review_detail") {
        await json(route, [detail]);
      } else if (name === "claim_evidence_for_review") {
        await json(
          route,
          args.p_request_id === claim.request_id ? evidence : [],
        );
      } else if (name === "review_organization_claim") {
        if (reviewError)
          await json(
            route,
            { code: "23514", message: reviewError, hint: "already_decided" },
            400,
          );
        else
          await json(route, [
            {
              request_id: args.p_request_id,
              status: args.p_decision === "approve" ? "approved" : "declined",
              organization_id: null,
              changed: true,
            },
          ]);
      } else await json(route, []);
      return true;
    }
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
      return true;
    }
    return false;
  });
  return calls;
}

async function expectAccessible(page: Page) {
  const axe = await new AxeBuilder({ page })
    .include("section:has(#claim-review)")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    axe.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
    ),
  ).toEqual([]);
}

async function expectNoOverflow(page: Page) {
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(scroll).toBeLessThanOrEqual(client);
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

for (const width of [390, 768, 1280]) {
  test(`a platform admin reviews and approves a listing claim by keyboard at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const calls = await install(page, "platform_admin");
    await page.goto("/administration?page=claims");
    const panel = page.getByRole("region", { name: "Listing claims" });
    const item = panel
      .getByRole("listitem")
      .filter({ hasText: claim.listing_name });
    await expect(item).toContainText("Volunteer coordinator");
    await expect(item).toContainText(
      "Shelters and rescues are always checked by our team; No email on the listing to send a code to",
    );
    await expect(
      panel.getByRole("listitem").filter({ hasText: "Synthetic Groomer" }),
    ).toContainText("Code check expired");

    const review = item.getByRole("button", {
      name: `Review claim for ${claim.listing_name}`,
    });
    await review.focus();
    await page.keyboard.press("Enter");
    await expect(item).toContainText("claimant@example.invalid");
    await expect(item).toContainText("I run intake on weekends.");
    await expect(item).toContainText("(248) 555-0100 · Royal Oak, MI");
    await expect(
      item.getByRole("link", { name: detail.listing_website }),
    ).toBeVisible();

    // Shelter and rescue claims are checked by email, never by phone.
    await expect(item).toContainText("Does not match the listing.");
    await expect(
      item.getByRole("option", { name: /Phone callback/ }),
    ).toHaveCount(0);

    const download = page.waitForEvent("download");
    await item
      .getByRole("button", { name: "Download Business license" })
      .click();
    expect((await download).suggestedFilename()).toBe("license.pdf");

    await expectAccessible(page);
    await expectNoOverflow(page);
    await item.screenshot({
      path: info.outputPath(`claim-review-${width}.png`),
    });

    // Approve needs a verification method first.
    const approve = item.getByRole("button", {
      name: `Approve the claim for ${claim.listing_name}`,
    });
    await approve.focus();
    await page.keyboard.press("Enter");
    await expect(item.getByRole("alert")).toHaveText(
      "Choose how you checked this claimant.",
    );
    expect(calls.some((c) => c.name === "review_organization_claim")).toBe(
      false,
    );
    await item
      .getByLabel("How you checked the claimant (needed to approve)")
      .selectOption("document_review");
    await item
      .getByLabel("Note (needed to decline)")
      .fill("Checked the listed address and the license.");
    await approve.focus();
    await page.keyboard.press("Enter");
    await expect(panel.getByRole("status")).toHaveText(
      `Claim approved. Synthetic Claimant now owns ${claim.listing_name}.`,
    );
    await expect(
      panel.getByRole("listitem").filter({ hasText: claim.listing_name }),
    ).toHaveCount(0);
    expect(
      calls.find((c) => c.name === "review_organization_claim")?.args,
    ).toEqual({
      p_request_id: claim.request_id,
      p_decision: "approve",
      p_verification_method: "document_review",
      p_note: "Checked the listed address and the license.",
    });
  });
}

test("declining needs a note and a confirmation", async ({ page }) => {
  const calls = await install(page, "platform_admin");
  await page.goto("/administration?page=claims");
  const panel = page.getByRole("region", { name: "Listing claims" });
  const item = panel
    .getByRole("listitem")
    .filter({ hasText: "Synthetic Groomer" });
  await item
    .getByRole("button", { name: "Review claim for Synthetic Groomer" })
    .click();
  await expect(item).toContainText("None uploaded");
  const decline = item.getByRole("button", {
    name: "Decline the claim for Synthetic Groomer",
  });
  await decline.click();
  await expect(item.getByRole("alert")).toHaveText(
    "Say why the claim is declined.",
  );
  await item
    .getByLabel("Note (needed to decline)")
    .fill("No answer at the listing number.");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await decline.click();
  expect(calls.some((c) => c.name === "review_organization_claim")).toBe(false);
  page.once("dialog", (dialog) => void dialog.accept());
  await decline.click();
  await expect(panel.getByRole("status")).toHaveText(
    "Claim for Synthetic Groomer declined.",
  );
  expect(
    calls.find((c) => c.name === "review_organization_claim")?.args,
  ).toEqual({
    p_request_id: second.request_id,
    p_decision: "decline",
    p_note: "No answer at the listing number.",
  });
  await panel.getByText("Approved by code in the last 30 days (1)").click();
  await expect(panel).toContainText("Synthetic Vet");
});

test("an already-decided claim shows the refusal and reloads the queue", async ({
  page,
}) => {
  const calls = await install(page, "platform_admin", {
    reviewError: "This claim is already approved",
  });
  await page.goto("/administration?page=claims");
  const item = page
    .getByRole("region", { name: "Listing claims" })
    .getByRole("listitem")
    .filter({ hasText: "Synthetic Groomer" });
  await item
    .getByRole("button", { name: "Review claim for Synthetic Groomer" })
    .click();
  await item
    .getByLabel("How you checked the claimant (needed to approve)")
    .selectOption("platform_known");
  const reads = calls.filter((c) => c.name === "claim_review_queue").length;
  await item
    .getByRole("button", { name: "Approve the claim for Synthetic Groomer" })
    .click();
  await expect(item.getByRole("alert")).toHaveText(
    "This claim is already approved",
  );
  await expect
    .poll(() => calls.filter((c) => c.name === "claim_review_queue").length)
    .toBe(reads + 1);
});

test("a non-admin never sees or reads the listing claim queue", async ({
  page,
}) => {
  const calls = await install(page, "guardian");
  await page.goto("/administration?page=claims");
  await expect(page.locator("main")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Listing claims" }),
  ).toHaveCount(0);
  expect(calls.some((c) => c.name === "claim_review_queue")).toBe(false);
});
