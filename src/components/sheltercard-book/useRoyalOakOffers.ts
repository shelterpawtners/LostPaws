/**
 * The live offers in the Royal Oak Offer Rewards Book, the only edition so far.
 * Shared by the book and the ShelterCARD pet page.
 */
import { useEffect, useState } from "react";
import type { PublicStructuredOffer } from "../../lib/marketplace-offers";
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
        const programId = program.data?.[0]?.program_id;
        // Until the program is switched on there is nothing to list: open the
        // book with its empty booklet, not a connection error.
        if (!programId) {
          if (current) setResult({ state: "ready", offers: [] });
          return;
        }
        const { data, error } = await supabase.rpc("public_structured_offers", {
          p_community_id: programId,
          p_market_side: "pets",
        });
        if (error) throw error;
        if (current)
          setResult({
            state: "ready",
            offers: (data ?? []) as PublicStructuredOffer[],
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
