import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import {
  blockEverythingElse,
  blocked,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// The shop-counter step, typed by hand on a phone (issue 607).

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const claim = {
  claim_id: "fixture-claim",
  offer_title: "Free nail trim",
  business_name: "Fixture business",
  expires_at: "2098-05-05T12:00:00Z",
  status: "claimed",
};
const unknownCode = /used, expired, replaced by a newer code/;

type Reply = (route: Route) => Promise<void>;
const found: Reply = (route) => json(route, [claim]);
const notFound: Reply = (route) => json(route, []);
const offline: Reply = (route) => route.abort("internetdisconnected");
const recorded: Reply = (route) => json(route, "fixture-record");

async function open(page: Page, { check = found, use = recorded } = {}) {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
  const calls = { check: 0, use: 0 };
  await mockBackend(page, async (route, path, method) => {
    if (method === "GET" && path.startsWith("/rest/v1/")) {
      await json(route, []);
      return true;
    }
    if (path.endsWith("/validate_redemption_code")) {
      calls.check += 1;
      await check(route);
      return true;
    }
    if (path.endsWith("/confirm_redemption")) {
      calls.use += 1;
      await use(route);
      return true;
    }
    return false;
  });
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/redeem");
  return {
    calls,
    input: page.getByRole("textbox", { name: "Customer’s code" }),
    check: page.getByRole("button", { name: /^Check/ }),
    use: page.getByRole("button", { name: /^Mark/ }),
    status: page.locator(".redemptionStatus"),
  };
}

async function submit(ui: Awaited<ReturnType<typeof open>>, code = "ab23cd45") {
  await ui.input.fill(code);
  await ui.check.tap();
}

async function shot(page: Page, name: string) {
  const dir = process.env.EVIDENCE_DIR;
  if (dir)
    await page.screenshot({ path: `${dir}/390-${name}.png`, fullPage: true });
}

async function expectSound(page: Page, name: string) {
  await shot(page, name);
  const { violations } = await new AxeBuilder({ page })
    .include("main")
    .analyze();
  expect(violations).toEqual([]);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    for (const target of await page
      .locator(".redemptionWorkspace")
      .locator("button, input, select, summary")
      .all()) {
      if (!(await target.isVisible())) continue;
      const box = await target.boundingBox();
      expect(Math.round(box!.height)).toBeGreaterThanOrEqual(44);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test.afterEach(() => expect(blocked).toEqual([]));

test("empty: nothing to submit, and the keyboard leaves the code alone", async ({
  page,
}) => {
  const ui = await open(page);
  await expect(ui.check).toBeDisabled();
  await expect(ui.input).toHaveAttribute("autocapitalize", "characters");
  await expectSound(page, "empty");
});

test("the code field turns off autocorrect and offers a go key", async ({
  page,
}) => {
  const ui = await open(page);
  await expect(ui.input).toHaveAttribute("autocorrect", "off");
  await expect(ui.input).toHaveAttribute("enterkeyhint", "go");
});

test("wrong, expired or used code: kept, explained and focused", async ({
  page,
}) => {
  const ui = await open(page, { check: notFound });
  await submit(ui);
  await expect(ui.status).toContainText(unknownCode);
  await expect(ui.status).toBeFocused();
  await expect(ui.input).toHaveValue("ab23cd45");
  await expect(ui.use).toHaveCount(0);
  await expectSound(page, "wrong-code");
});

test("used since it was checked: says to check the code again", async ({
  page,
}) => {
  const ui = await open(page, {
    use: (route) =>
      json(route, { code: "P0001", hint: "code_invalid", message: "x" }, 400),
  });
  await submit(ui);
  await ui.use.tap();
  await expect(ui.status).toHaveText(
    "Check the code again before marking it used.",
  );
  await expect(ui.status).toBeFocused();
  await expect(ui.input).toHaveValue("ab23cd45");
  await expectSound(page, "used-since-check");
});

test("business not active: the server's reason", async ({ page }) => {
  const message =
    "This business is paused, so this code cannot be used. Do not give the reward.";
  const ui = await open(page, {
    check: (route) =>
      json(route, { code: "P0001", hint: "business_not_active", message }, 400),
  });
  await submit(ui);
  await expect(ui.status).toHaveText(message);
  await expect(ui.status).toBeFocused();
  await expectSound(page, "business-not-active");
});

for (const [name, reply] of [
  ["offline", offline],
  [
    "server-error",
    (route: Route) => json(route, { code: "XX000", message: "boom" }, 500),
  ],
] as const)
  test(`${name} while checking: the code stays for a retry`, async ({
    page,
  }) => {
    const ui = await open(page, { check: reply });
    await submit(ui);
    await expect(ui.status).toHaveText(
      "We could not check the code. Please try again.",
    );
    await expect(ui.status).toBeFocused();
    await expect(ui.input).toHaveValue("ab23cd45");
    await expect(ui.check).toBeEnabled();
    await expectSound(page, `check-${name}`);
  });

test("offline while marking used: plain next step, sale details kept", async ({
  page,
}) => {
  const ui = await open(page, { use: offline });
  await submit(ui);
  await page.getByText("Add sale details (optional)").tap();
  await page.getByLabel("Amount paid").fill("12.00");
  await ui.use.tap();
  await expect(ui.status).toHaveText(
    "We could not confirm that the code was marked used. Check your connection and tap Mark as used again.",
  );
  await expect(ui.status).toBeFocused();
  await expect(page.getByLabel("Amount paid")).toHaveValue("12.00");
  await expect(ui.use).toBeEnabled();
  await expectSound(page, "use-offline");
});

test("slow check: says it is working and submits once", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const ui = await open(page, {
    check: async (route) => {
      await held;
      await found(route);
    },
  });
  await ui.input.fill("ab23cd45");
  await ui.check.dblclick();
  await expect(ui.status).toHaveText("Checking the code…");
  await expect(ui.check).toBeDisabled();
  await shot(page, "slow-check");
  release();
  await expect(ui.use).toBeEnabled();
  expect(ui.calls.check).toBe(1);
});

test("slow confirm then success: one record, and staff cannot miss it", async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const ui = await open(page, {
    use: async (route) => {
      await held;
      await recorded(route);
    },
  });
  await submit(ui);
  await expect(ui.status).toContainText("Valid code.");
  await expect(ui.status).toBeFocused();
  await expectSound(page, "valid");
  // Two activations in one tick, as a bounced tap would send them.
  await ui.use.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(ui.status).toHaveText("Marking as used…");
  release();
  await expect(ui.status).toContainText(
    "Marked as used. Record fixture-record",
  );
  await expect(ui.status).toBeFocused();
  await expect(ui.status).toBeInViewport();
  await expect(ui.input).toHaveValue("");
  expect(ui.calls.use).toBe(1);
  await expectSound(page, "success");
});
