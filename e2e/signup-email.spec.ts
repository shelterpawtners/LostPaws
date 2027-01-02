import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Reply = { status: number; body: object };
const accepted: Reply = {
  status: 200,
  body: {
    id: "90000000-0000-4000-8000-000000000830",
    email: "new@example.invalid",
    identities: [],
  },
};
const wait = (seconds: number): Reply => ({
  status: 429,
  body: {
    error_code: "over_email_send_rate_limit",
    msg: `For security purposes, you can only request this after ${seconds} seconds.`,
  },
});

/** Answers each account request in turn and records which ones were made. */
async function auth(page: Page, replies: Reply[]) {
  const calls: string[] = [];
  await page.route("**/auth/v1/**", async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    calls.push(new URL(route.request().url()).pathname.split("/auth/v1")[1]);
    const { status, body } = replies.shift() ?? accepted;
    await route.fulfill({
      status,
      headers,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  return calls;
}

async function signUp(page: Page) {
  await page.getByLabel("Full name").fill("Test Person");
  await page.getByLabel("Email address").fill("new@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("Not-a-passw0rd");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
}

const heading = (page: Page) =>
  page.getByRole("heading", { name: "Check your email" });

test.describe("After sign-up", () => {
  for (const width of [390, 1280])
    test(`the form gives way to Check your email at ${width}px`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.clock.install();
      const calls = await auth(page, [accepted, accepted]);
      await page.goto("/register?type=petbiz");
      await signUp(page);

      await expect(heading(page)).toBeFocused();
      await expect(page.getByText("new@example.invalid")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Create account" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: /^Send it again in \d+ seconds$/ }),
      ).toBeDisabled();
      // Auth sends nothing to an address that already has an account.
      await expect(
        page.getByRole("link", { name: "reset your password" }),
      ).toHaveAttribute("href", "/forgot-password");
      const { violations } = await new AxeBuilder({ page })
        .include(".checkEmail")
        .analyze();
      expect(violations).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({ path: info.outputPath(`sent-${width}.png`) });

      await page.clock.runFor(61_000);
      await page
        .getByRole("button", { name: "Send it again", exact: true })
        .click();
      await expect(page.getByText("Sent. Open the newest email")).toBeVisible();
      await expect(
        page.getByRole("button", { name: /^Send it again in/ }),
      ).toBeDisabled();
      expect(calls).toEqual(["/signup", "/resend"]);
    });

  test("a repeat sign-up shows the same screen, not a warning", async ({
    page,
  }) => {
    await auth(page, [wait(22)]);
    await page.goto("/register?type=petbiz");
    await signUp(page);
    await expect(heading(page)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Send it again in (2[0-2]|1\d) / }),
    ).toBeDisabled();
    await expect(page.getByText("For security purposes")).toHaveCount(0);

    await page.getByRole("button", { name: "Use a different email" }).click();
    await expect(page.getByLabel("Email address")).toBeVisible();
  });

  test("a weak password gets the rule in plain words", async ({ page }) => {
    await auth(page, [
      {
        status: 422,
        body: {
          error_code: "weak_password",
          msg: "Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz",
        },
      },
    ]);
    await page.goto("/register?type=petbiz");
    await signUp(page);
    await expect(page.getByRole("alert")).toHaveText(
      /^Use at least 8 characters, with a capital letter/,
    );
  });

  test("a repeat password reset is not an error", async ({ page }) => {
    await auth(page, [wait(40)]);
    await page.goto("/forgot-password");
    await page.getByLabel("Email address").fill("new@example.invalid");
    await page.getByRole("button", { name: "Send recovery email" }).click();
    await expect(
      page.getByText(/a recovery email is on its way/),
    ).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});
