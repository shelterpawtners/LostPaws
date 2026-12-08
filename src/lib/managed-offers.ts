import type { Tables } from "../../supabase/types/database";
import { marketSides, type MarketSide } from "./business-catalog";
import { supabase } from "./supabase";

export type ManagedOfferVersion = Pick<
  Tables<"offer_versions">,
  "id" | "title" | "version_number" | "status" | "ends_at"
>;

export type ManagedOffer = Pick<
  Tables<"offers">,
  "id" | "title" | "status" | "image_path" | "current_version_id"
> & {
  side: MarketSide;
  versions: ManagedOfferVersion[];
};

export async function loadManagedOffers(
  organizationId: string,
): Promise<ManagedOffer[]> {
  if (!supabase) throw new Error("Offer connection unavailable");
  const { data, error } = await supabase
    .from("offers")
    .select(
      "id,title,status,image_path,current_version_id,market_side,versions:offer_versions!offer_versions_offer_id_fkey(id,title,version_number,status,ends_at),scopes:offer_version_scopes!offer_version_scopes_offer_side_fkey(scope_kind)",
    )
    .eq("organization_id", organizationId)
    .eq("classification", "partner_published")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.flatMap(({ market_side, scopes, ...offer }) => {
    const side = marketSides.find((side) => side === market_side);
    // Retired legacy rows have a side for history but no structured scope.
    if (!side || (offer.status === "expired" && !scopes.length)) {
      return [];
    }
    return [{ ...offer, side }];
  });
}

export function currentOfferVersion(offer: ManagedOffer) {
  return offer.versions.find(({ id }) => id === offer.current_version_id);
}
