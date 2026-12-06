import type { Tables } from "../../supabase/types/database";
import { marketSides, type MarketSide } from "./business-catalog";
import { supabase } from "./supabase";

export type ManagedOfferVersion = Pick<
  Tables<"offer_versions">,
  "id" | "title" | "version_number" | "status" | "ends_at"
>;
type OfferRow = Pick<
  Tables<"offers">,
  | "id"
  | "title"
  | "status"
  | "classification"
  | "image_path"
  | "current_version_id"
> & {
  versions: ManagedOfferVersion[];
};
export type ManagedOffer = OfferRow & { side: MarketSide | null };

const offerColumns =
  "id,title,status,classification,image_path,current_version_id,versions:offer_versions!offer_versions_offer_id_fkey(id,title,version_number,status,ends_at)";

export async function loadManagedOffers(
  organizationId: string,
): Promise<ManagedOffer[]> {
  if (!supabase) throw new Error("Offer connection unavailable");
  const offers = supabase.from("offers");
  const result = await offers
    .select(`${offerColumns},market_side`)
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false });
  if (!result.error) {
    return (result.data as (OfferRow & { market_side: string | null })[]).map(
      (offer) => ({
        ...offer,
        side: marketSides.find((side) => side === offer.market_side) ?? null,
      }),
    );
  }
  if (!isOfferSideColumnMissing(result.error)) throw result.error;

  // R3 conversion bridge. Remove after offers.market_side is required.
  const transition = await offers
    .select(`${offerColumns},offer_market_sides(market_side)`)
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false });
  if (transition.error) throw transition.error;
  type Binding = { market_side: string };
  // PostgREST represents the unique foreign key as a to-one relationship.
  return (
    transition.data as (OfferRow & {
      offer_market_sides: Binding | Binding[] | null;
    })[]
  ).map((offer) => {
    const binding = Array.isArray(offer.offer_market_sides)
      ? offer.offer_market_sides[0]
      : offer.offer_market_sides;
    return {
      ...offer,
      side: marketSides.find((side) => side === binding?.market_side) ?? null,
    };
  });
}

export function isOfferSideColumnMissing(error: {
  code: string;
  message: string;
}) {
  return (
    ["42703", "PGRST204"].includes(error.code) &&
    /\bmarket_side\b/i.test(error.message)
  );
}

export function currentOfferVersion(offer: ManagedOffer) {
  return offer.versions.find(({ id }) => id === offer.current_version_id);
}

export function canConvertOffer(offer: ManagedOffer, now = Date.now()) {
  const version = currentOfferVersion(offer);
  return (
    !!version &&
    !offer.side &&
    offer.classification === "partner_published" &&
    offer.status !== "expired" &&
    !["expired", "archived", "hidden"].includes(version.status) &&
    (!version.ends_at || Date.parse(version.ends_at) > now)
  );
}
