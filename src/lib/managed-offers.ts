import type { Database, Tables } from "../../supabase/types/database";
import { marketSides, type MarketSide } from "./business-catalog";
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
  /** Codes given out, offers used and uses left, when they could be read. */
  counts?: { claimed: number; redeemed: number; remaining: number | null };
  versions: ManagedOfferVersion[];
};

type OfferCounts =
  Database["public"]["Functions"]["business_offer_counts"]["Returns"];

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
 * The managed list also says who each offer is for and how often it was
 * claimed and used. The list still loads when the counts cannot be read.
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
  const counted = offers.some((offer) => offer.status !== "draft")
    ? await supabase.rpc("business_offer_counts", {
        p_organization_id: organizationId,
      })
    : undefined;
  const counts = new Map(
    ((counted?.data ?? []) as OfferCounts).map((row) => [
      row.offer_id,
      {
        claimed: row.claimed_count,
        redeemed: row.redeemed_count,
        remaining: row.remaining_count,
      },
    ]),
  );
  return offers.map((offer) => ({
    ...offer,
    counts: counts.get(offer.id),
    versions: offer.versions.map((version) => ({
      ...version,
      reward_form: rewards.get(version.id),
    })),
  }));
}

export function currentOfferVersion(offer: ManagedOffer) {
  return offer.versions.find(({ id }) => id === offer.current_version_id);
}
