import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  userId,
} from "./helpers/intercepted-harness";

const slug = "shelterpawtners-classic-tee";
const requestId = "00000000-0000-4000-8000-000000000252";
const createdAt = "2026-12-15T18:00:00Z";

for (const width of [390, 768, 1280]) {
  test(`requester can cancel a pending Store request at ${width}px`, async ({
    page,
  }) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width, height: 900 });
    await blockEverythingElse(page);

    const reads: URLSearchParams[] = [];
    const attempts: unknown[] = [];
    let cancelledAt: string | null = null;
    await mockBackend(page, async (route, path, method) => {
      if (path === "/rest/v1/store_products" && method === "GET") {
        await json(route, []);
        return true;
      }
      if (path === "/rest/v1/store_requests" && method === "GET") {
        reads.push(new URL(route.request().url()).searchParams);
        await json(route, [
          {
            id: requestId,
            created_at: createdAt,
            quantity: 2,
            status: cancelledAt ? "closed" : "new",
            cancelled_by_requester_at: cancelledAt,
          },
          {
            id: "00000000-0000-4000-8000-000000000253",
            created_at: createdAt,
            quantity: 1,
            status: "contacted",
            cancelled_by_requester_at: null,
          },
        ]);
        return true;
      }
      if (path === "/rest/v1/rpc/cancel_store_request" && method === "POST") {
        attempts.push(route.request().postDataJSON());
        if (attempts.length === 1) {
          await json(
            route,
            { code: "XX000", message: "Temporary failure" },
            500,
          );
        } else {
          cancelledAt = "2026-12-16T18:00:00Z";
          await json(route, {
            status: "closed",
            closed_at: cancelledAt,
            changed: true,
          });
        }
        return true;
      }
      return false;
    });

    await page.goto(`/store/${slug}`);
    const history = page.getByRole("region", { name: "Your requests" });
    const cancel = history.getByRole("button", { name: "Cancel request" });
    await expect(cancel).toHaveCount(1);
    await expect(history.getByText(/Quantity 1 · Contacted/)).toBeVisible();
    expect(reads[0].get("requester_id")).toBe(`eq.${userId}`);
    expect(reads[0].get("product_slug_snapshot")).toBe(`eq.${slug}`);

    await cancel.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Cancel store request" });
    await expect(
      dialog.getByRole("button", { name: "Keep request" }),
    ).toBeFocused();
    expect(
      (await new AxeBuilder({ page }).include("dialog[open]").analyze())
        .violations,
    ).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(cancel).toBeFocused();
    expect(attempts).toEqual([]);

    for (const notice of [
      "We could not cancel your request. Please try again.",
      "Request cancelled.",
    ]) {
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await expect(
        dialog.getByRole("button", { name: "Confirm cancellation" }),
      ).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(history.getByRole("status")).toHaveText(notice);
      await expect(dialog).toBeHidden();
      if (attempts.length === 1) await expect(cancel).toBeFocused();
    }

    await expect(history.getByRole("heading")).toBeFocused();
    await expect(history.getByText(/Quantity 2 · Cancelled/)).toBeVisible();
    await expect(cancel).toHaveCount(0);
    expect(attempts).toEqual([
      { p_request_id: requestId },
      { p_request_id: requestId },
    ]);
    expect(blocked).toEqual([]);
    expect(
      (await new AxeBuilder({ page }).include("main").analyze()).violations,
    ).toEqual([]);
  });
}
