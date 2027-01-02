import { describe, expect, it } from "vitest";
import {
  footerColumns,
  headerItems,
  isHeaderGroup,
  siteMapGroups,
  siteMapPath,
  visibleSiteMapGroups,
} from "./site-navigation";

const appSource = Object.values(
  import.meta.glob<string>("/src/main.tsx", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
)[0];

/** Static paths declared as `path="..."` in the router; an optional last
 * parameter (`/news/:slug?`) counts as its base page. */
function routerPaths(source: string) {
  const paths = new Set<string>();
  for (const [, raw] of source.matchAll(/path="([^"]+)"/g)) {
    const path = raw.replace(/\/:[A-Za-z]+\?$/, "");
    if (path === "*" || path.includes(":")) continue;
    paths.add(path);
  }
  return paths;
}

/** Routes that are deliberately not on the site map, with the reason. */
const notOnSiteMap: Record<string, string> = {
  "/rave-shelter": "redirect to /rave",
  "/rave-vendors": "redirect to /rave",
  "/communities/royal-oak": "redirect to /royal-oak",
  "/sign-in": "redirect to /login",
  "/sign-up": "redirect to /register",
  "/register.html": "legacy redirect",
  "/hero-vendors": "redirect to /hero-vendor",
  "/partner/offers/structured": "redirect to the offer builder",
  "/pets/new": "redirect to onboarding",
  "/store/cart": "reached from the Store, hidden until checkout is on",
  "/store/order-received": "where the payment page returns to",
  "/forgot-password": "reached from the sign-in form",
  "/reset-password": "reached from a reset email",
  "/account/password": "signed-in page, reached from the account menu",
  "/account/two-step": "signed-in page, reached from the account menu",
  "/my-card": "signed-in shortcut to a card, reached from the phone bar",
  "/adopted": "reached from a shelter's sign-up code or QR",
  "/adopted/invite": "reached from a shelter's invitation email",
  "/adopted/stop-email": "reached from a shelter's invitation email",
  "/shelter/adoptions": "shelter staff tool, reached from the dashboard",
  "/shelter/dashboard": "shelter staff tool, reached from the dashboard",
  "/shelter/returns": "shelter staff tool, reached from the shelter menu",
};

const siteMapHrefs = new Set(
  siteMapGroups.flatMap((group) => group.links.map((link) => link.to)),
);

describe("site navigation", () => {
  it("finds the router's routes", () => {
    expect(appSource).toContain("<Routes>");
    const paths = routerPaths(appSource);
    expect(paths.has("/marketplace")).toBe(true);
    expect(paths.has("/news")).toBe(true);
    expect(paths.has(siteMapPath)).toBe(false); // declared as path={siteMapPath}
  });

  it("lists every public page on the site map", () => {
    const missing = [...routerPaths(appSource)].filter(
      (path) => !siteMapHrefs.has(path) && !(path in notOnSiteMap),
    );
    expect(missing).toEqual([]);
  });

  it("keeps the header short and community first", () => {
    expect(headerItems.map((item) => item.label)).toEqual([
      "Shelters",
      "Marketplace",
      "Community",
      "Learn",
      "Partner with us",
    ]);
    const partner = headerItems.find(
      (item) => isHeaderGroup(item) && item.label === "Partner with us",
    );
    expect(
      partner && isHeaderGroup(partner)
        ? partner.links.map((link) => link.to)
        : [],
    ).toEqual(expect.arrayContaining(["/rave", "/lostpaws", "/hero-vendor"]));
  });

  it("puts the site map and the former header links in the footer", () => {
    const footerHrefs = footerColumns.flatMap((column) =>
      column.links.map((link) => link.to),
    );
    expect(footerColumns).toHaveLength(5);
    for (const href of [siteMapPath, "/store", "/news", "/directory"]) {
      expect(footerHrefs).toContain(href);
    }
    expect(new Set(footerHrefs).size).toBe(footerHrefs.length);
  });

  it("lists live pages outside the Planned group and Contact in the footer", () => {
    const planned = siteMapGroups.find((group) => group.id === "planned");
    const plannedHrefs = planned?.links.map((link) => link.to);
    expect(plannedHrefs).not.toContain("/sheltercard");
    expect(plannedHrefs).not.toContain("/contact");
    const footerHrefs = footerColumns.flatMap((column) =>
      column.links.map((link) => link.to),
    );
    expect(footerHrefs).toContain("/contact");
  });

  it("never repeats a page within a site map group", () => {
    for (const group of siteMapGroups) {
      const hrefs = group.links.map((link) => link.to);
      expect(new Set(hrefs).size, group.id).toBe(hrefs.length);
    }
  });

  it("shows account, business and admin groups only to those members", () => {
    const ids = (signedIn: boolean, roles: string[], adminQaEnabled = true) =>
      visibleSiteMapGroups({ signedIn, roles, adminQaEnabled }).map(
        (group) => group.id,
      );
    const visitor = ids(false, ["platform_admin"]);
    expect(visitor).not.toContain("account");
    expect(visitor).not.toContain("admin");
    expect(visitor).toContain("planned");

    expect(ids(true, ["guardian"])).toContain("account");
    expect(ids(true, ["guardian"])).not.toContain("admin");
    expect(ids(true, ["guardian"])).not.toContain("business-account");
    expect(ids(true, ["partner_admin"])).toContain("business-account");
    expect(ids(true, ["platform_admin"])).toContain("admin");
  });

  it("hides Admin QA when QA mode is off", () => {
    const admin = visibleSiteMapGroups({
      signedIn: true,
      roles: ["platform_admin"],
      adminQaEnabled: false,
    }).find((group) => group.id === "admin");
    expect(admin?.links.map((link) => link.to)).toEqual(["/administration"]);
  });
});
