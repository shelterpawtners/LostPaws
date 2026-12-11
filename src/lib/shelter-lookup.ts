import {
  loadWelfareListings,
  welfareKindFromCode,
  welfareKindLabel,
  type DirectoryListingRow,
  type WelfareKind,
} from "./directory-listings";
import { supabase } from "./supabase";

/** A shelter or rescue the directory already knows, as a form can use it.
 * Every value comes from the public directory read, so it is information the
 * organization publishes; nothing private is looked up. */
export type ShelterContact = {
  listingId: string;
  name: string;
  kind: WelfareKind | null;
  city: string | null;
  stateProvince: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
};

export type ShelterMatch = DirectoryListingRow & { kind: WelfareKind };

/** Fewest characters before a search runs, so one letter does not list
 * every shelter. */
export const shelterSearchMinLength = 2;
/** Matches shown at once; the rest are reached by typing more. */
export const shelterSearchShown = 8;

const blank = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** "Royal Oak, MI" from whatever parts the listing has. */
export function shelterPlace(
  city: string | null | undefined,
  stateProvince: string | null | undefined,
) {
  return [blank(city), blank(stateProvince)].filter(Boolean).join(", ");
}

/** The words a person reads for one match, such as
 * "Royal Oak Animal Shelter, Shelter in Royal Oak, MI". */
export function shelterMatchLabel(match: ShelterMatch) {
  const place = shelterPlace(match.city, match.state_province);
  return `${match.display_name}, ${welfareKindLabel[match.kind]}${place ? ` in ${place}` : ""}`;
}

/** Shelters and rescues whose name contains the query. A failed read
 * returns `failed` so the form can say so and stay usable by hand. */
export async function searchShelters(
  query: string,
): Promise<{ failed: boolean; matches: ShelterMatch[]; more: boolean }> {
  const q = query.trim();
  if (q.length < shelterSearchMinLength)
    return { failed: false, matches: [], more: false };
  const result = await loadWelfareListings({ q, city: "" });
  if (result.failed) return { failed: true, matches: [], more: false };
  return {
    failed: false,
    matches: result.rows.slice(0, shelterSearchShown),
    more: result.rows.length > shelterSearchShown || result.truncated,
  };
}

/** The single-listing read carries the public email, which the search read
 * does not. When it fails, the search row's own phone and website still
 * fill the form. */
export async function loadShelterContact(
  match: ShelterMatch,
): Promise<ShelterContact> {
  const fromRow: ShelterContact = {
    listingId: match.listing_id,
    name: match.display_name,
    kind: match.kind,
    city: blank(match.city),
    stateProvince: blank(match.state_province),
    email: null,
    phone: blank(match.public_phone),
    website: blank(match.website_url),
  };
  const client = supabase;
  if (!client) return fromRow;
  try {
    const { data, error } = await client.rpc("public_directory_listing", {
      p_listing_id: match.listing_id,
    });
    const row = data?.[0];
    if (error || !row) return fromRow;
    return {
      listingId: row.listing_id,
      name: row.display_name,
      kind: welfareKindFromCode(row.organization_type_code) ?? match.kind,
      city: blank(row.city),
      stateProvince: blank(row.state_province),
      email: blank(row.public_email),
      phone: blank(row.public_phone) ?? fromRow.phone,
      website: blank(row.website_url) ?? fromRow.website,
    };
  } catch {
    return fromRow;
  }
}

/** Which details the listing filled, for the line under the search. */
export function filledFieldNames(contact: ShelterContact) {
  return [
    contact.email && "email",
    contact.phone && "phone",
    contact.website && "website",
  ].filter((name): name is string => Boolean(name));
}

export function filledSummary(contact: ShelterContact) {
  const names = filledFieldNames(contact);
  const list =
    names.length > 1
      ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
      : names[0];
  return list
    ? `Filled in the name, ${list} that ${contact.name} lists publicly. Change anything that looks out of date.`
    : `Filled in the name. ${contact.name} lists no public email, phone or website, so add what you have.`;
}
