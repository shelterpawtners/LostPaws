// Phone, tablet and desktop release matrix. Run after a production build that
// points at the synthetic backend in pages-pr-fixture.mjs (see ci.yml):
//   npm run build && node scripts/pages-pr-fixture.mjs && node scripts/release-matrix.mjs
// It starts its own `vite preview` server and stops it when done.
import { preview } from "vite";
import { chromium } from "@playwright/test";
import { newPrContext, prLaunchOptions } from "./pages-pr-fixture.mjs";

const siteUrl = "http://127.0.0.1:4173";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
const browser = await chromium.launch(prLaunchOptions);
const viewports = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 1000 },
];
const appRoutes = [
  "/",
  "/lostpaws",
  "/rave",
  "/rave-shelter",
  "/passport",
  "/marketplace",
  "/register",
  "/login",
  "/forgot-password",
  "/reset-password",
];

for (const viewport of viewports) {
  const pr = await newPrContext(browser, siteUrl, viewport);
  const page = await pr.context.newPage();
  for (const route of appRoutes) {
    console.log(`Checking ${viewport.name} ${route}`);
    const pageErrors = [];
    const failedResponses = [];
    const onPageError = (error) => pageErrors.push(error.message);
    const onResponse = (response) => {
      if (response.status() >= 500) {
        failedResponses.push(`${response.status()} ${response.url()}`);
      }
    };
    page.on("pageerror", onPageError);
    page.on("response", onResponse);

    const response = await page.goto(`${siteUrl}${route}`, {
      waitUntil: "networkidle",
    });
    if (!response || response.status() >= 500) {
      throw new Error(
        `${viewport.name} ${route}: navigation failed with ${response?.status()}`,
      );
    }
    await page.locator("#main").waitFor({ state: "visible", timeout: 15000 });
    try {
      await page
        .locator("h1, h2")
        .filter({ visible: true })
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
    } catch (error) {
      const bodyText = (await page.locator("body").innerText()).slice(0, 1200);
      throw new Error(
        `${viewport.name} ${route}: no visible primary heading. Body excerpt:\n${bodyText}\n${error}`,
      );
    }

    const hasHorizontalOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    );
    if (hasHorizontalOverflow) {
      throw new Error(
        `${viewport.name} ${route}: horizontal viewport overflow detected`,
      );
    }
    if (pageErrors.length) {
      throw new Error(
        `${viewport.name} ${route}: page errors:\n${pageErrors.join("\n")}`,
      );
    }
    if (failedResponses.length) {
      throw new Error(
        `${viewport.name} ${route}: 5xx responses:\n${failedResponses.join("\n")}`,
      );
    }

    page.off("pageerror", onPageError);
    page.off("response", onResponse);
  }

  await page.goto(`${siteUrl}/`, { waitUntil: "networkidle" });
  const homeMissionLink = page.getByRole("link", {
    name: /See the RAVE Shelter mission/,
  });
  await homeMissionLink.waitFor({ state: "visible", timeout: 10000 });
  await homeMissionLink.click();
  await page.waitForURL((url) => url.pathname.endsWith("/rave"), {
    timeout: 10000,
  });
  await page
    .getByRole("heading", {
      level: 1,
      name: /RAVE Shelter — Rewarding Adoption with Vendor Exclusives/,
    })
    .waitFor({ state: "visible", timeout: 10000 });

  await page.goto(`${siteUrl}/rave`, { waitUntil: "networkidle" });
  await page
    .getByRole("heading", {
      level: 1,
      name: /RAVE Shelter — Rewarding Adoption with Vendor Exclusives/,
    })
    .waitFor({ state: "visible", timeout: 10000 });
  const raveLinks = [
    ["Browse offers for Human Guardians", "/marketplace?channel=rave"],
    ["Join as a Pawtner", "/register?type=rave_vendor"],
    ["Create a Guardian account", "/register?type=guardian"],
    ["Register a shelter", "/register?type=shelter"],
    ["Explore LostPaws — the Lost Lands / Excision community", "/lostpaws"],
  ];
  for (const [name, suffix] of raveLinks) {
    const href = await page
      .getByRole("link", { name, exact: true })
      .first()
      .getAttribute("href");
    if (!href || !href.endsWith(suffix)) {
      throw new Error(
        `${viewport.name} /rave: ${name} points to ${href}, expected suffix ${suffix}`,
      );
    }
  }

  await page.goto(`${siteUrl}/lostpaws`, { waitUntil: "networkidle" });
  await page
    .getByText("A RAVE Shelter initiative for Lost Lands", { exact: true })
    .waitFor({ state: "visible", timeout: 10000 });
  await page
    .getByRole("heading", {
      name: "Discover Pawtners that support shelter adoption.",
    })
    .waitFor({ state: "visible", timeout: 10000 });
  const lostPawsLinks = [
    ["Browse Pawtner offers", "/marketplace?channel=rave"],
    ["Join as a Pawtner", "/register?type=rave_vendor"],
    ["Register a shelter", "/register?type=shelter"],
    ["See the full RAVE Shelter mission", "/rave"],
  ];
  for (const [name, suffix] of lostPawsLinks) {
    const href = await page
      .getByRole("link", { name, exact: true })
      .first()
      .getAttribute("href");
    if (!href || !href.endsWith(suffix)) {
      throw new Error(
        `${viewport.name} /lostpaws: ${name} points to ${href}, expected suffix ${suffix}`,
      );
    }
  }
  const lostPawsHeroFit = await page
    .locator(".lpHeroMedia img")
    .evaluate((element) => getComputedStyle(element).objectFit);
  if (lostPawsHeroFit !== "contain") {
    throw new Error(
      `${viewport.name} /lostpaws: hero object-fit is ${lostPawsHeroFit}, expected contain`,
    );
  }

  await page.goto(`${siteUrl}/rave-shelter`, { waitUntil: "networkidle" });
  await page.waitForURL((url) => url.pathname.endsWith("/rave"), {
    timeout: 10000,
  });

  await page.goto(`${siteUrl}/marketplace`, { waitUntil: "networkidle" });
  await page
    .locator('[data-marketplace-concept="compact"]')
    .waitFor({ state: "visible", timeout: 30000 });
  await page
    .locator(".offerCard")
    .first()
    .waitFor({ state: "visible", timeout: 30000 });
  pr.verify();
  await pr.context.close();
}

console.log("MVP release matrix passed on mobile, tablet, and desktop.");
await browser.close();
await server.close();
