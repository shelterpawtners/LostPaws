import type { Page } from "@playwright/test";

/**
 * On a phone the admin menu and the list filters are folded away. Opens one
 * before a test uses what is inside it; wider screens have nothing to open.
 */
export async function openFold(page: Page, fold: "menu" | "filters") {
  if ((page.viewportSize()?.width ?? 0) >= 640) return;
  const details = page
    .locator(
      fold === "menu" ? "details.workspaceMenuFold" : "details.gridFilters",
    )
    .first();
  await details.waitFor();
  if (!(await details.evaluate((el: HTMLDetailsElement) => el.open)))
    await details.locator("> summary").click();
}
