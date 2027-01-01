import { expect, test } from "@playwright/test";
import {
  blockEverythingElse,
  blocked,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

test("short and legacy redemption codes are accepted without exposing manual entries in the URL", async ({
  page,
}) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
  const submitted: string[] = [];
  await mockBackend(page, async (route, path, method) => {
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
      return true;
    }
    if (!path.endsWith("/validate_redemption_code")) return false;
    submitted.push(route.request().postDataJSON().p_code);
    if (submitted.length === 3) {
      await json(
        route,
        {
          code: "P0001",
          hint: "too_many_attempts",
          message:
            "Too many incorrect codes. Wait a few minutes and try again.",
        },
        400,
      );
    } else {
      await json(route, [
        {
          claim_id: "fixture-claim",
          offer_title: "Fixture offer",
          business_name: "Fixture business",
          expires_at: "2098-05-05T12:00:00Z",
          status: "claimed",
        },
      ]);
    }
    return true;
  });

  await page.goto("/redeem");
  const input = page.getByRole("textbox", { name: "Customer’s code" });
  const validate = page.getByRole("button", { name: "Check code" });
  const confirm = page.getByRole("button", { name: "Mark as used" });
  for (const code of ["k7qf 9m2x", "a".repeat(64)]) {
    await input.fill(code);
    await expect(confirm).toHaveCount(0);
    await validate.click();
    await expect(confirm).toBeEnabled();
    await expect(page).toHaveURL(/\/redeem$/);
    // One customer's sale details never carry over to the next code.
    await page.getByText("Add sale details (optional)").click();
    const paid = page.getByLabel("Amount paid");
    const customer = page.getByLabel("Customer", { exact: true });
    await expect(paid).toHaveValue("");
    await expect(customer).toHaveValue("unknown");
    await paid.fill("40.00");
    await customer.selectOption("existing_customer");
  }
  await input.fill("ab23 cd45");
  await validate.click();
  await expect(page.locator(".redemptionStatus")).toContainText(
    "Too many incorrect codes.",
  );
  await expect(input).toBeDisabled();
  await expect(validate).toBeDisabled();
  expect(submitted).toEqual(["k7qf 9m2x", "a".repeat(64), "ab23 cd45"]);
  expect(blocked).toEqual([]);
});

for (const hint of ["availability", "pledge_budget"]) {
  test(`a ${hint} refusal at confirm is shown and clears the code`, async ({
    page,
  }) => {
    requireInterceptedConfig();
    resetBlocked();
    await blockEverythingElse(page);
    const message = `Do not give the reward (${hint}).`;
    await mockBackend(page, async (route, path, method) => {
      if (method === "GET" && path.startsWith("/rest/v1/")) {
        await json(route, []);
        return true;
      }
      if (path.endsWith("/validate_redemption_code")) {
        await json(route, [
          {
            claim_id: "fixture-claim",
            offer_title: "Fixture offer",
            business_name: "Fixture business",
            expires_at: "2098-05-05T12:00:00Z",
            status: "claimed",
          },
        ]);
        return true;
      }
      if (!path.endsWith("/confirm_redemption")) return false;
      await json(route, { code: "P0001", hint, message }, 400);
      return true;
    });

    await page.goto("/redeem");
    await page
      .getByRole("textbox", { name: "Customer’s code" })
      .fill("ab23 cd45");
    await page.getByRole("button", { name: "Check code" }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Mark as used" }).click();
    await expect(page.locator(".redemptionStatus")).toHaveText(message);
    await expect(
      page.getByRole("button", { name: "Mark as used" }),
    ).toHaveCount(0);
    expect(blocked).toEqual([]);
  });
}

test("a paused business sees the server's reason instead of a generic error", async ({
  page,
}) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
  const message =
    "This business is paused on Shelter Pawtners, so this code cannot be used right now. Do not give the reward. The business owner can contact support.";
  await mockBackend(page, async (route, path, method) => {
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
      return true;
    }
    if (!path.endsWith("/validate_redemption_code")) return false;
    await json(
      route,
      { code: "P0001", hint: "business_not_active", message },
      400,
    );
    return true;
  });

  await page.goto("/redeem");
  await page
    .getByRole("textbox", { name: "Customer’s code" })
    .fill("ab23 cd45");
  await page.getByRole("button", { name: "Check code" }).click();
  await expect(page.locator(".redemptionStatus")).toHaveText(message);
  await expect(page.getByRole("button", { name: "Mark as used" })).toHaveCount(
    0,
  );
  expect(blocked).toEqual([]);
});

test("the business sees who claimed, and a code only once it is used", async ({
  page,
}, info) => {
  requireInterceptedConfig();
  resetBlocked();
  await page.setViewportSize({ width: 390, height: 844 });
  await blockEverythingElse(page);
  const claim = {
    offer_id: "fixture-offer",
    offer_title: "Family dinner",
    claimed_at: "2026-12-28T17:00:00Z",
    expires_at: "2027-01-27T17:00:00Z",
    redeemed_at: null,
    redeem_code: null,
  };
  const asked: unknown[] = [];
  const marked: unknown[] = [];
  await mockBackend(page, async (route, path, method) => {
    if (method === "GET" && path === "/rest/v1/organization_memberships") {
      await json(route, [
        {
          role: "owner",
          organizations: {
            id: "fixture-org",
            public_name: "Synthetic Diner",
            organization_type: "pet_business",
            status: "active",
          },
        },
      ]);
      return true;
    }
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
      return true;
    }
    if (path.endsWith("/validate_redemption_code")) {
      const right = route.request().postDataJSON().p_code === "right code";
      await json(route, [
        {
          claim_id: right ? "claim-open" : "claim-other",
          offer_title: "Family dinner",
          business_name: "Synthetic Diner",
          expires_at: "2098-05-05T12:00:00Z",
          status: "claimed",
        },
      ]);
      return true;
    }
    if (path.endsWith("/confirm_redemption")) {
      marked.push(route.request().postDataJSON());
      await json(route, "fixture-redemption");
      return true;
    }
    if (path.endsWith("/business_offer_claims")) {
      asked.push(route.request().postDataJSON());
      await json(route, [
        {
          ...claim,
          claim_id: "claim-open",
          guardian_name: "Jamie R.",
          pet_name: "Biscuit",
          pet_species: "dog",
          ...(marked.length
            ? { display_state: "redeemed", redeem_code: "M4TT-8XPL" }
            : { display_state: "claimed" }),
        },
        {
          ...claim,
          claim_id: "claim-used",
          guardian_name: "Ana D.",
          pet_name: null,
          display_state: "redeemed",
          redeemed_at: "2026-12-29T17:00:00Z",
          redeem_code: "K7QF-9M2X",
        },
      ]);
      return true;
    }
    return false;
  });

  await page.goto("/redeem");
  const list = page.getByRole("region", { name: "Claimed offers" });
  const rows = list.locator("tbody tr");
  // Open claims first; used ones are a tap away.
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Jamie R.");
  await expect(rows.first()).toContainText("Biscuit");
  expect(asked[0]).toEqual({ p_organization_id: "fixture-org", p_limit: 100 });
  await list.getByRole("button", { name: /^All/ }).click();
  await expect(rows).toHaveCount(2);
  await list.getByRole("searchbox", { name: "Search" }).fill("k7qf");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Ana D.");
  await list.getByRole("searchbox", { name: "Search" }).fill("");
  await expect(list.getByRole("button", { name: "Download CSV" })).toHaveCount(
    0,
  );
  const noOverflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  expect(await noOverflow()).toBe(true);
  await page.screenshot({
    path: info.outputPath("claimed-offers-390.png"),
    fullPage: true,
  });

  await list.getByRole("button", { name: /^Preview Jamie R\./ }).click();
  const code = list.getByRole("textbox", { name: "Customer’s code" });
  const check = list.getByRole("button", { name: "Check code" });
  const mark = list.getByRole("button", { name: "Mark as used" });
  // Another customer's code does not open this claim.
  await code.fill("wrong code");
  await check.click();
  await expect(list).toContainText("That code is for a different claim");
  await expect(mark).toHaveCount(0);
  await code.fill("right code");
  await check.click();
  await expect(list).toContainText("Code matches.");
  expect(await noOverflow()).toBe(true);
  await page.screenshot({
    path: info.outputPath("claimed-offers-panel-390.png"),
    fullPage: true,
  });
  page.once("dialog", (dialog) => void dialog.accept());
  await mark.click();
  await expect(list).toContainText(
    "Family dinner for Jamie R. is marked as used.",
  );
  expect(marked).toEqual([
    { p_code: "right code", p_location_id: null, p_attribution: {} },
  ]);
  await expect(mark).toHaveCount(0);
  await expect(list).toContainText("M4TT-8XPL");

  await page.setViewportSize({ width: 1440, height: 900 });
  await list.getByRole("button", { name: "Close panel" }).click();
  await expect(rows).toHaveCount(2);
  expect(await noOverflow()).toBe(true);
  await page.screenshot({
    path: info.outputPath("claimed-offers-1440.png"),
    fullPage: true,
  });
  expect(blocked).toEqual([]);
});
