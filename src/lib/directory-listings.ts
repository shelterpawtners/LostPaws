import type { Database } from "../../supabase/types/database";
import { supabase } from "./supabase";

/** One row of `public_directory_listings`: the listing, its shelter or rescue
 * code and the match totals (PD-4, issue 513). */
export type DirectoryListingRow =
  Database["public"]["Functions"]["public_directory_listings"]["Returns"][number];

export const welfareKinds = ["shelter", "rescue"] as const;
export type WelfareKind = (typeof welfareKinds)[number];
export type WelfareFilter = "all" | WelfareKind;

export const welfareKindLabel: Record<WelfareKind, string> = {
  shelter: "Shelter",
  rescue: "Rescue",
};
export const welfareKindPlural: Record<WelfareKind, string> = {
  shelter: "Shelters",
  rescue: "Rescues",
};

export function welfareKindFromCode(
  code: string | null | undefined,
): WelfareKind | null {
  return (welfareKinds as readonly string[]).includes(code ?? "")
    ? (code as WelfareKind)
    : null;
}

export function welfareFilterFromParam(value: string | null): WelfareFilter {
  return value === "shelter" || value === "rescue" ? value : "all";
}

/** Copy for a listing nobody has claimed. Never says or implies the
 * organization has joined (docs/data/SHELTER-PRELOAD-ROYAL-OAK.md). */
export const listingCopy = {
  sourceBadge: "Unregistered · Listed from public sources",
  claimLabel: "Claim this page",
  claimPending: "A claim on this page is being reviewed",
  notice:
    "This page was prepared by ShelterPawtners from public sources, such as the state shelter list or the organization's own site.",
  notClaimed:
    "It is unregistered and ready to be claimed by the organization's admin team or the people who run it.",
  claimedBadge: "Managed listing",
  participatingBadge: "Participating",
  removal: "Something wrong or want this page removed?",
} as const;

/** Words an unclaimed or pending page must never use for the organization. */
export const bannedUnclaimedWords =
  /\b(partner|partners|member|members|joined|participating|certified|verified|approved|endorsed)\b/i;

export const isClaimable = (status: string) => status === "unclaimed";
export const isUnclaimedState = (status: string) =>
  status === "unclaimed" || status === "claim_pending";

/** Listings per "show more" step; the read allows up to 100. Sixty fills
 * whole rows of two, three or four tiles. */
export const welfarePageSize = 60;

export type WelfarePage =
  | { failed: true }
  | {
      failed: false;
      rows: (DirectoryListingRow & { kind: WelfareKind })[];
      /** Matches for the current type filter, across every page. */
      total: number;
      /** Matches of each type, ignoring the type filter. */
      counts: Record<WelfareKind, number>;
    };

/** One page of shelters and rescues, filtered and counted by the database. */
export async function loadWelfareListings(filters: {
  q: string;
  city: string;
  kind?: WelfareFilter;
  offset?: number;
  limit?: number;
}): Promise<WelfarePage> {
  const empty = { shelter: 0, rescue: 0 };
  const client = supabase;
  if (!client) return { failed: false, rows: [], total: 0, counts: empty };
  const kind = filters.kind ?? "all";
  try {
    const { data, error } = await client.rpc("public_directory_listings", {
      p_query: filters.q.trim() || undefined,
      p_city: filters.city.trim() || undefined,
      p_organization_types: kind === "all" ? [...welfareKinds] : [kind],
      p_offset: filters.offset ?? 0,
      p_limit: filters.limit ?? welfarePageSize,
    });
    if (error) throw error;
    const all = (data ?? []) as DirectoryListingRow[];
    const rows = all.flatMap((row) => {
      const rowKind = welfareKindFromCode(row.organization_type_code);
      return rowKind ? [{ ...row, kind: rowKind }] : [];
    });
    const first = all[0];
    return {
      failed: false,
      rows,
      total: Number(first?.total_count ?? 0),
      counts: first
        ? {
            shelter: Number(first.shelter_count),
            rescue: Number(first.rescue_count),
          }
        : empty,
    };
  } catch {
    return { failed: true };
  }
}

/** One item of `public_directory_listing_profile` (LP-1, issue 543). */
export type ListingProfileItem =
  Database["public"]["Functions"]["public_directory_listing_profile"]["Returns"][number];

export const profileSections = ["adopt", "help", "follow"] as const;
export type ProfileSectionCode = (typeof profileSections)[number];

export const profileSectionHeading: Record<ProfileSectionCode, string> = {
  adopt: "How to adopt",
  help: "Ways to help",
  follow: "Follow along",
};

/** The page owns every label, so imported text never names a field. */
export const profileItemLabel: Record<string, string> = {
  hours: "Hours",
  appointment: "Visits",
  fee: "Adoption fee",
  includes: "What's included",
  requirements: "Who can adopt",
  apply: "Apply to adopt",
  pets: "See adoptable pets",
  donate: "Donate",
  wishlist: "Wish list",
  volunteer: "Volunteer",
  foster: "Foster",
  pantry: "Pet food pantry",
  business: "For local businesses",
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  youtube: "YouTube",
};

export type ProfileSection = {
  code: ProfileSectionCode;
  heading: string;
  items: ListingProfileItem[];
  sources: { url: string; checkedAt: string }[];
};

/** Group the read into the three sections, in page order, dropping empty
 * sections, unknown kinds and unsafe links. Each section lists its distinct
 * sources with the latest date each was checked. */
export function groupListingProfile(
  rows: ListingProfileItem[],
): ProfileSection[] {
  const https = (value: string | null | undefined) =>
    Boolean(value && /^https:\/\//i.test(value));
  return profileSections.flatMap((code) => {
    const items = rows
      .filter(
        (row) =>
          row.section_code === code &&
          profileItemLabel[row.item_kind] !== undefined &&
          https(row.source_url),
      )
      .map((row) => ({ ...row, url: https(row.url) ? row.url : null }))
      .filter((row) => row.text_value || row.url)
      .sort((a, b) => a.sort_order - b.sort_order);
    if (items.length === 0) return [];
    const checked = new Map<string, string>();
    for (const item of items) {
      const seen = checked.get(item.source_url);
      if (!seen || seen < item.checked_at)
        checked.set(item.source_url, item.checked_at);
    }
    return [
      {
        code,
        heading: profileSectionHeading[code],
        items: items as ListingProfileItem[],
        sources: [...checked].map(([url, checkedAt]) => ({ url, checkedAt })),
      },
    ];
  });
}
