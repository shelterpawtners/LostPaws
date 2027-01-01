/**
 * Per-route document titles.
 *
 * The app is a single-page app with one static <title> in index.html, so every
 * route reported the same "ShelterPawtners" title in the browser tab, in
 * bookmarks, and to anything that reads a title when a link is shared.
 */

import { findParticipationPage } from "./participation-pages";

const SUFFIX = "ShelterPawtners";

const exactTitles: Record<string, string> = {
  "/": "ShelterPawtners — Care, savings, and community for shelter pets",
  "/rave": "RAVE Shelter — Rewarding Adoption with Vendor Exclusives",
  "/lostpaws": "LostPaws — a RAVE Shelter initiative for Lost Lands",
  "/sevenstars": "Seven Star Shelters — Spread shelter love",
  "/marketplace": "Shelter Saver Marketplace",
  "/store": "Swag",
  "/learn": "Learn how it works",
  "/learn/savings-explorer": "Savings explorer",
  "/learn/adoption-savings": "Adoption savings calculator",
  "/faq": "Frequently asked questions",
  "/hero-vendor": "RAVE Shelter Hero Pawtner program",
  "/passport": "ShelterCARD profile",
  "/partners": "Pet businesses and community partners",
  "/shelters": "Michigan shelters and rescues",
  "/about": "About ShelterPawtners",
  "/ecosystem": "Connected Ecosystem",
  "/terms": "Terms of service",
  "/data-deletion": "Data deletion instructions",
  "/register": "Create your account",
  "/participate": "Ways to participate",
  "/login": "Sign in",
  "/forgot-password": "Reset your password",
  "/reset-password": "Choose a new password",
  "/account/password": "Change your password",
  "/account/two-step": "Two-step sign-in",
  "/directory": "Partner directory",
  "/pets": "Pets",
  "/support": "Help and support",
  "/shelter-report-card": "Digital Shelter Report Card (planned)",
  "/sheltercard": "ShelterCARD",
  "/how-it-works": "How ShelterPawtners works",
  "/impact": "Impact reporting (planned)",
  "/lost-and-found": "LostPaws lost and found (planned)",
  "/care-network": "Care provider network (planned)",
  "/press": "Press and media",
  "/accessibility": "Accessibility statement",
  "/give": "Giving (planned)",
  "/contact": "Contact us",
  "/sitemap": "Site map",
  "/events": "Events",
  "/news": "News",
  "/royal-oak": "Royal Oak Locals",
  "/royal-oak/animal-shelter": "Royal Oak Animal Shelter",
  "/dashboard": "My dashboard",
  "/business/catalog": "Business catalog",
  "/business/reports": "Business reports",
  "/business/direct-offers": "Direct offers",
  "/shelter/dashboard": "Shelter dashboard",
  "/shelter/adoptions": "Shelter pets",
  "/shelter/returns": "Returns and rehoming",
  "/partner/offers": "Structured offer builder",
  "/administration": "Administration",
  "/guardianship/invite": "Guardianship invitation",
  "/adopted/invite": "Your shelter's invitation",
  "/adopted/stop-email": "Stop adoption emails",
};

export function titleForPath(pathname: string, contentTitle?: string): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  const exact = exactTitles[path];
  if (exact) return exact.includes(SUFFIX) ? exact : `${exact} | ${SUFFIX}`;

  if (contentTitle) return `${contentTitle} | ${SUFFIX}`;

  if (path.startsWith("/offers/")) return `Offer details | ${SUFFIX}`;
  if (path.startsWith("/store/")) return `Product details | ${SUFFIX}`;
  if (path.startsWith("/participate/")) {
    const audience = findParticipationPage(
      path.slice("/participate/".length),
    )?.audience;
    if (audience) return `${audience} | ${SUFFIX}`;
  }
  if (path.startsWith("/events/")) return `Event details | ${SUFFIX}`;
  if (path.startsWith("/communities/")) return `Community | ${SUFFIX}`;
  if (path.startsWith("/news/")) return `News post | ${SUFFIX}`;
  if (path.startsWith("/partners/")) return `Partner profile | ${SUFFIX}`;
  if (path.startsWith("/learn/")) return `Learn | ${SUFFIX}`;

  return SUFFIX;
}
