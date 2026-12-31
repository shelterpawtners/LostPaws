import type { PublicStructuredOffer } from "./marketplace-offers";
import { supabase } from "./supabase";

/**
 * The live offers of a community: businesses with a confirmed address in the
 * city, plus businesses taking part in its program when there is one.
 */
export async function fetchCommunityOffers({
  city,
  state,
  programId,
  marketSide,
}: {
  city: string;
  state: string;
  programId?: string | null;
  marketSide?: "pets" | "people";
}): Promise<PublicStructuredOffer[]> {
  if (!supabase) return [];
  const [local, program] = await Promise.all([
    supabase.rpc("public_city_offer_ids", { p_city: city, p_state: state }),
    programId
      ? supabase.rpc("public_structured_offers", {
          p_community_id: programId,
          p_market_side: marketSide,
        })
      : Promise.resolve(null),
  ]);
  if (local.error) throw local.error;
  if (program?.error) throw program.error;
  const offers = (program?.data ?? []) as PublicStructuredOffer[];
  const listed = new Set(offers.map((offer) => offer.offer_id));
  const missing = new Set(
    (local.data ?? [])
      .map((row: { offer_id: string }) => row.offer_id)
      .filter((id: string) => !listed.has(id)),
  );
  if (!missing.size) return offers;
  const all = await supabase.rpc("public_structured_offers", {
    p_market_side: marketSide,
  });
  if (all.error) throw all.error;
  return [
    ...offers,
    ...((all.data ?? []) as PublicStructuredOffer[]).filter((offer) =>
      missing.has(offer.offer_id),
    ),
  ];
}
