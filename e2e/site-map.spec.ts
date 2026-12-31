import { expect, test } from "@playwright/test";

// #551: community-first header, five-column footer and the grouped /sitemap.

test.describe("site navigation and site map", () => {
  test("desktop header shows the community-first links", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    for (const name of ["Shelters", "Marketplace", "Learn"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await expect(nav.locator(".navGroup > summary")).toHaveText([
      "Community",
      "Partner with us",
    ]);
    await expect(
      nav.getByRole("link", { name: "Swag", exact: true }),
    ).toHaveCount(0);

    await nav.getByText("Partner with us", { exact: true }).click();
    await nav.getByRole("link", { name: "RAVE Shelter mission" }).click();
    await expect(page).toHaveURL(/\/rave$/);
    await expect(nav.locator(".navGroup[data-current] > summary")).toHaveText(
      "Partner with us",
    );
  });

  test("site map groups every public page for a signed-out visitor", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Footer" })
      .getByRole("link", { name: "Site map", exact: true })
      .click();
    await expect(page).toHaveURL(/\/sitemap$/);
    await expect(page).toHaveTitle("Site map | ShelterPawtners");
    const map = page.getByRole("navigation", { name: "Site map" });
    await expect(map.getByRole("heading", { level: 2 })).toHaveText([
      "Start here",
      "Pet guardians",
      "Shelters and rescues",
      "Businesses and vendors",
      "Community",
      "Learn and help",
      "Legal",
      /^Planned/,
    ]);
    await expect(map.getByRole("link", { name: "Administration" })).toHaveCount(
      0,
    );
    await expect(map.getByRole("heading", { name: /Planned/ })).toContainText(
      "Not live yet",
    );
  });

  test("every site map link opens a page", async ({ page }) => {
    test.slow();
    await page.goto("/sitemap");
    const hrefs = await page
      .getByRole("navigation", { name: "Site map" })
      .getByRole("link")
      .evaluateAll((links) =>
        links.map((link) => link.getAttribute("href") ?? ""),
      );
    expect(hrefs.length).toBeGreaterThan(40);
    for (const href of hrefs) {
      // The privacy policy is a static file served beside the app.
      if (href === "/privacy") continue;
      await page.goto(href);
      await expect(
        page.locator("#main h1").first(),
        `${href} has a heading`,
      ).toBeVisible();
      await expect(
        page.getByRole("heading", {
          name: "That trail does not lead anywhere yet.",
        }),
        `${href} exists`,
      ).toHaveCount(0);
    }
  });
});

test("retired addresses lead to their replacements", async ({ page }) => {
  await page.goto("/rave-vendors");
  await expect(page).toHaveURL(/\/rave$/);
  // Signed out, the dashboard passes the visitor on to sign in.
  await page.goto("/my-pets");
  await expect(page).toHaveURL(/\/(dashboard|login)/);
});
