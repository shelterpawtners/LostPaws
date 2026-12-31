/**
 * The live offers in the Royal Oak Offer Rewards Book, the only edition so far.
 * Shared by the book and the ShelterCARD pet page.
 */
import { useEffect, useState } from "react";
import type { PublicStructuredOffer } from "../../lib/marketplace-offers";
import { fetchCommunityOffers } from "../../lib/community-offers";
import { supabase } from "../../lib/supabase";

export type Offers =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; offers: PublicStructuredOffer[] };

export function useRoyalOakOffers(attempt = 0): Offers {
  const [result, setResult] = useState<Offers>({ state: "loading" });
  useEffect(() => {
    let current = true;
    setResult({ state: "loading" });
    void (async () => {
      try {
        if (!supabase) throw new Error("Offer connection unavailable");
        const program = await supabase.rpc("public_community_programs", {
          p_slug: "royal-oak",
        });
        if (program.error) throw program.error;
        const offers = await fetchCommunityOffers({
          city: "Royal Oak",
          state: "MI",
          programId: program.data?.[0]?.program_id,
          marketSide: "pets",
        });
        if (current)
          setResult({
            state: "ready",
            offers,
          });
      } catch {
        if (current) setResult({ state: "error" });
      }
    })();
    return () => {
      current = false;
    };
  }, [attempt]);
  return result;
}
