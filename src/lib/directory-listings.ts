import type { Database } from "../../supabase/types/database";
import { supabase } from "./supabase";

/** One row of `public_directory_listings`. `organization_type_code` is not in
 * that read yet (PD-1 adds it). When it is present the page uses it as is;
 * until then `resolveListingKinds` asks `public_directory_listing` once per
 * row. Delete the bridge when PD-1 (issue 513) lands. */
export type DirectoryListingRow =
  Database["public"]["Functions"]["public_directory_listings"]["Returns"][number] & {
    organization_type_code?: string | null;
  };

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
    "This page was prepared by ShelterPawtners from information this organization publishes.",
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

const kindCache = new Map<string, WelfareKind | null>();

/** Which shelter or rescue code each row carries. Rows already carrying a code
 * need no call; the rest are read once from the single-listing read and
 * remembered. A failed read leaves that row out of the shelter and rescue view
 * rather than failing the page. */
export async function resolveListingKinds(
  rows: DirectoryListingRow[],
): Promise<Map<string, WelfareKind | null>> {
  const kinds = new Map<string, WelfareKind | null>();
  const pending: DirectoryListingRow[] = [];
  for (const row of rows) {
    if (row.organization_type_code !== undefined) {
      kinds.set(
        row.listing_id,
        welfareKindFromCode(row.organization_type_code),
      );
    } else if (kindCache.has(row.listing_id)) {
      kinds.set(row.listing_id, kindCache.get(row.listing_id) ?? null);
    } else {
      pending.push(row);
    }
  }
  const client = supabase;
  if (client && pending.length > 0) {
    await Promise.all(
      pending.map(async (row) => {
        let kind: WelfareKind | null = null;
        try {
          const { data, error } = await client.rpc("public_directory_listing", {
            p_listing_id: row.listing_id,
          });
          if (error) return;
          kind = welfareKindFromCode(data?.[0]?.organization_type_code);
          kindCache.set(row.listing_id, kind);
        } catch {
          return;
        }
        kinds.set(row.listing_id, kind);
      }),
    );
  }
  return kinds;
}

export const listingsLimit = 100;

export async function loadWelfareListings(filters: {
  q: string;
  city: string;
}): Promise<
  | { failed: true }
  | {
      failed: false;
      truncated: boolean;
      rows: (DirectoryListingRow & { kind: WelfareKind })[];
    }
> {
  const client = supabase;
  if (!client) return { failed: false, truncated: false, rows: [] };
  try {
    const { data, error } = await client.rpc("public_directory_listings", {
      p_query: filters.q.trim() || undefined,
      p_city: filters.city.trim() || undefined,
      p_limit: listingsLimit,
    });
    if (error) throw error;
    const all = (data ?? []) as DirectoryListingRow[];
    const kinds = await resolveListingKinds(all);
    const rows = all.flatMap((row) => {
      const kind = kinds.get(row.listing_id);
      return kind ? [{ ...row, kind }] : [];
    });
    return { failed: false, truncated: all.length >= listingsLimit, rows };
  } catch {
    return { failed: true };
  }
}
