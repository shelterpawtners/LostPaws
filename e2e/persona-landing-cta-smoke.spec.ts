import { expect, test, type Page } from "@playwright/test";
import { allLandings } from "../src/lib/persona-landings";
import {
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
} from "./helpers/intercepted-harness";

// W-059 (#607): every link on every persona landing reaches a real page or an
// on-page section. A broken route shows NotFoundPage (.notFoundPage); a broken
// anchor has no element with that id.

async function signedOutEmptyBackend(page: Page) {
  await blockEverythingElse(page);
  // mockPasswordSignIn leaves the visitor signed out. Destination pages get
  // empty public reads, so they render their empty states, not errors.
  await mockBackend(
    page,
    async (route, path, method) => {
      if (method === "GET" && path.startsWith("/rest/v1/")) {
        await json(route, []);
        return true;
      }
      if (method === "POST" && path.startsWith("/rest/v1/rpc/")) {
        await json(route, []);
        return true;
      }
      return false;
    },
    { mockPasswordSignIn: true },
  );
}

for (const landing of allLandings) {
  test(`/participate/${landing.slug}: every link leads somewhere real`, async ({
    page,
  }) => {
    requireInterceptedConfig();
    resetBlocked();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signedOutEmptyBackend(page);

    const landingPath = `/participate/${landing.slug}`;
    await page.goto(landingPath);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator(".notFoundPage")).toHaveCount(0);

    const hrefs = await main
      .locator("a[href]")
      .evaluateAll((links) =>
        links.map((link) => link.getAttribute("href") || ""),
      );
    const internal = [
      ...new Set(
        hrefs.filter(
          (href) =>
            (href.startsWith("/") && !href.startsWith("//")) ||
            href.startsWith("#"),
        ),
      ),
    ];
    expect(internal.length, "landing has in-site links").toBeGreaterThan(0);

    const anchors = internal.filter((href) => href.startsWith("#"));
    for (const anchor of anchors) {
      await expect(
        page.locator(`[id="${anchor.slice(1)}"]`),
        `${landingPath} anchor ${anchor} has a target`,
      ).toHaveCount(1);
    }

    for (const href of internal.filter((value) => value.startsWith("/"))) {
      await page.goto(href);
      await expect(
        page.getByRole("heading", { level: 1 }).first(),
        `${landingPath} -> ${href} renders a page heading`,
      ).toBeVisible();
      await expect(
        page.locator(".notFoundPage"),
        `${landingPath} -> ${href} is not a dead end`,
      ).toHaveCount(0);
      const target = new URL(href, "http://x").hash;
      if (target)
        await expect(
          page.locator(`[id="${target.slice(1)}"]`),
          `${landingPath} -> ${href} anchor exists`,
        ).toHaveCount(1);
    }
  });
}
