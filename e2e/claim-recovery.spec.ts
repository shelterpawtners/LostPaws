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

// RO-09 part 2 (issue 582): offer codes, the counter and reversals.
const widths = [390, 768, 1280];
const petId = "10000000-0000-4000-8000-000000000582";
const claimId = "20000000-0000-4000-8000-000000000582";
const redemptionId = "30000000-0000-4000-8000-000000000582";

type Call = { name: string; body: Record<string, unknown> };

async function install(
  page: Page,
  answer: (call: Call) => { rows: unknown; status?: number } | undefined,
) {
  requireInterceptedConfig();
  resetBlocked();
  const calls: Call[] = [];
  await page.emulateMedia({ reducedMotion: "reduce" });
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
      return true;
    }
    if (method !== "POST" || !path.startsWith("/rest/v1/rpc/")) return false;
    const call = {
      name: path.split("/").at(-1) ?? "",
      body: route.request().postDataJSON() ?? {},
    };
    const response = answer(call);
    if (!response) return false;
    calls.push(call);
    await json(route, response.rows, response.status);
    return true;
  });
  return calls;
}

async function expectFits(page: Page, selector: string) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  const audit = await new AxeBuilder({ page })
    .include(selector)
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);
}

for (const width of widths) {
  test(`a Guardian opens a code, or replaces a legacy one, by keyboard at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    let attempts = 0;
    let legacy = true;
    const calls = await install(page, ({ name }) => {
      if (name === "pawsport_claim")
        return {
          rows: [
            {
              claim_id: claimId,
              claim_code: "SPX-582",
              display_state: "claimed",
              claimed_at: "2026-12-06T12:00:00Z",
              available_until: "2098-06-30T12:00:00Z",
              offer_title: "Family dinner",
              business_name: "Synthetic Diner",
              offer_terms: "Dine in only.",
              tier_applied: "standard",
              benefit: { kind: "percent_off", percent_bps: 1000 },
            },
          ],
        };
      if (name === "guardian_claim_code")
        return {
          rows: [
            { claim_id: claimId, redeem_code: legacy ? null : "K7QF-9M2X" },
          ],
        };
      if (name !== "reissue_claim_code") return undefined;
      attempts += 1;
      if (attempts === 1)
        return { rows: { code: "XX000", message: "offline" }, status: 500 };
      legacy = false;
      return { rows: [{ claim_id: claimId, redeem_code: "N3WC-0D3X" }] };
    });
    await page.goto(`/pets/${petId}/offers/SPX-582`);
    const show = page.getByRole("button", {
      name: "Show my code for Family dinner",
    });
    await show.press("Enter");
    const replace = page.getByRole("button", { name: "Get my new code" });
    await expect(replace).toBeFocused();
    await expect(page.getByText("The old code stops working.")).toBeVisible();
    expect(calls.some(({ name }) => name === "reissue_claim_code")).toBe(false);

    await replace.press("Enter");
    await expect(page.getByRole("alert")).toContainText(
      "We couldn’t get a new code.",
    );
    await replace.press("Enter");
    await expect(page.getByText("N3WC-0D3X", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy code" })).toBeFocused();
    await page.getByRole("button", { name: "Hide code" }).press("Enter");
    await expect(page.getByText("N3WC-0D3X")).toHaveCount(0);
    await expect(show).toBeFocused();
    await show.press("Enter");
    await expect(page.getByText("K7QF-9M2X", { exact: true })).toBeVisible();
    expect(page.url()).not.toContain("K7QF");
    expect(page.url()).not.toContain("N3WC");
    expect(calls.at(-1)?.body).toEqual({ p_claim_id: claimId });
    await expectFits(page, ".ppClaim");
    await page.screenshot({ path: info.outputPath(`offer-code-${width}.png`) });
    expect(blocked).toEqual([]);
  });

  test(`the counter sees the terms, then an owner reverses at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    let state: "none" | "confirmed" | "reversed" = "none";
    const calls = await install(page, ({ name, body }) => {
      if (name === "validate_redemption_code")
        return {
          rows: [
            {
              claim_id: claimId,
              offer_title: "Family dinner",
              business_name: "Synthetic Diner",
              expires_at: "2098-05-05T12:00:00Z",
              status: "claimed",
              tier_applied: "certified",
              certified_shelter_pet: true,
              benefit: { kind: "percent_off", percent_bps: 2000 },
              offer_terms: "Dine in only.",
              redemption_instructions: "Take it off the bill.",
              offer_disclosure: null,
              applicability: [],
              scope_kind: "all",
              scope_group_name: null,
              scope_item_names: [],
              claimed_item_name: null,
            },
          ],
        };
      if (name === "confirm_redemption") {
        state = "confirmed";
        return { rows: redemptionId };
      }
      if (name === "reverse_redemption") {
        expect(body).toEqual({
          p_redemption_id: redemptionId,
          p_reason: "Wrong table",
        });
        state = "reversed";
        return { rows: null };
      }
      if (name === "business_redemptions")
        return {
          rows:
            state === "none"
              ? []
              : [
                  {
                    redemption_id: redemptionId,
                    confirmed_at: "2026-12-24T18:00:00Z",
                    status: state,
                    business_name: "Synthetic Diner",
                    offer_title: "Family dinner",
                    tier_applied: "certified",
                    benefit: { kind: "percent_off", percent_bps: 2000 },
                    confirmed_by_name: "Casey Counter",
                    reversed_at:
                      state === "reversed" ? "2026-12-24T18:05:00Z" : null,
                    reversal_reason:
                      state === "reversed" ? "Wrong table" : null,
                  },
                ],
        };
      if (name === "monthly_redemption_report") {
        expect(body.p_all_shops).toBe(false);
        return {
          rows: [
            {
              organization_id: redemptionId,
              business_name: "Synthetic Diner",
              month: body.p_month,
              confirmed_count: 30,
              reversed_count: state === "reversed" ? 2 : 1,
              correction_count: 0,
              net_count: state === "reversed" ? 28 : 29,
              closes_on: "2027-01-05",
              is_closed: false,
            },
          ],
        };
      }
      return undefined;
    });
    await page.goto("/redeem");
    await expect(
      page.getByRole("heading", { name: "Recent redemptions" }),
    ).toHaveCount(0);
    const code = page.getByRole("textbox", { name: "Customer’s code" });
    await code.fill("K7QF-9M2X");
    await code.press("Enter");
    await expect(page.getByText("20% off", { exact: true })).toBeVisible();
    await expect(page.getByText("Dine in only.")).toBeVisible();
    await expect(page.getByText("Take it off the bill.")).toBeVisible();
    await expectFits(page, ".redemptionPage");
    await page.screenshot({
      path: info.outputPath(`counter-${width}.png`),
      fullPage: true,
    });

    // A mistyped amount is caught before anything is recorded.
    const used = page.getByRole("button", { name: "Mark as used" });
    await page.getByText("Add sale details (optional)").click();
    await page.getByLabel("Regular price", { exact: true }).fill("25.005");
    await used.press("Enter");
    await expect(page.getByRole("status").first()).toContainText(
      "Enter amounts like 25.00",
    );
    expect(calls.some(({ name }) => name === "confirm_redemption")).toBe(false);
    await page.getByLabel("Regular price", { exact: true }).fill("$25.00");
    page.once("dialog", (dialog) => dialog.accept());
    await used.press("Enter");
    await expect(page.locator(".redemptionStatus")).toBeFocused();
    await expect(page.locator(".redemptionStatus")).toContainText(
      `Marked as used. Record ${redemptionId}.`,
    );
    expect(
      calls.find(({ name }) => name === "confirm_redemption")?.body,
    ).toMatchObject({ p_attribution: { retail_amount_minor: "2500" } });

    const recent = page.getByRole("region", { name: "Recent redemptions" });
    await expect(recent).toContainText("by Casey Counter");
    await recent
      .getByRole("button", { name: /^Reverse Family dinner/ })
      .press("Enter");
    const reason = recent.getByRole("textbox", { name: "Reason" });
    await expect(reason).toBeFocused();
    await reason.press("Enter");
    await expect(recent.getByRole("alert")).toContainText("what went wrong");
    expect(calls.some(({ name }) => name === "reverse_redemption")).toBe(false);
    await expectFits(page, ".redemptionPage");
    await reason.fill(" Wrong table ");
    await reason.press("Enter");
    await expect(
      recent.getByRole("heading", { name: "Recent redemptions" }),
    ).toBeFocused();
    await expect(recent).toContainText("Redemption reversed.");
    await expect(recent).toContainText(": Wrong table");
    // The month's count follows the reversal: 30 used, 2 reversed, 28 count.
    const report = page.getByRole("region", {
      name: "Monthly redemptions",
      exact: true,
    });
    await expect(
      report.getByRole("row", { name: "Synthetic Diner 30 2 0 28" }),
    ).toBeVisible();
    await expect(report).toContainText("This month closes on Jan 5, 2027.");
    const download = page.waitForEvent("download");
    await report.getByRole("button", { name: "Download CSV" }).click();
    expect((await download).suggestedFilename()).toMatch(
      /^redemptions-\d{4}-\d{2}\.csv$/,
    );
    await expectFits(page, ".redemptionPage");
    await expect(recent.getByRole("button", { name: /^Reverse / })).toHaveCount(
      0,
    );
    await page.screenshot({
      path: info.outputPath(`reversed-${width}.png`),
      fullPage: true,
    });
    expect(blocked).toEqual([]);
  });
}
