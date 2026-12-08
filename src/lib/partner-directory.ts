import { useEffect, useState } from "react";
import { supabase } from "./supabase";

/** One row of `public_partner_directory`: published profiles only. */
export type DirectoryPartner = {
  organization_id: string;
  business_name: string;
  description: string | null;
  city: string | null;
  state: string | null;
  business_model: string;
  participation_state: string;
  /** Storage path in `organization-assets`; see `businessLogoUrl`. */
  logo_path: string | null;
};

export type DirectoryFilters = {
  category: string;
  city: string;
  state: string;
  mode: string;
  species: string;
};

export const directoryViews = ["tiles", "list", "table"] as const;
export type DirectoryView = (typeof directoryViews)[number];

export function directoryViewFromParam(value: string | null): DirectoryView {
  return directoryViews.includes(value as DirectoryView)
    ? (value as DirectoryView)
    : "tiles";
}

export const businessModelLabels: Record<string, string> = {
  physical: "Physical location",
  online: "Online",
  mobile: "Mobile",
  service_area: "Service area",
  national: "National",
};

export function businessModelLabel(value: string) {
  return businessModelLabels[value] ?? value.replaceAll("_", " ");
}

export function partnerPlace(partner: DirectoryPartner) {
  return [partner.city, partner.state].filter(Boolean).join(", ");
}

export async function loadDirectory(filters: DirectoryFilters) {
  if (!supabase) return { data: [] as DirectoryPartner[], failed: false };
  const { data, error } = await supabase.rpc("public_partner_directory", {
    p_category: filters.category.trim() || undefined,
    p_city: filters.city.trim() || undefined,
    p_state: filters.state.trim() || undefined,
    p_mode: filters.mode || undefined,
    p_species: filters.species.trim().toLowerCase() || undefined,
  });
  return {
    data: (data ?? []) as DirectoryPartner[],
    failed: Boolean(error),
  };
}

let publishedIds: Promise<Set<string>> | undefined;

/** Organizations with a published public profile, read once per page load.
 * Offer cards link the business name only when its profile can be opened. */
export function usePublishedPartnerIds() {
  const [ids, setIds] = useState<Set<string>>();
  useEffect(() => {
    let active = true;
    publishedIds ??= loadDirectory({
      category: "",
      city: "",
      state: "",
      mode: "",
      species: "",
    }).then(({ data, failed }) => {
      if (failed) publishedIds = undefined;
      return new Set(data.map((row) => row.organization_id));
    });
    void publishedIds.then((next) => active && setIds(next));
    return () => {
      active = false;
    };
  }, []);
  return ids;
}
