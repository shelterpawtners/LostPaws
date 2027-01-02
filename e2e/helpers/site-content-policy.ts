import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";
import { APP_ORIGIN, MOCK_ORIGIN } from "./intercepted-backend";

type Header = { key: string; value: string };
const policy: string = (
  JSON.parse(
    readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"),
  ) as { headers: { headers: Header[] }[] }
).headers
  .flatMap((rule) => rule.headers)
  .find((header) => header.key === "Content-Security-Policy")!.value;

/**
 * The deployed site's own policy from vercel.json, with only what the dev
 * server and the mocked backend need added: inline scripts and styles, and
 * the mock's http address where the site allows its backend or any https
 * image. Every other rule, such as no blob: images, is the real one. Style
 * hashes are dropped because a browser ignores 'unsafe-inline' beside one.
 */
export const sitePolicy = policy
  .split(";")
  .map((rule) => rule.trim())
  .filter((rule) => rule && rule !== "upgrade-insecure-requests")
  .map((rule) => {
    if (/^(script|style)-src /.test(rule))
      return `${rule.replace(/ 'sha256-[^']+'/g, "")} 'unsafe-inline'`;
    if (rule.startsWith("connect-src "))
      return `${rule} ${MOCK_ORIGIN} ${APP_ORIGIN.replace("http", "ws")}`;
    if (/^img-src .*https:/.test(rule)) return `${rule} ${MOCK_ORIGIN}`;
    return rule;
  })
  .join("; ");

/** Call after the page's other mocks and before it is opened. */
export async function applySitePolicy(page: Page) {
  await page.route(`${APP_ORIGIN}/**`, async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: {
        ...response.headers(),
        "content-security-policy": sitePolicy,
      },
    });
  });
}

/** A visible <img> can still be a broken one; this checks the picture loaded. */
export async function expectImageLoads(image: Locator) {
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
    )
    .toBe(true);
}
