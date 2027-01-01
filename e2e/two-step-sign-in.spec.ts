// Issue 607: two-step sign-in and the weekly sign-up report.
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
  userId,
} from "./helpers/intercepted-harness";

const factorId = "71000000-0000-4000-8000-000000000001";
const app = {
  id: factorId,
  factor_type: "totp",
  friendly_name: "App",
  status: "verified",
  created_at: "2026-12-30T12:00:00Z",
  updated_at: "2026-12-30T12:00:00Z",
};
const token = (aal: string) =>
  `h.${Buffer.from(JSON.stringify({ sub: userId, aal, exp: 4102444800 })).toString("base64url")}.s`;
const user = (factors: object[]) => ({
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email: "issue-327@example.invalid",
  app_metadata: {},
  user_metadata: {},
  factors,
  created_at: "2026-01-01T00:00:00Z",
});
const week = (week_start: string, extra: object = {}) => ({
  week_start,
  signups: 4,
  confirmed: 3,
  unconfirmed: 1,
  suspicious: 0,
  refused: 0,
  usual: 4,
  jump: false,
  ...extra,
});

/** An administrator whose saved session has (or has not) an app set up. */
async function install(page: Page, hasApp: boolean) {
  const state = {
    factors: hasApp ? [app] : ([] as object[]),
    removable: 3,
    removed: [] as unknown[],
    rpcs: [] as string[],
  };
  await blockEverythingElse(page);
  await mockBackend(page, async (route, path, method) => {
    const name = path.split("/").at(-1) ?? "";
    const reply = async (body: unknown, status = 200) => {
      await json(route, body, status);
      return true;
    };
    if (path === "/auth/v1/user") return reply(user(state.factors));
    if (path === "/auth/v1/factors" && method === "POST") {
      state.factors = [{ ...app, status: "unverified" }];
      return reply({
        id: factorId,
        type: "totp",
        totp: {
          qr_code: "<svg xmlns='http://www.w3.org/2000/svg'/>",
          secret: "ABCDEFGHIJKLMNOP",
          uri: "otpauth://totp/x",
        },
      });
    }
    if (path.endsWith("/challenge"))
      return reply({ id: "c1", type: "totp", expires_at: 4102444800 });
    if (path.endsWith("/verify")) {
      if (route.request().postDataJSON().code !== "123456")
        return reply(
          { code: 422, error_code: "mfa_verification_failed", msg: "Invalid" },
          422,
        );
      state.factors = [app];
      return reply({
        access_token: token("aal2"),
        refresh_token: "r2",
        token_type: "bearer",
        expires_in: 3600,
        user: user([app]),
      });
    }
    if (method === "GET") {
      if (name === "user_roles")
        return reply([{ role_code: "platform_admin", user_id: userId }]);
      return /pet_death_records|adoption_evidence_reviews|contribution_ledger/.test(
        name,
      )
        ? reply([])
        : false;
    }
    if (method !== "POST" || !path.includes("/rpc/")) return false;
    state.rpcs.push(name);
    if (name === "platform_signup_report")
      return reply([
        week("2026-12-28", { signups: 40, suspicious: 31, jump: true }),
        week("2026-12-21"),
      ]);
    if (name === "platform_unconfirmed_signups")
      return reply([{ waiting: 5, removable: state.removable, kept: 1 }]);
    if (name === "platform_remove_unconfirmed_signups") {
      state.removed.push(route.request().postDataJSON());
      state.removable = 0;
      return reply(3);
    }
    if (name === "platform_signup_totals" || name === "platform_signups")
      return reply([]);
    return false;
  });
  await page.addInitScript(
    ([access, factors]) => {
      for (const key of Object.keys(window.localStorage)) {
        if (!key.endsWith("-auth-token")) continue;
        const session = JSON.parse(window.localStorage.getItem(key)!);
        session.access_token = access;
        session.user.factors = factors;
        window.localStorage.setItem(key, JSON.stringify(session));
      }
    },
    [token("aal1"), state.factors] as const,
  );
  return state;
}

async function fitsAndPasses(page: Page, selector = "main") {
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
  }
  const { violations } = await new AxeBuilder({ page })
    .include(selector)
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
}

test.beforeEach(() => {
  requireInterceptedConfig();
  resetBlocked();
});
test.afterEach(() => expect(blocked).toEqual([]));

test("an account with an app opens nothing until the code is right", async ({
  page,
}) => {
  const state = await install(page, true);
  await page.goto("/administration?page=signups");
  const heading = page.getByRole("heading", {
    name: "Enter your sign-in code",
  });
  await expect(heading).toBeVisible();
  expect(state.rpcs.filter((name) => name.startsWith("platform_"))).toEqual([]);
  await fitsAndPasses(page);

  await page.getByLabel("6-digit code").fill("000000");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("That code isn't right");
  await page.getByLabel("6-digit code").fill("123 456");
  await page.keyboard.press("Enter");
  await expect(heading).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Sign-ups and activity" }),
  ).toBeVisible();
});

test("an administrator sets up two-step sign-in", async ({ page }) => {
  await install(page, false);
  await page.goto("/account/two-step");
  await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
  await expect(page.getByAltText(/QR code/)).toBeVisible();
  await expect(page.getByText("ABCD EFGH IJKL MNOP")).toBeVisible();
  await fitsAndPasses(page);
  await page.getByLabel("6-digit code").fill("123456");
  await page.getByRole("button", { name: "Turn on two-step sign-in" }).click();
  await expect(page.getByText("Two-step sign-in is on.")).toBeVisible();
  await expect(page.getByText(/Authenticator app, added/)).toBeVisible();
});

test("the weekly report warns on a jump and asks before removing", async ({
  page,
}) => {
  const state = await install(page, false);
  await page.goto("/administration?page=signups");
  await expect(
    page.getByText("Sign-ups jumped: 40 in the week of Dec 28"),
  ).toBeVisible();
  await expect(page.getByRole("row", { name: /Dec 21/ })).toContainText("4");
  await fitsAndPasses(page, ".signupWeeks");
  await page.getByRole("button", { name: "Remove 3 sign-ups" }).click();
  expect(state.removed).toEqual([]);
  await page.getByRole("button", { name: "Yes, remove them" }).click();
  await expect(page.getByText("3 sign-ups removed.")).toBeVisible();
  expect(state.removed).toEqual([{ p_expected: 3 }]);
  await expect(
    page.getByText("No old unconfirmed sign-ups to remove."),
  ).toBeVisible();
});
