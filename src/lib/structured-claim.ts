import type { Json } from "../../supabase/types/database";

// Held R3 contract from #366. Use the generated RPC type once it lands.
export type ClaimStructuredArgs = {
  p_offer_id: string;
  p_pet_id: string | null;
  p_item_id: string | null;
  p_expected_offer_version_id: string;
  p_expected_tier: "standard" | "certified";
};

export type StructuredClaim = {
  claim_id: string;
  redeem_code: string;
  expires_at: string | null;
  tier_applied: "standard" | "certified";
  offer_version_id?: string;
  offer_ends_at?: string | null;
  offer_open_ended?: boolean;
  pet_id?: string | null;
  pet_name?: string | null;
  pet_photo_path?: string | null;
  benefit: Json;
};

export function structuredClaimError(message: string, hint?: string) {
  if (hint === "pet_required")
    return "Choose the pet you want to use this offer for.";
  if (hint === "pet_ineligible")
    return "That pet can’t be used for this offer. Choose another linked pet.";
  if (hint === "pledge_budget")
    return "This offer is paused: its shelter pledge budget for the month is used up.";
  if (hint === "certified_only")
    return "Choose an eligible pet with a verified shelter adoption.";
  if (/per-pet claim limit/i.test(message))
    return "This pet has reached the claim limit for this offer.";
  if (/claim limit/i.test(message))
    return "You’ve reached the claim limit for this offer.";
  if (hint === "availability" || /inventory/i.test(message))
    return "Every one of these offers has been used.";
  if (/guardianship/i.test(message))
    return "That pet is no longer available to claim with.";
  if (/not claimable|ended|expired/i.test(message))
    return "This offer can no longer be claimed. It may have ended.";
  return "We couldn’t get your code. Please try again.";
}

export function showClaimCodeError(code?: string) {
  if (code === "42501")
    return "This claim is on another account, so its code can’t be shown here.";
  return "We couldn’t show your code. Please try again.";
}

export function reissueClaimError(hint?: string) {
  if (hint === "claim_closed")
    return "This claim is no longer open. It may have been used or expired.";
  return "We couldn’t get a new code. Your old code may still work. Please try again.";
}
