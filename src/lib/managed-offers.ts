import type { Tables } from "../../supabase/types/database";
import { marketSides, type MarketSide } from "./business-catalog";
import type { PublicStructuredOffer } from "./marketplace-offers";
import { supabase } from "./supabase";

export type ManagedOfferVersion = Pick<
  Tables<"offer_versions">,
  "id" | "title" | "version_number" | "status" | "ends_at"
> &
  Partial<
    Pick<
      Tables<"offer_versions">,
      "per_user_limit" | "per_pet_limit" | "availability_limit"
    >
  > & { reward_form?: string | null };

export type ManagedOffer = Pick<
  Tables<"offers">,
  "id" | "title" | "status" | "image_path" | "current_version_id"
> & {
  side: MarketSide;
  /** Claims left on a live offer with a total limit. */
  remaining_quantity?: number | null;
  versions: ManagedOfferVersion[];
};

export async function loadManagedOffers(
  organizationId: string,
): Promise<ManagedOffer[]> {
  if (!supabase) throw new Error("Offer connection unavailable");
  const { data, error } = await supabase
    .from("offers")
    .select(
      "id,title,status,image_path,current_version_id,market_side,versions:offer_versions!offer_versions_offer_id_fkey(id,title,version_number,status,ends_at,per_user_limit,per_pet_limit,availability_limit),scopes:offer_version_scopes!offer_version_scopes_offer_side_fkey(scope_kind)",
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

/**
 * The managed list also says who each offer is for and how many are left.
 * The count is published only for live offers, so the list still loads when
 * that read fails; it just shows no count.
 */
export async function loadManagedOffersWithTerms(
  organizationId: string,
): Promise<ManagedOffer[]> {
  const offers = await loadManagedOffers(organizationId);
  if (!supabase || !offers.length) return offers;
  const policies = await supabase
    .from("offer_version_benefit_policies")
    .select("offer_version_id,reward_form")
    .eq("organization_id", organizationId);
  if (policies.error) throw policies.error;
  const rewards = new Map(
    (policies.data ?? []).map((row) => [row.offer_version_id, row.reward_form]),
  );
  const limited = offers.some(
    (offer) =>
      offer.status === "active" &&
      currentOfferVersion(offer)?.availability_limit != null,
  );
  const published = limited
    ? await supabase.rpc("public_structured_offers", {
        p_organization_id: organizationId,
      })
    : undefined;
  const left = new Map(
    ((published?.data ?? []) as PublicStructuredOffer[]).map((row) => [
      row.offer_id,
      row.remaining_quantity,
    ]),
  );
  return offers.map((offer) => ({
    ...offer,
    remaining_quantity: left.get(offer.id),
    versions: offer.versions.map((version) => ({
      ...version,
      reward_form: rewards.get(version.id),
    })),
  }));
}

export function currentOfferVersion(offer: ManagedOffer) {
  return offer.versions.find(({ id }) => id === offer.current_version_id);
}
