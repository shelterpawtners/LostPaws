import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  blockEverythingElse,
  blocked,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  userId,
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
    await expect(save).toHaveClass(/\bsp-btn--save\b/);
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

test("attendance prompt returns after a failed save and closes after a retry", async ({
  page,
}) => {
  requireInterceptedConfig();
  resetBlocked();
  await blockEverythingElse(page);
  const eventId = "10000000-0000-4000-8000-000000000154";
  const storageKey = `sp_event_prompt_dismissed_${eventId}`;
  const writes: unknown[] = [];
  await mockBackend(page, async (route, path, method) => {
    if (path === "/rest/v1/event_attendees" && method === "POST") {
      writes.push(route.request().postDataJSON());
      if (writes.length === 1) {
        await json(route, { message: "Attendance could not be saved" }, 500);
      } else {
        await route.fulfill({
          status: 201,
          headers: { "access-control-allow-origin": "*" },
        });
      }
      return true;
    }
    if (path === "/rest/v1/rpc/guardian_activity_feed") {
      await json(route, []);
      return true;
    }
    if (method !== "GET" || !path.startsWith("/rest/v1/")) return false;
    if (path === "/rest/v1/user_roles") {
      await json(route, [{ role_code: "guardian" }]);
    } else if (path === "/rest/v1/events") {
      await json(route, [{ id: eventId, title: "Fixture event" }]);
    } else {
      await json(route, []);
    }
    return true;
  });

  await page.goto("/dashboard?tab=other");
  const attending = page.getByRole("button", { name: "I'm attending" });
  await attending.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Attendance could not be saved")).toBeVisible();
  await expect(attending).toBeVisible();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), storageKey),
  ).toBeNull();

  await page.reload();
  await expect(attending).toBeVisible();
  await attending.click();
  await expect(attending).toBeHidden();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), storageKey),
  ).toBe("1");
  expect(writes).toEqual(
    Array(2).fill({ event_id: eventId, user_id: userId, status: "attending" }),
  );
  expect(blocked).toEqual([]);
});
