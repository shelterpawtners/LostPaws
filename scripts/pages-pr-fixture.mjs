import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const appOrigin = "http://127.0.0.1:4173";
const fixtureOrigin = "http://127.0.0.1:54399";
const listingId = "b2000000-0000-4000-8000-000000000001";
const publicOffer = {
  offer_id: listingId,
  offer_version_id: "b2000000-0000-4000-8000-000000000003",
  version_number: 1,
  organization_id: "b2000000-0000-4000-8000-000000000002",
  business_name: "Sample Pet Care",
  title: "Sample grooming offer",
  summary: "20% off a grooming appointment",
  market_side: "pets",
  scope_kind: "all",
  reward_form: "doubled",
  standard_benefit: { kind: "percent_off", percent_bps: 2000 },
  certified_benefit: { kind: "percent_off", percent_bps: 4000 },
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
    const structured = url.pathname === "/rest/v1/rpc/public_structured_offers";
    const events = url.pathname === "/rest/v1/events";
    // Offer cards read which profiles are published to link business names.
    const directory = url.pathname === "/rest/v1/rpc/public_partner_directory";
    // In-store offers read where the shop is (issue 607).
    const addresses = url.pathname === "/rest/v1/rpc/offer_shop_addresses";
    // Offer cards read each offer's standard price (issue 607).
    const prices = url.pathname === "/rest/v1/rpc/offer_standard_prices";
    // The pet directory and direct offers are switched off (issue 862).
    const switches = /\/rpc\/(pet_directory|direct_offers)_open$/.test(
      url.pathname,
    );
    if (
      !structured &&
      !events &&
      !directory &&
      !addresses &&
      !prices &&
      !switches
    ) {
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
    if (switches && request.method() === "POST")
      return route.fulfill({ json: false, headers });
    if (events && request.method() === "GET")
      return route.fulfill({ json: [], headers });
    if ((directory || addresses || prices) && request.method() === "POST")
      return route.fulfill({ json: [], headers });
    if (structured && request.method() === "POST") {
      structuredReads++;
      const {
        p_market_side: side,
        p_organization_id: organizationId,
        p_event_id: eventId,
      } = request.postDataJSON() ?? {};
      const matches =
        (!side || side === publicOffer.market_side) &&
        (!organizationId || organizationId === publicOffer.organization_id) &&
        !eventId;
      return route.fulfill({ json: matches ? [publicOffer] : [], headers });
    }
    refusals.push(request.method() + " " + url.pathname);
    return route.abort("blockedbyclient");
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
