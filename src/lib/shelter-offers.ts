/**
 * Offers shelter staff use on the ShelterCARD of a pet in their care (issue
 * 607 S5). The database decides; these helpers only word its answers.
 */
import type { BadgeTone } from "../design/ui";

export const shelterClaimState: Record<string, [string, BadgeTone]> = {
  claimed: ["Code ready", "info"],
  redeemed: ["Used", "success"],
  reversed: ["Reversed", "warning"],
  disputed: ["Being checked", "warning"],
  cancelled: ["Closed", "neutral"],
  expired: ["Expired", "neutral"],
};

/** Why an offer cannot be claimed for this pet now, or "" when it can. */
export function offerBlocked(offer: {
  claimable: boolean;
  reason: string;
  limit_reached: string | null;
}): string {
  if (offer.claimable) return "";
  if (offer.limit_reached === "per_pet")
    return "This pet has used this offer as often as it allows.";
  if (offer.limit_reached === "availability")
    return "Every one of these offers has been used.";
  if (offer.limit_reached === "pledge_budget")
    return "Paused: its shelter pledge budget for the month is used up.";
  if (offer.reason === "card_not_active")
    return "This pet’s ShelterCARD is not active.";
  return "This offer can’t be used for this pet.";
}

export function shelterClaimError(
  error: { code?: string; hint?: string } | null,
): string {
  if (error?.code === "42501")
    return "Only active staff of a verified shelter or rescue can use offers.";
  switch (error?.hint) {
    case "per_pet":
    case "availability":
    case "pledge_budget":
      return offerBlocked({
        claimable: false,
        reason: "",
        limit_reached: error.hint,
      });
    case "card_not_active":
      return offerBlocked({
        claimable: false,
        reason: "card_not_active",
        limit_reached: null,
      });
    case "preview_changed":
      return "This offer just changed. Check it below, then get the code.";
    case "adopted":
    case "withdrawn":
      return "This pet is no longer in your shelter’s care.";
  }
  if (error?.code === "23514")
    return "This offer can’t be used now. It may have ended.";
  return "We couldn’t get the code. Check your connection and try again.";
}
