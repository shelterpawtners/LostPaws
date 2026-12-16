import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../supabase/types/database";

export type EventAudience = "pet" | "human" | "both";

export type EventParticipantRole =
  "attending" | "vending" | "hosting" | "for_hire";

export type PublicEvent = {
  id: string;
  organization_id: string | null;
  audience: EventAudience;
  category: string;
  title: string;
  summary: string;
  details: string | null;
  service_area: string | null;
  is_online: boolean;
  starts_at: string | null;
  ends_at: string | null;
  status: string;
  published_at: string | null;
  image_path: string | null;
};

export type EventWithSource = PublicEvent &
  Pick<
    Database["public"]["Tables"]["events"]["Row"],
    | "source_kind"
    | "directory_listing_id"
    | "source_url"
    | "source_observed_at"
    | "is_demo"
  >;

export type EventOrganizer = Pick<
  Database["public"]["Functions"]["public_directory_listing"]["Returns"][number],
  "listing_id" | "display_name"
>;

export const eventWithSourceColumns =
  "id,organization_id,audience,category,title,summary,details,service_area,is_online,starts_at,ends_at,status,published_at,image_path,source_kind,directory_listing_id,source_url,source_observed_at,is_demo";

export async function loadPublicEventOrganizers(
  client: SupabaseClient,
  events: EventWithSource[],
) {
  const now = Date.now();
  // Platform admins can read unpublished and hidden imports through RLS.
  const published = events.filter(
    (event) =>
      event.source_kind === "public_source" &&
      event.directory_listing_id !== null &&
      event.status === "active" &&
      event.published_at &&
      !event.is_demo &&
      (!event.ends_at || Date.parse(event.ends_at) > now),
  );
  const listingIds = new Set(
    published.flatMap((event) =>
      event.directory_listing_id ? [event.directory_listing_id] : [],
    ),
  );

  const organizers = new Map<string, EventOrganizer>();
  await Promise.all(
    Array.from(listingIds, async (id) => {
      const { data, error } = await client.rpc("public_directory_listing", {
        p_listing_id: id,
      });
      const listing = (data as EventOrganizer[] | null)?.[0];
      if (!error && listing) organizers.set(id, listing);
    }),
  );
  const byEvent = new Map<string, EventOrganizer>();
  for (const event of published) {
    const organizer = organizers.get(event.directory_listing_id!);
    if (organizer) byEvent.set(event.id, organizer);
  }
  return byEvent;
}

/** Audience filter as offered in the UI. */
export type EventAudienceFilter = "all" | EventAudience;

export const eventAudienceLabels: Record<EventAudience, string> = {
  pet: "Pet event",
  human: "Human event",
  both: "Everyone",
};

/** Suggested categories. Free text in the database, so this is guidance only. */
export const petEventCategories = [
  "Adoption Event",
  "Rescue Fundraiser",
  "Pet Expo",
  "Vaccine/Wellness Clinic",
  "Training Event",
  "Pet-Friendly Community Event",
];

export const humanEventCategories = [
  "Music Festival",
  "Concert / Headlining Show",
  "Art / Maker Market",
  "Vendor Market",
  "Community Event",
  "Conference / Expo",
];

export function eventCategoryLabel(category: string) {
  return category === "Vendor Market" ? "Pawtner Market" : category;
}

export const eventParticipantRoleLabels: Record<EventParticipantRole, string> =
  {
    attending: "Attending",
    vending: "Selling",
    hosting: "Hosting",
    for_hire: "Available for hire",
  };

/**
 * Which audience values a filter should match.
 *
 * "both" events belong in every view, the same way a "shared" marketplace
 * offer appears under Pet and RAVE alike.
 */
export function audiencesFor(filter: EventAudienceFilter): EventAudience[] {
  if (filter === "all") return ["pet", "human", "both"];
  if (filter === "both") return ["both"];
  return [filter, "both"];
}

export function formatEventWhen(
  startsAt: string | null,
  endsAt: string | null,
): string {
  if (!startsAt) return "Date to be announced";
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return "Date to be announced";
  const dayFormat: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  };
  const startDay = start.toLocaleDateString(undefined, dayFormat);
  if (!endsAt) return startDay;
  const end = new Date(endsAt);
  if (Number.isNaN(end.getTime())) return startDay;
  // Events are stored as UTC instants. Compare their persisted calendar days,
  // not a visitor's local calendar, so a one-day event near midnight does not
  // turn into a two-day range for users east of UTC.
  const sameDay = startsAt.slice(0, 10) === endsAt.slice(0, 10);
  if (sameDay) return startDay;
  return `${startDay} — ${end.toLocaleDateString(undefined, dayFormat)}`;
}

export function formatEventWhere(
  isOnline: boolean,
  serviceArea: string | null,
): string {
  if (isOnline) return serviceArea ? `Online · ${serviceArea}` : "Online";
  return serviceArea?.trim() ? serviceArea : "Location to be announced";
}
