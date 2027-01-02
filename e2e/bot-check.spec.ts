import { expect, test, type Page } from "@playwright/test";

// The check only runs on the live host name, so these tests serve the local
// app under that name. Cloudflare and Supabase are both replaced here.
const live = "https://shelterpawtners.com";

async function openLive(
  page: Page,
  baseURL: string,
  path: string,
  { script = true, refuse = false } = {},
) {
  const sent: { path: string; token?: string }[] = [];
  await page.route(`${live}/**`, async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({
      url: `${baseURL}${url.pathname}${url.search}`,
    });
    await route.fulfill({ response });
  });
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    script
      ? route.fulfill({
          contentType: "text/javascript",
          body: `let n = 0, o;
            window.turnstile = {
              render(el, options) { o = options; window.botAction = o.action + "|" + o.sitekey; return "w1"; },
              reset() {}, remove() {},
              execute() { setTimeout(() => o.callback("token-" + ++n), 50); },
            };`,
        })
      : route.abort(),
  );
  await page.route("**/auth/v1/**", async (route) => {
    const request = route.request();
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    sent.push({
      path: new URL(request.url()).pathname.split("/auth/v1")[1],
      token: request.postDataJSON()?.gotrue_meta_security?.captcha_token,
    });
    await route.fulfill({
      status: 400,
      headers,
      contentType: "application/json",
      body: JSON.stringify(
        refuse
          ? { error_code: "captcha_failed", msg: "captcha protection" }
          : { error_code: "invalid_credentials", msg: "Invalid login" },
      ),
    });
  });
  await page.goto(`${live}${path}`);
  return sent;
}

async function signIn(page: Page) {
  await page.getByLabel("Email address").fill("person@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("not-a-password");
  await page.locator("form").getByRole("button", { name: "Sign in" }).click();
}

test.describe("Bot check", () => {
  test("sign-in sends a new token on every try", async ({ page, baseURL }) => {
    const sent = await openLive(page, baseURL!, "/login");
    await signIn(page);
    await expect(page.getByRole("alert")).toHaveText("Invalid login");
    await signIn(page);
    await expect
      .poll(() => sent.map((s) => s.token))
      .toEqual(["token-1", "token-2"]);
    expect(await page.evaluate("window.botAction")).toMatch(/^login\|0x4/);
  });

  test("sign-up and password reset send a token", async ({ page, baseURL }) => {
    const sent = await openLive(page, baseURL!, "/forgot-password");
    await page.getByLabel("Email address").fill("person@example.invalid");
    await page.getByRole("button", { name: "Send recovery email" }).click();
    await expect.poll(() => sent.length).toBe(1);
    await page.goto(`${live}/register?type=guardian`);
    await page.getByLabel("First name").fill("Test");
    await page.getByLabel("Last name").fill("Person");
    await page.getByLabel("Email address").fill("person@example.invalid");
    await page.getByLabel("Password", { exact: true }).fill("not-a-password");
    await page.getByLabel("Confirm password").fill("not-a-password");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect
      .poll(() => sent)
      .toEqual([
        { path: "/recover", token: "token-1" },
        { path: "/signup", token: "token-1" },
      ]);
  });

  test("a blocked script still submits, and a refusal is explained", async ({
    page,
    baseURL,
  }) => {
    const sent = await openLive(page, baseURL!, "/login", {
      script: false,
      refuse: true,
    });
    await signIn(page);
    await expect(page.getByRole("alert")).toContainText(
      "couldn't confirm you're a person",
    );
    expect(sent).toEqual([{ path: "/token", token: undefined }]);
  });
});
