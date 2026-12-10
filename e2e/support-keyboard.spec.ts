import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

for (const width of [390, 768, 1280]) {
  test(`Support keeps keyboard focus and announces request outcomes at ${width}px`, async ({
    page,
  }, testInfo) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await blockEverythingElse(page);

    const firstResponse = Promise.withResolvers<void>();
    let submissions = 0;
    await mockBackend(page, async (route, path, method) => {
      if (path !== "/rest/v1/support_tickets") return false;
      if (method === "GET") {
        await json(route, []);
        return true;
      }
      if (method !== "POST") return false;
      submissions += 1;
      if (submissions === 1) {
        await firstResponse.promise;
        await json(route, { message: "Fixture request failed" }, 400);
      } else {
        await json(route, {
          id: "fixture",
          reference_code: "SUP-123",
          subject: "Keyboard test",
          status: "open",
        });
      }
      return true;
    });

    await page.goto("/support");
    const form = page.locator("form.supportForm");
    const category = form.getByRole("combobox", {
      name: "What can we help with?",
    });
    const subject = form.getByRole("textbox", { name: "Subject" });
    const description = form.getByRole("textbox", { name: "What happened?" });
    const submit = form.getByRole("button");
    const status = form.getByRole("status");

    await category.focus();
    await page.keyboard.press("Tab");
    await expect(subject).toBeFocused();
    await page.keyboard.type("Keyboard test");
    await page.keyboard.press("Tab");
    await expect(description).toBeFocused();
    await page.keyboard.type("This is a synthetic support request.");
    await page.keyboard.press("Tab");
    await expect(submit).toBeFocused();
    await expect(submit).not.toHaveCSS("box-shadow", "none");

    try {
      await page.keyboard.press("Enter");
      await expect(submit).toBeDisabled();
      await expect(submit).toBeFocused();
      await expect(status).toHaveText("Sending your request…");
      await page.keyboard.press("Enter");
      await page.screenshot({
        path: testInfo.outputPath("support-pending.png"),
      });
    } finally {
      firstResponse.resolve();
    }

    await expect(status).toHaveText(
      "We could not submit that request. Please try again.",
    );
    expect(submissions).toBe(1);
    await expect(submit).toBeFocused();
    await expect(subject).toHaveValue("Keyboard test");
    await page.keyboard.press("Enter");
    await expect(status).toHaveText("Thanks. Your reference is SUP-123.");
    await expect(submit).toBeFocused();
    expect(submissions).toBe(2);
    await expect(form).toHaveAccessibleName("Send us a request");
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("main").getByRole("link", { name: "General questions" }),
    ).toBeFocused();

    const audit = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    expect(blocked).toEqual([]);
  });
}
