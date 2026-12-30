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
