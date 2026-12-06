import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  blockEverythingElse,
  blocked,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

test.describe("event help on touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("opens and closes explanations with a tap", async ({ page }) => {
    requireInterceptedConfig();
    resetBlocked();
    await blockEverythingElse(page);
    await mockBackend(page, async (route, path, method) => {
      if (method !== "GET" || !path.startsWith("/rest/v1/")) return false;
      await json(route, []);
      return true;
    });
    await page.goto("/events");
    await page.getByRole("button", { name: "Add an event" }).tap();
    const help = page.getByRole("button", { name: "Help with event audience" });
    const explanation = page.getByText(/Choose Pet for pet-centered events/);
    await expect(explanation).toBeHidden();
    await help.tap();
    await expect(explanation).toBeVisible();
    await help.tap();
    await expect(explanation).toBeHidden();
    expect(blocked).toEqual([]);
  });
});

for (const width of [390, 768, 1280]) {
  test(`event field help works with a keyboard at ${width}px`, async ({
    page,
  }, info) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await blockEverythingElse(page);
    await mockBackend(page, async (route, path, method) => {
      if (method !== "GET" || !path.startsWith("/rest/v1/")) return false;
      await json(route, []);
      return true;
    });

    await page.goto("/events");
    await page.getByRole("button", { name: "Add an event" }).click();
    const form = page.locator(".evForm");
    await expect(form.locator(".evCheckbox")).toHaveCSS("display", "flex");
    const save = form.getByRole("button", { name: "Save event" });
    await expect(save).toHaveAttribute("data-action-variant", "save");
    await expect(save).toHaveCSS("background-image", "none");
    await expect(save.locator("svg")).toHaveAttribute("aria-hidden", "true");
    const help = form.getByRole("button", { name: "Help with event audience" });
    const explanation = form.getByText(/Choose Pet for pet-centered events/);
    await expect(explanation).toBeHidden();
    await help.focus();
    await page.keyboard.press("Enter");
    await expect(explanation).toBeVisible();
    await expect(help).toHaveAttribute("aria-expanded", "true");
    expect(
      await form.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    const audit = await new AxeBuilder({ page })
      .include(".evForm")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(explanation).toBeHidden();
    await expect(help).toBeFocused();
    await form.screenshot({ path: info.outputPath(`event-form-${width}.png`) });
    expect(blocked).toEqual([]);
  });
}
