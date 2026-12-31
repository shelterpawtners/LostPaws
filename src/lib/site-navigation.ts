/**
 * One source for the site's navigation: the header, the footer and the
 * `/sitemap` page all read these lists, so a page added here shows up in
 * every place it belongs (issue 551, owner pick "A. Community first").
 *
 * Header: the community-first links stay one click away; RAVE Shelter,
 * LostPaws and the Hero Vendor program sit inside "Partner with us".
 * Footer: five columns that hold most public pages.
 * Site map: every public page, grouped by who it serves. The Admin group is
 * shown only to the ShelterPawtners team, and pages still being prepared sit
 * in a labelled Planned group until their copy is approved (issue 507).
 */

import { accountRegistrationPath } from "../domain";
import { businessCatalogPath } from "./business-catalog";
import { structuredOfferPath } from "./structured-offer";

export type NavLinkItem = {
  label: string;
  to: string;
  /** Rendered as a plain anchor: the page is a static file, not a route. */
  external?: boolean;
};

export type HeaderGroup = {
  label: string;
  /** Sub-heading shown before `links` items from this index onwards. */
  divider?: { label: string; before: number };
  links: NavLinkItem[];
};

export type HeaderItem = NavLinkItem | HeaderGroup;

export function isHeaderGroup(item: HeaderItem): item is HeaderGroup {
  return "links" in item;
}

const petDirectoryLink: NavLinkItem = { label: "Pet directory", to: "/pets" };

const directOffersLink: NavLinkItem = {
  label: "Direct offers",
  to: "/business/direct-offers",
};

export const headerItems: HeaderItem[] = [
  { label: "Shelters", to: "/shelters" },
  { label: "Marketplace", to: "/marketplace" },
  {
    label: "Community",
    links: [
      { label: "Events", to: "/events" },
      { label: "News", to: "/news" },
      { label: "Royal Oak Locals", to: "/royal-oak" },
      { label: "Seven Star Shelters", to: "/sevenstars" },
      { label: "Directory", to: "/directory" },
    ],
  },
  { label: "Learn", to: "/learn" },
  {
    label: "Partner with us",
    divider: { label: "RAVE Shelter", before: 2 },
    links: [
      {
        label: "Shelters and rescues",
        to: "/participate/shelters-and-rescues",
      },
      { label: "Pet businesses", to: "/participate/pet-businesses" },
      { label: "RAVE Shelter mission", to: "/rave" },
      { label: "LostPaws", to: "/lostpaws" },
      { label: "Hero Pawtner program", to: "/hero-vendor" },
      { label: "All ways to participate", to: "/participate" },
    ],
  },
];

/** Puts the pet directory beside the business directory once it is open. */
export function withPetDirectory(links: NavLinkItem[], open?: boolean) {
  const at = links.findIndex((link) => link.to === "/directory");
  if (!open || at < 0) return links;
  return [...links.slice(0, at), petDirectoryLink, ...links.slice(at)];
}

/** Paths that mark a header group as current (aliases included). */
export function headerGroupPaths(group: HeaderGroup): string[] {
  const paths = group.links.map((link) => link.to);
  if (paths.includes("/hero-vendor")) paths.push("/hero-vendors");
  if (paths.includes("/royal-oak")) paths.push("/royal-oak/animal-shelter");
  return paths;
}

export function pathIsWithin(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

export type FooterColumn = { heading: string; links: NavLinkItem[] };

export const siteMapPath = "/sitemap";

export const footerColumns: FooterColumn[] = [
  {
    heading: "Guardians",
    links: [
      { label: "Marketplace", to: "/marketplace" },
      { label: "Find a shelter", to: "/shelters" },
      { label: "ShelterCARD profile", to: "/passport" },
      { label: "Savings explorer", to: "/learn/savings-explorer" },
      {
        label: "Adoption savings calculator",
        to: "/learn/adoption-savings",
      },
      { label: "Pet guardians", to: accountRegistrationPath("guardian") },
    ],
  },
  {
    heading: "Community",
    links: [
      { label: "Events", to: "/events" },
      { label: "News", to: "/news" },
      { label: "Royal Oak Locals", to: "/royal-oak" },
      { label: "Royal Oak offer book", to: "/royal-oak/book" },
      { label: "Seven Star Shelters", to: "/sevenstars" },
      { label: "Directory", to: "/directory" },
      { label: "Swag", to: "/store" },
    ],
  },
  {
    heading: "Shelters and partners",
    links: [
      { label: "Ways to participate", to: "/participate" },
      { label: "Shelters & rescues", to: accountRegistrationPath("shelter") },
      { label: "Pet business partners", to: accountRegistrationPath("petbiz") },
      {
        label: "RAVE Shelter Pawtners",
        to: accountRegistrationPath("rave_vendor"),
      },
      { label: "RAVE Shelter mission", to: "/rave" },
      { label: "LostPaws", to: "/lostpaws" },
      { label: "Hero Pawtner program", to: "/hero-vendor" },
    ],
  },
  {
    heading: "Help",
    links: [
      { label: "Learn how it works", to: "/learn" },
      { label: "FAQ", to: "/faq" },
      { label: "Help & support", to: "/support" },
      { label: "Contact", to: "/contact" },
      { label: "Accessibility", to: "/accessibility" },
      {
        label: "General questions",
        to: "mailto:contact@shelterpawtners.com",
        external: true,
      },
      {
        label: "Adoption support",
        to: "mailto:adoptions@shelterpawtners.com",
        external: true,
      },
      {
        label: "Pet businesses and Pawtners",
        to: "mailto:petbiz@shelterpawtners.com",
        external: true,
      },
    ],
  },
  {
    heading: "About and legal",
    links: [
      { label: "About ShelterPawtners", to: "/about" },
      { label: "How it works", to: "/how-it-works" },
      { label: "Connected Ecosystem", to: "/ecosystem" },
      { label: "Site map", to: siteMapPath },
      { label: "Privacy policy", to: "/privacy", external: true },
      { label: "Terms of service", to: "/terms" },
      { label: "Data deletion", to: "/data-deletion" },
    ],
  },
];

export type SiteMapAudience = "everyone" | "signedIn" | "business" | "admin";

export type SiteMapGroup = {
  id: string;
  heading: string;
  intro: string;
  audience: SiteMapAudience;
  planned?: boolean;
  links: NavLinkItem[];
};

export const siteMapGroups: SiteMapGroup[] = [
  {
    id: "start",
    heading: "Start here",
    intro: "What ShelterPawtners is and how to join.",
    audience: "everyone",
    links: [
      { label: "Home", to: "/" },
      { label: "How ShelterPawtners works", to: "/how-it-works" },
      { label: "About ShelterPawtners", to: "/about" },
      { label: "Connected Ecosystem", to: "/ecosystem" },
      { label: "Ways to participate", to: "/participate" },
      { label: "Create your account", to: "/register" },
      { label: "Sign in", to: "/login" },
    ],
  },
  {
    id: "guardians",
    heading: "Pet guardians",
    intro: "Savings, offers and your pet’s profile after adoption.",
    audience: "everyone",
    links: [
      { label: "For guardians", to: "/participate/guardians" },
      { label: "Marketplace", to: "/marketplace" },
      { label: "ShelterCARD", to: "/sheltercard" },
      { label: "ShelterCARD profile", to: "/passport" },
      { label: "Savings explorer", to: "/learn/savings-explorer" },
      {
        label: "Adoption savings calculator",
        to: "/learn/adoption-savings",
      },
      {
        label: "Join as a pet guardian",
        to: accountRegistrationPath("guardian"),
      },
    ],
  },
  {
    id: "shelters",
    heading: "Shelters and rescues",
    intro: "Find a shelter near you, or bring your organization on board.",
    audience: "everyone",
    links: [
      { label: "Michigan shelters and rescues", to: "/shelters" },
      {
        label: "For shelters and rescues",
        to: "/participate/shelters-and-rescues",
      },
      {
        label: "For animal welfare networks",
        to: "/participate/animal-welfare-networks",
      },
      { label: "Seven Star Shelters", to: "/sevenstars" },
      {
        label: "Register a shelter or rescue",
        to: accountRegistrationPath("shelter"),
      },
    ],
  },
  {
    id: "businesses",
    heading: "Businesses and vendors",
    intro: "Offer adopter benefits and support local shelters.",
    audience: "everyone",
    links: [
      { label: "For pet businesses", to: "/participate/pet-businesses" },
      { label: "For other businesses", to: "/participate/human-businesses" },
      {
        label: "For veterinary practices",
        to: "/participate/veterinary-practices",
      },
      {
        label: "For retailers and sponsors",
        to: "/participate/retailers-and-sponsors",
      },
      {
        label: "For technology providers",
        to: "/participate/technology-providers",
      },
      { label: "Pet businesses and community partners", to: "/partners" },
      { label: "Partner directory", to: "/directory" },
      { label: "RAVE Shelter mission", to: "/rave" },
      { label: "LostPaws", to: "/lostpaws" },
      { label: "Hero Pawtner program", to: "/hero-vendor" },
      {
        label: "Register a business",
        to: accountRegistrationPath("petbiz"),
      },
      {
        label: "Register as a RAVE Shelter Pawtner",
        to: accountRegistrationPath("rave_vendor"),
      },
    ],
  },
  {
    id: "community",
    heading: "Community",
    intro: "Events, news and local programs.",
    audience: "everyone",
    links: [
      { label: "Events", to: "/events" },
      { label: "News", to: "/news" },
      { label: "Royal Oak Locals", to: "/royal-oak" },
      { label: "Royal Oak offer book", to: "/royal-oak/book" },
      { label: "Royal Oak Animal Shelter", to: "/royal-oak/animal-shelter" },
      // Shown only while the pet directory is open.
      petDirectoryLink,
      {
        label: "For volunteers and community",
        to: "/participate/volunteers-and-community",
      },
      { label: "Swag", to: "/store" },
    ],
  },
  {
    id: "help",
    heading: "Learn and help",
    intro: "Guides, answers and ways to reach us.",
    audience: "everyone",
    links: [
      { label: "Learn how it works", to: "/learn" },
      { label: "Frequently asked questions", to: "/faq" },
      { label: "Help and support", to: "/support" },
      { label: "Contact us", to: "/contact" },
      { label: "Accessibility statement", to: "/accessibility" },
    ],
  },
  {
    id: "legal",
    heading: "Legal",
    intro: "Policies that apply to everyone.",
    audience: "everyone",
    links: [
      { label: "Privacy policy", to: "/privacy", external: true },
      { label: "Terms of service", to: "/terms" },
      { label: "Data deletion", to: "/data-deletion" },
    ],
  },
  {
    id: "account",
    heading: "Your account",
    intro: "Pages for signed-in members.",
    audience: "signedIn",
    links: [{ label: "My dashboard", to: "/dashboard" }],
  },
  {
    id: "business-account",
    heading: "Your business",
    intro: "Tools for business team members.",
    audience: "business",
    links: [
      { label: "Business profile", to: "/business" },
      { label: "Business catalog", to: businessCatalogPath },
      { label: "Offer builder", to: structuredOfferPath },
      { label: "Redeem an offer", to: "/redeem" },
      { label: "Business reports", to: "/business/reports" },
      // Shown only while direct offers are open.
      directOffersLink,
    ],
  },
  {
    id: "admin",
    heading: "Admin",
    intro: "Shown only to the ShelterPawtners team.",
    audience: "admin",
    links: [
      { label: "Administration", to: "/administration" },
      { label: "Admin QA", to: "/admin-qa" },
    ],
  },
  {
    id: "planned",
    heading: "Planned",
    intro:
      "These pages describe features and information still being prepared. None of these features are live yet.",
    audience: "everyone",
    planned: true,
    links: [
      { label: "Digital Shelter Report Card", to: "/shelter-report-card" },
      { label: "Lost and found alerts", to: "/lost-and-found" },
      { label: "Care provider network", to: "/care-network" },
      { label: "Impact reporting", to: "/impact" },
      { label: "Giving", to: "/give" },
      { label: "Press and media", to: "/press" },
    ],
  },
];

const businessRoles = new Set(["partner_member", "partner_admin"]);

/** Groups this visitor may see. Hiding a link is a convenience only; each
 * page still enforces its own access. */
export function visibleSiteMapGroups({
  signedIn,
  roles,
  adminQaEnabled,
  petDirectoryOpen = false,
  directOffersOpen = false,
}: {
  signedIn: boolean;
  roles: string[];
  adminQaEnabled: boolean;
  petDirectoryOpen?: boolean;
  directOffersOpen?: boolean;
}): SiteMapGroup[] {
  const isAdmin = signedIn && roles.includes("platform_admin");
  const isBusiness = signedIn && roles.some((role) => businessRoles.has(role));
  return siteMapGroups
    .filter((group) => {
      if (group.audience === "signedIn") return signedIn;
      if (group.audience === "business") return isBusiness;
      if (group.audience === "admin") return isAdmin;
      return true;
    })
    .map((group) => ({
      ...group,
      links: group.links.filter(
        (link) =>
          (petDirectoryOpen || link !== petDirectoryLink) &&
          (directOffersOpen || link !== directOffersLink),
      ),
    }))
    .map((group) =>
      group.id === "admin" && !adminQaEnabled
        ? {
            ...group,
            links: group.links.filter((link) => link.to !== "/admin-qa"),
          }
        : group,
    );
}
