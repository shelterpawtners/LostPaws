import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Reply = { status: number; body: object };
const accepted: Reply = {
  status: 200,
  body: {
    id: "90000000-0000-4000-8000-000000000830",
    email: "new@example.invalid",
    identities: [{ id: "email" }],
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
  await page.getByLabel("Confirm password").fill("Not-a-passw0rd");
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
      // Someone who already used the link can get on from here.
      await expect(
        page.locator(".checkEmail").getByRole("link", { name: "Sign in" }),
      ).toHaveAttribute("href", "/login");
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

  test("an email with an account is told to sign in", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await auth(page, [
      { status: 200, body: { ...accepted.body, identities: [] } },
    ]);
    await page.goto("/register?type=petbiz");
    await signUp(page);
    const notice = page.getByRole("alert");
    await expect(notice).toContainText("You already have an account");
    await expect(notice.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?next=%2Fonboarding%2Fpetbiz",
    );
    await expect(
      notice.getByRole("link", { name: "reset your password" }),
    ).toHaveAttribute("href", "/forgot-password");
    await expect(heading(page)).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("account-exists.png") });
  });

  test("two different passwords stop the sign-up", async ({ page }) => {
    const calls = await auth(page, []);
    await page.goto("/register?type=petbiz");
    await page.getByLabel("Full name").fill("Test Person");
    await page.getByLabel("Email address").fill("new@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("Not-a-passw0rd");
    await page.getByLabel("Confirm password").fill("Not-a-passw0rf");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "The two passwords don't match.",
    );
    expect(calls).toEqual([]);
  });

  for (const width of [390, 1280])
    test(`a used email link is explained and sign-in continues at ${width}px`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await auth(page, []);
      await page.goto(
        "/onboarding/guardian#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
      );
      await expect(page).toHaveURL(/\/login\?next=%2Fonboarding%2Fguardian/);
      await expect(
        page.getByText("already been used or has expired"),
      ).toBeVisible();
      await page.screenshot({
        path: info.outputPath(`used-link-${width}.png`),
      });
    });

  test("a fresh confirmation link signs in and opens the next step", async ({
    page,
  }) => {
    const user = {
      ...accepted.body,
      user_metadata: { full_name: "Test Person" },
      app_metadata: {},
    };
    const calls = await auth(page, [{ status: 200, body: user }]);
    const part = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const token = `${part({ alg: "HS256" })}.${part({ sub: "90000000-0000-4000-8000-000000000830", exp: 4102444800 })}.x`;
    await page.goto(
      `/onboarding/guardian#access_token=${token}&refresh_token=r&expires_in=3600&token_type=bearer&type=signup`,
    );
    await expect.poll(() => calls).toContain("/user");
    await expect(page.getByText("Loading your account")).toHaveCount(0);
    await expect(page).toHaveURL(/\/onboarding\/guardian/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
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
