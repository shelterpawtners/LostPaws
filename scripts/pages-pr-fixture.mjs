import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const appOrigin = "http://127.0.0.1:4173";
const fixtureOrigin = "http://127.0.0.1:54399";
const listingId = "b2000000-0000-4000-8000-000000000001";
const publicOffer = {
  offer_id: listingId,
  version_id: listingId,
  organization_id: "b2000000-0000-4000-8000-000000000002",
  business_name: "Sample Pet Care",
  title: "Sample grooming offer",
  summary: "20% off a grooming appointment",
  classification: "partner_published",
  category: "pet_services",
  channel: "pet",
  applicability: ["all_organization_locations"],
  terms: "Synthetic fixture for the pull-request acceptance matrix.",
};

export const prLaunchOptions = {
  headless: true,
  args: ["--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND"],
  proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1" },
};

export async function newPrContext(browser, siteUrl, viewport) {
  if (siteUrl !== appOrigin)
    throw new Error("PR acceptance must use its loopback app");
  const context = await browser.newContext({
    viewport,
    serviceWorkers: "block",
  });
  const refusals = [];
  let listingReads = 0;
  let structuredReads = 0;
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === appOrigin) return route.continue();
    if (url.origin !== fixtureOrigin) {
      if (!/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
        refusals.push(url.origin);
      }
      return route.abort("blockedbyclient");
    }
    const offers = url.pathname === "/rest/v1/rpc/public_active_offers";
    const structured = url.pathname === "/rest/v1/rpc/public_structured_offers";
    const events = url.pathname === "/rest/v1/events";
    if (!offers && !structured && !events) {
      refusals.push(url.pathname);
      return route.abort("blockedbyclient");
    }
    const headers = {
      "access-control-allow-origin": appOrigin,
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (events && request.method() === "GET")
      return route.fulfill({ json: [], headers });
    // The structured-offer list (#367): no synthetic structured offers.
    if (structured && request.method() === "POST") {
      structuredReads++;
      return route.fulfill({ json: [], headers });
    }
    if (!offers || request.method() !== "POST") {
      refusals.push(request.method() + " " + url.pathname);
      return route.abort("blockedbyclient");
    }
    listingReads++;
    return route.fulfill({ json: [publicOffer], headers });
  });
  await context.routeWebSocket("**/*", (socket) => {
    refusals.push("WebSocket");
    void socket.close();
  });
  return {
    context,
    verify() {
      if (refusals.length)
        throw new Error(
          "PR fixture refused unexpected requests: " + refusals.join(", "),
        );
      if (!listingReads)
        throw new Error(
          "PR Marketplace did not use the expected isolated projection",
        );
      if (!structuredReads)
        throw new Error(
          "PR Marketplace did not read the structured-offer projection",
        );
    },
  };
}

export async function assertPrBundle() {
  const files = (await readdir("dist/assets")).filter((name) =>
    name.endsWith(".js"),
  );
  const scripts = await Promise.all(
    files.map((name) => readFile("dist/assets/" + name, "utf8")),
  );
  if (!scripts.some((script) => script.includes(fixtureOrigin)))
    throw new Error(
      "The PR build does not contain its synthetic loopback origin",
    );
  if (
    scripts.some((script) => /https?:\/\/[\w.-]+\.supabase\.co\b/i.test(script))
  )
    throw new Error("The PR build contains a hosted Supabase origin");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await assertPrBundle();
