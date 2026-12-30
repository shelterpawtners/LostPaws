import { appliedClaimLimits } from "../../lib/offer-claim-limits";
import { Link } from "react-router-dom";
import { Badge } from "../../design/ui";
import { GivesBackBadge } from "../giving/OfferGiveBack";
import { GuardianPrices } from "../OfferPrices";
import type { OfferPrice } from "../../lib/offer-price";
import { publicStructuredOfferPath } from "../../lib/marketplace-offers";
import {
  EDITION_TIME_ZONE,
  guardianKind,
  type BookOffer,
} from "../../lib/sheltercard-book";
import {
  benefitDescription,
  certifiedOnlyLabel,
  type PublicBenefit,
} from "../../lib/structured-offer";

const KIND_LABEL = {
  percent_off: "Percent off",
  amount_off: "Dollars off",
  buy_x_get_y: "Buy some, get some",
  free_item: "Free item",
} as const;

const END = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: EDITION_TIME_ZONE,
});

/** The Guardian (ShelterCARD) reward, worded as /marketplace words it. */
export function guardianReward(offer: BookOffer) {
  return benefitDescription(offer.certified_benefit as PublicBenefit | null);
}

/** The everyone-else reward, or who the offer is limited to. */
export function everyoneElseLine(offer: BookOffer) {
  if (offer.reward_form === "certified_only") return certifiedOnlyLabel;
  const reward = offer.standard_benefit
    ? benefitDescription(offer.standard_benefit as PublicBenefit)
    : "Not offered";
  return `Everyone else: ${reward}`;
}

export function endLine(offer: BookOffer) {
  if (offer.open_ended || !offer.ends_at) return "No end date";
  const at = new Date(offer.ends_at);
  return Number.isNaN(at.getTime()) ? "No end date" : `Ends ${END.format(at)}`;
}

export function limitLine(offer: BookOffer) {
  const one = (n: number, who: string) =>
    n === 1 ? `One per ${who}` : `Up to ${n} per ${who}`;
  const limits = appliedClaimLimits(offer, offer.market_side);
  if (limits.per_pet_limit) return one(limits.per_pet_limit, "pet");
  if (limits.per_guardian_limit)
    return one(limits.per_guardian_limit, "Guardian");
  return undefined;
}

export function OfferCoupon({
  offer,
  givesBack = false,
  price,
}: {
  offer: BookOffer;
  price?: OfferPrice;
  /** The offer has an active shelter donation pledge (issue 583). */
  givesBack?: boolean;
}) {
  const kind = guardianKind(offer);
  const reward = guardianReward(offer);
  const limit = limitLine(offer);
  return (
    <article
      className="scbCoupon"
      aria-label={`${offer.business_name}: ${reward}`}
    >
      <p className="scbCouponTop">
        <span className="scbCouponBiz">{offer.business_name}</span>
        {kind && <span className="scbMuted">{KIND_LABEL[kind]}</span>}
      </p>
      <h3 className="scbCouponReward">{reward}</h3>
      <p className="scbCouponTitle">{offer.title}</p>
      <p className="scbMuted">{everyoneElseLine(offer)}</p>
      <GuardianPrices price={price} offer={offer} />
      <p className="scbChips">
        <Badge tone="brand">ShelterCARD-only</Badge>
        {givesBack && <GivesBackBadge />}
        <Badge>{endLine(offer)}</Badge>
        {limit && <Badge>{limit}</Badge>}
      </p>
      <p className="scbCouponLinks">
        <Link
          className="scbCouponOpen"
          to={publicStructuredOfferPath(offer.offer_id)}
        >
          Open coupon
          <span className="scbSr">
            {" "}
            from {offer.business_name}: {reward}
          </span>
        </Link>
        <Link className="scbMuted" to="/marketplace">
          Also in the marketplace
        </Link>
      </p>
    </article>
  );
}
