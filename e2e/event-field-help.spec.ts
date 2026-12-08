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

test("event Marketplace link preserves the event filter", async ({ page }) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
  const eventId = "10000000-0000-4000-8000-000000000422";
  const eventFilters: string[] = [];
  await mockBackend(
    page,
    async (route, path, method) => {
      if (method === "GET" && path.endsWith("/events")) {
        await json(route, {
          id: eventId,
          title: "Fixture event",
          audience: "pet",
          summary: "Synthetic event.",
        });
        return true;
      }
      if (method === "POST" && path.endsWith("/public_structured_offers")) {
        eventFilters.push(route.request().postDataJSON().p_event_id ?? "");
        await json(route, []);
        return true;
      }
      if (method === "POST" && path.endsWith("/event_attendance_count")) {
        await json(route, 0);
        return true;
      }
      if (
        method === "POST" &&
        path.endsWith("/event_participant_organizations")
      ) {
        await json(route, []);
        return true;
      }
      return false;
    },
    { mockPasswordSignIn: true },
  );

  await page.goto(`/events/${eventId}`);
  await expect(
    page.getByRole("heading", { name: "Offers for this event" }),
  ).toBeVisible();
  await expect.poll(() => eventFilters.at(-1)).toBe(eventId);
  eventFilters.length = 0;

  await page.getByRole("link", { name: /See all in Marketplace/ }).click();
  await expect(page).toHaveURL(`/marketplace?event=${eventId}`);
  await expect.poll(() => eventFilters.at(-1)).toBe(eventId);
  await page.getByRole("link", { name: "Browse all current offers" }).click();
  await expect(page).toHaveURL("/marketplace");
  await expect.poll(() => eventFilters.at(-1)).toBe("");
  expect(blocked).toEqual([]);
});
