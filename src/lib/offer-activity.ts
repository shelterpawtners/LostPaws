/**
 * Claims and uses per offer for a Pawtner's home (W-075). Reads only what the
 * offer_claims row policy already lets an offer manager see; demo rows stay
 * hidden. A claim is a Guardian saving the offer; a use is a claim the
 * business confirmed at the counter.
 */
import { supabase } from "./supabase";

export type OfferClaimRow = {
  offer_id: string;
  status: string;
  is_demo: boolean;
};
export type OfferActivity = { claims: number; uses: number };

const counted = new Set(["claimed", "reserved", "utilized"]);

export function summarizeOfferClaims(
  rows: OfferClaimRow[],
): Map<string, OfferActivity> {
  const out = new Map<string, OfferActivity>();
  for (const row of rows) {
    if (row.is_demo || !counted.has(row.status)) continue;
    const entry = out.get(row.offer_id) ?? { claims: 0, uses: 0 };
    entry.claims += 1;
    if (row.status === "utilized") entry.uses += 1;
    out.set(row.offer_id, entry);
  }
  return out;
}

export async function loadOfferClaimRows(
  offerIds: string[],
): Promise<OfferClaimRow[]> {
  if (!supabase) throw new Error("Offer connection unavailable");
  if (!offerIds.length) return [];
  const { data, error } = await supabase
    .from("offer_claims")
    .select("offer_id,status,is_demo")
    .in("offer_id", offerIds)
    .eq("is_demo", false);
  if (error) throw error;
  return data ?? [];
}
