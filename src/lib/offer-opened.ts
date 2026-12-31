import { useEffect } from "react";
import { supabase } from "./supabase";

/**
 * Notes when a signed-in member opens an offer (member, offer and time only). It never delays or breaks the page.
 */
export function useRecordOfferOpen(
  offerId: string | undefined,
  userId: string | undefined,
) {
  useEffect(() => {
    if (!offerId || !userId || !supabase) return;
    void Promise.resolve(
      supabase.rpc("record_offer_open", { p_offer_id: offerId }),
    ).catch(() => {});
  }, [offerId, userId]);
}
