/**
 * Community landing pages (issue 610 follow-up, owner ask 2026-12-17): one
 * template for every city or neighborhood program. Everything a page says about
 * a program, its shelter, offers, Pawtners and events comes from the database.
 * This file holds the only reference data that has no table yet (the city's own
 * resource links) and the pure helpers the page and its tests share.
 */
import { givingCommitmentsEnabled, pledgePayeeNote } from "./giveback";
import { shelterInitials } from "./sheltercard-card";

export type CityLink = {
  label: string;
  href: string;
  /** One line on what the city page holds. */
  summary: string;
  kind: "volunteer" | "events" | "shelter" | "adopt";
};

/**
 * What a community page needs before its program row exists (status
 * `planned`), plus the city's own resource links. Name, summary and area come
 * from `public_community_programs` once the program is switched on.
 */
export type CommunityReference = {
  slug: string;
  name: string;
  city: string;
  state: string;
  /** The public name of the city's own shelter, when it has one. Used only to
   * pick that shelter from the directory; the listing supplies what is shown. */
  shelterName?: string;
  /** Path of the community's ShelterCARD offer book, when it has one. */
  bookPath?: string;
  /** Path of the community's shelter resource page, when it has one. */
  shelterGuidePath?: string;
  /** Who runs the linked city services, e.g. "City of Royal Oak". */
  cityName?: string;
  cityLinks: CityLink[];
  /** Show "See it with Ruby", the demo card in this community's edition. */
  cardDemo?: boolean;
};

export const communityReferences: Record<string, CommunityReference> = {
  "royal-oak": {
    slug: "royal-oak",
    name: "Royal Oak Locals",
    city: "Royal Oak",
    state: "MI",
    shelterName: "Royal Oak Animal Shelter",
    bookPath: "/royal-oak/book",
    shelterGuidePath: "/royal-oak/animal-shelter",
    cityName: "City of Royal Oak",
    cardDemo: true,
    cityLinks: [
      {
        kind: "volunteer",
        label: "City volunteer opportunities",
        href: "https://romi.gov/702/Volunteer",
        summary:
          "Use the city’s listings to find service opportunities that fit your time and interests.",
      },
      {
        kind: "events",
        label: "City special events",
        href: "https://romi.gov/539/Special-Events",
        summary:
          "Check the city’s events page for dates and participation details.",
      },
    ],
  },
};

/** The canonical path of a community page. Royal Oak keeps its short URL. */
export function communityPath(slug: string) {
  return slug === "royal-oak"
    ? "/royal-oak"
    : `/communities/${encodeURIComponent(slug)}`;
}

/** A slug the database would accept (`community_programs.slug`). */
export function isCommunitySlug(value: string | undefined): value is string {
  return Boolean(value && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value));
}

/** The fields of a `public_directory_listings` row the page uses. */
export type ShelterListing = {
  listing_id: string;
  display_name: string;
  city: string | null;
  state_province: string | null;
  listing_status: string;
  is_participating: boolean | null;
  organization_id: string | null;
  organization_type_code: string | null;
};

/**
 * The shelter a community card features: the named city shelter when the
 * directory has it, otherwise a shelter that has joined, otherwise the first
 * shelter listed in that city. Rescues are never picked: the card names the
 * community's shelter.
 */
export function pickCommunityShelter(
  rows: readonly ShelterListing[],
  community: { city: string; shelterName?: string },
): ShelterListing | null {
  const norm = (value: string | null | undefined) =>
    (value ?? "").trim().toLowerCase();
  const inCity = rows.filter(
    (row) =>
      row.organization_type_code === "shelter" &&
      norm(row.city) === norm(community.city) &&
      !["merged", "suppressed"].includes(row.listing_status),
  );
  if (community.shelterName) {
    const named = inCity.find(
      (row) => norm(row.display_name) === norm(community.shelterName),
    );
    if (named) return named;
  }
  return inCity.find((row) => row.is_participating) ?? inCity[0] ?? null;
}

/** A listing that has not joined: the page shows the CB15 neutral notice and
 * never calls the shelter a supporter, sponsor or Pawtner. */
export function shelterHasJoined(listing: ShelterListing | null) {
  return Boolean(listing?.is_participating && listing.organization_id);
}

export type CommunityCardModel = {
  community: string;
  city: string;
  state: string;
  shelterName: string | null;
  shelterInitials: string;
  shelterLogoSrc?: string;
  shelterJoined: boolean;
  offerCount: number | null;
  /** null while give-back is off or still loading: the card says it is coming. */
  givesBackCount: number | null;
};

export function communityCardModel(input: {
  name: string;
  city: string;
  state: string;
  shelter: ShelterListing | null;
  shelterLogoSrc?: string;
  offerCount: number | null;
  givesBackCount: number | null;
}): CommunityCardModel {
  const joined = shelterHasJoined(input.shelter);
  return {
    community: input.name,
    city: input.city,
    state: input.state,
    shelterName: input.shelter?.display_name ?? null,
    shelterInitials: shelterInitials(input.shelter?.display_name),
    // A logo shows only for a shelter that has joined and supplied one.
    shelterLogoSrc: joined ? input.shelterLogoSrc || undefined : undefined,
    shelterJoined: joined,
    offerCount: input.offerCount,
    givesBackCount: input.givesBackCount,
  };
}

/** "3 local offers", "1 local offer", "No local offers yet". */
export function offerCountLabel(count: number) {
  if (count === 0) return "No local offers yet";
  return `${count} local ${count === 1 ? "offer" : "offers"}`;
}

/** Escape a value for a PostgREST `ilike` pattern. */
export function ilikeContains(value: string) {
  return `%${value.replace(/[\\%_,()*]/g, (c) => `\\${c}`)}%`;
}

export type CommunityEventRow = {
  id: string;
  starts_at: string | null;
  ends_at: string | null;
  service_area: string | null;
  is_online: boolean;
};

/** Upcoming events in this city, soonest first; events with no date go last. */
export function upcomingCommunityEvents<T extends CommunityEventRow>(
  rows: readonly T[],
  city: string,
  now = Date.now(),
  limit = 6,
): T[] {
  const needle = city.trim().toLowerCase();
  return rows
    .filter((row) => (row.service_area ?? "").toLowerCase().includes(needle))
    .filter((row) => {
      const end = row.ends_at ?? row.starts_at;
      return !end || Date.parse(end) >= now;
    })
    .sort((a, b) => {
      if (!a.starts_at) return b.starts_at ? 1 : 0;
      if (!b.starts_at) return -1;
      return Date.parse(a.starts_at) - Date.parse(b.starts_at);
    })
    .slice(0, limit);
}

/** How ShelterPawtners works in a community. Each line describes something the
 * platform does today or names it as coming; no outcome figures (Content
 * standards: no unsupported statistics). */
export function howWeHelp(city: string) {
  return [
    {
      title: `${city} businesses reward adoption`,
      body: `Participating businesses publish ShelterCARD offers with a Certified Shelter Pet reward. Once the shelter or rescue confirms an adoption, that pet’s Guardian gets more than the everyday deal.`,
    },
    {
      title: "The support lasts past adoption day",
      body: "ShelterCARD keeps the pet’s profile and its offers together, so food, grooming, training and care can cost less for years, not only on the first visit. Each offer follows the business’s own terms.",
    },
    {
      title: "The shelter stays in the story",
      body: `The shelter confirms the adoption, and that record stays with the pet. ${
        givingCommitmentsEnabled
          ? `Each time an offer is used, the business also pledges a gift to a shelter. It goes to the shelter on the pet’s ShelterCARD, or to one the business or the Guardian picks when the card has none. ${pledgePayeeNote}`
          : "Businesses will also be able to pledge a gift to a named local shelter each time their offer is used. Donations are coming soon."
      }`,
    },
  ];
}

/** Why the model depends on community. Plain reasoning, no figures. */
export function whyCommunity(city: string) {
  return [
    "Shelter pets go home as fast as people decide to adopt. Cost is part of that decision: the adoption fee first, then food, vet visits, grooming and training for years after. When local businesses offer something only adopters get, choosing the shelter becomes the practical choice as well as the kind one.",
    `Care is local. The groomer, trainer, vet and pet store a family uses are usually a short drive from home. When ${city} businesses take part, a new Guardian gets support they will actually use, from people they will see again, and that helps an adoption last.`,
    "Our aim is more adoptions from local shelters, homes that fit, and adoptions that last. We will publish results once we can measure them, not before.",
  ];
}

/** The Marketplace showing only businesses with an address in that city. */
export function cityMarketplacePath(city: string, state: string) {
  return "/marketplace?" + new URLSearchParams({ city, state, channel: "all" });
}
