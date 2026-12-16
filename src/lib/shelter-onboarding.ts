import type { BadgeTone } from "../design/ui/Badge";
import type { WelfareKind } from "./directory-listings";
import type { ShelterMatch } from "./shelter-lookup";

/** What shelter sign-up offers for one listed page, by its listing status.
 * Copy follows docs/data/SHELTER-PRELOAD-ROYAL-OAK.md: an unclaimed page is
 * never called joined, verified or participating. */
export type ListingState = {
  badge: string;
  tone: BadgeTone;
  /** The listing can be claimed now through the existing claim flow. */
  claimable: boolean;
  /** One plain sentence on what the person can do next. */
  next: string;
};

export function listingState(status: string): ListingState {
  if (status === "unclaimed")
    return {
      badge: "Ready to claim",
      tone: "info",
      claimable: true,
      next: "Claim it to manage this page.",
    };
  if (status === "claim_pending")
    return {
      badge: "Claim in review",
      tone: "warning",
      claimable: false,
      next: "Someone has already asked to manage this page.",
    };
  return {
    badge: "Managed",
    tone: "neutral",
    claimable: false,
    next: "Its team manages this page. Ask them to add you.",
  };
}

/** Lower case letters and digits only, like the Pawtner match check, so
 * "Maple St. Animal Shelter" and "maple st animal shelter" are one name. */
export function nameKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** The name to search for before registering. A trailing full stop or
 * other mark at either end would stop the directory search matching the
 * listed name, so it is left off; marks inside the name stay. */
export function sameNameQuery(name: string) {
  return name.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/** Listed pages whose name is the same as the one being registered. */
export function sameNameListings(name: string, listings: ShelterMatch[]) {
  const key = nameKey(name);
  if (!key) return [];
  return listings.filter((listing) => nameKey(listing.display_name) === key);
}

export type ShelterRegistration = {
  name: string;
  kind: WelfareKind;
  email: string;
  phone: string;
  website: string;
  instagram: string;
};

/** A typed website with a scheme, so "example.org" links correctly. */
export function websiteUrl(value: string) {
  const site = value.trim();
  if (!site) return null;
  return /^https?:\/\//i.test(site) ? site : `https://${site}`;
}

/** The organization row a self-serve shelter or rescue registration
 * inserts. Status stays `submitted` until the platform checks it. */
/**
 * Arguments for register_shelter_organization, which saves the organization
 * (status `submitted`) and the caller's owner membership in one transaction
 * (issue 252 P3).
 */
export function registrationArgs(form: ShelterRegistration) {
  const text = (value: string) => value.trim() || null;
  return {
    p_name: form.name.trim(),
    p_kind: form.kind,
    p_email: text(form.email),
    p_phone: text(form.phone),
    p_website: websiteUrl(form.website),
    p_instagram: text(form.instagram),
  };
}

/** The first problem that stops a registration, or "" when it can go. */
export function registrationProblem(form: ShelterRegistration) {
  if (!form.name.trim())
    return "Enter the public name of your shelter or rescue.";
  const email = form.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return "Check the contact email. It should look like name@example.org.";
  const website = form.website.trim();
  if (website && !/^(https?:\/\/)?[^\s/.]+\.[^\s]+$/i.test(website))
    return "Check the website. It should look like example.org.";
  return "";
}
