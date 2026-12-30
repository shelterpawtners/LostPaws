/**
 * Sort and filter choices for offer lists (issue 607). Everything here reads
 * fields the lists already load; nothing is stored and nothing is totalled.
 */
import type { PublicStructuredOffer } from "./marketplace-offers";
import type { SaverClaim } from "./saver-home";
import { benefitKind, compareBenefits } from "./sheltercard-book";
import { isInStore } from "./shop-address";

export const marketSortLabels = {
  ending: "Ending first",
  newest: "Newest",
  value: "Biggest reward, as set by the business",
  title: "Title A–Z",
  titleDesc: "Title Z–A",
  provider: "Provider A–Z",
  providerDesc: "Provider Z–A",
} as const;
export type MarketSort = keyof typeof marketSortLabels;

export const rewardLabels = {
  any: "Any reward",
  percent_off: "Percent off",
  amount_off: "Money off",
  buy_x_get_y: "Buy and get",
  free_item: "Free item",
} as const;
export type RewardFilter = keyof typeof rewardLabels;

export const placeLabels = {
  any: "Anywhere",
  in_store: "In store or in person",
  online: "Online",
} as const;
export type PlaceFilter = keyof typeof placeLabels;

export function matchesOfferFilters(
  offer: PublicStructuredOffer,
  reward: RewardFilter,
  place: PlaceFilter,
) {
  return (
    (reward === "any" ||
      benefitKind(offer.standard_benefit) === reward ||
      benefitKind(offer.certified_benefit) === reward) &&
    (place === "any" ||
      (place === "online"
        ? !!offer.applicability?.includes("online")
        : isInStore(offer.applicability)))
  );
}

const timestamp = (value: string | null, fallback: number) =>
  value ? Date.parse(value) : fallback;

/** `certified` ranks the value sort by the Guardian reward, not the standard. */
export function sortOffers(
  offers: PublicStructuredOffer[],
  sort: MarketSort,
  certified = false,
) {
  const stated = (offer: PublicStructuredOffer) =>
    certified
      ? offer.certified_benefit
      : (offer.standard_benefit ?? offer.certified_benefit);
  const ending = (a: PublicStructuredOffer, b: PublicStructuredOffer) => {
    const first = timestamp(a.ends_at, Infinity);
    const second = timestamp(b.ends_at, Infinity);
    return first === second ? 0 : first - second;
  };
  const compare: Record<
    MarketSort,
    (a: PublicStructuredOffer, b: PublicStructuredOffer) => number
  > = {
    ending,
    newest: (a, b) =>
      timestamp(b.published_at, 0) - timestamp(a.published_at, 0),
    value: (a, b) => compareBenefits(stated(a), stated(b)) || ending(a, b),
    title: (a, b) => a.title.localeCompare(b.title),
    titleDesc: (a, b) => b.title.localeCompare(a.title),
    provider: (a, b) => a.business_name.localeCompare(b.business_name),
    providerDesc: (a, b) => b.business_name.localeCompare(a.business_name),
  };
  return [...offers].sort(compare[sort]);
}

export const claimSortLabels = {
  default: "Suggested order",
  title: "Offer A–Z",
  titleDesc: "Offer Z–A",
  business: "Business A–Z",
  businessDesc: "Business Z–A",
} as const;
export type ClaimSort = keyof typeof claimSortLabels;

/** "default" keeps the list's own order (soonest end, or most recent use). */
export function sortClaims(claims: SaverClaim[], sort: ClaimSort) {
  if (sort === "default") return claims;
  const name = (claim: SaverClaim) =>
    (sort.startsWith("title") ? claim.offer_title : claim.business_name) ?? "";
  const direction = sort.endsWith("Desc") ? -1 : 1;
  return [...claims].sort((a, b) => direction * name(a).localeCompare(name(b)));
}
