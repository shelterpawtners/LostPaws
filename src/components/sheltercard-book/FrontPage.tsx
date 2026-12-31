import { Link } from "react-router-dom";
import { Badge } from "../../design/ui";
import { givingCommitmentsEnabled, pledgeTagline } from "../../lib/giveback";
import { publicStructuredOfferPath } from "../../lib/marketplace-offers";
import { mediaPublicUrl } from "../../lib/offer-media";
import type { BookOffer, BookSlots } from "../../lib/sheltercard-book";
import {
  endLine,
  everyoneElseLine,
  guardianReward,
  limitLine,
} from "./OfferCoupon";

const BRIEFS = 3;

/** The newspaper front page: Featured lead, Sponsored boxes, briefs, news. */
export function FrontPage({
  slots,
  edition,
  newcomers,
  offersTo,
}: {
  slots: BookSlots<BookOffer>;
  edition: string;
  newcomers: string[];
  offersTo: string;
}) {
  const { booklet, featured, sponsored } = slots;
  const shown = new Set(
    [featured, ...sponsored].filter(Boolean).map((o) => o!.offer_id),
  );
  const briefs = booklet.filter((o) => !shown.has(o.offer_id)).slice(0, BRIEFS);
  return (
    <div className="scbFront">
      <div className="scbMasthead">
        <p className="scbMastMeta">
          <span>{edition}</span>
          <span>Free for Guardians</span>
        </p>
        <h2 className="scbMastTitle">The Offer Rewards Book</h2>
        <p className="scbMastTag">
          Exclusive Shelter Pet Discounts &amp; Donations!{" "}
          <span className="scbMuted">{pledgeTagline}</span>
        </p>
        <p className="scbMuted scbSmall">
          Offers from participating Royal Oak businesses, each subject to its
          own terms and availability.
        </p>
      </div>

      {featured ? (
        <FeaturedStory offer={featured} />
      ) : (
        <p className="scbEmpty">
          No ShelterCARD offers are live right now. New offers appear here as
          soon as a business publishes them.
        </p>
      )}

      {sponsored.map((offer) => (
        <SponsoredBox key={offer.offer_id} offer={offer} />
      ))}

      {briefs.length > 0 && (
        <section className="scbBriefs" aria-labelledby="scb-briefs">
          <h3 id="scb-briefs" className="scbSubTitle">
            Also in this month’s book
          </h3>
          <ul>
            {briefs.map((offer) => (
              <li key={offer.offer_id}>
                <Link to={publicStructuredOfferPath(offer.offer_id)}>
                  <strong>{guardianReward(offer)}</strong>
                  <span className="scbMuted"> · {offer.business_name}</span>
                </Link>
                <span className="scbMuted scbSmall">{endLine(offer)}</span>
              </li>
            ))}
          </ul>
          <p>
            <Link to={offersTo}>
              All {booklet.length} {booklet.length === 1 ? "offer" : "offers"}
            </Link>
          </p>
        </section>
      )}

      {newcomers.length > 0 && (
        <section aria-labelledby="scb-new">
          <h3 id="scb-new" className="scbSubTitle">
            New Pawtners this month
          </h3>
          <p>{listNames(newcomers)} published a first offer this month.</p>
        </section>
      )}

      <section className="scbGive" aria-labelledby="scb-give">
        <h3 id="scb-give" className="scbSubTitle">
          {givingCommitmentsEnabled
            ? "Every offer gives back"
            : "Donations are coming soon"}
        </h3>
        <p>
          {givingCommitmentsEnabled
            ? "Each time an offer is used, the business pledges a gift to a shelter or rescue. We show a gift as received only when the shelter confirms it."
            : "Soon Pawtners can choose to support a local shelter or rescue that has agreed to take part. We will show only what the shelter confirms it received."}
        </p>
      </section>
    </div>
  );
}

function listNames(names: string[]) {
  return names.length < 3
    ? names.join(" and ")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function FeaturedStory({ offer }: { offer: BookOffer }) {
  const image = mediaPublicUrl(offer.image_path);
  const limit = limitLine(offer);
  return (
    <article className="scbFeatured" aria-labelledby="scb-featured">
      <p className="scbSlotLabel">
        <Badge tone="brand">Featured</Badge>
        <span className="scbMuted scbSmall">
          Biggest Guardian reward this month, as set by the business
        </span>
      </p>
      <h3 id="scb-featured" className="scbLead">
        {guardianReward(offer)} for shelter pet Guardians
      </h3>
      {image && <img className="scbLeadImage" src={image} alt="" />}
      <p>
        <strong>{offer.business_name}</strong> · {offer.title}.{" "}
        {everyoneElseLine(offer)}. {endLine(offer)}.{limit ? ` ${limit}.` : ""}{" "}
        ShelterCARD-only offer.
      </p>
      <p>
        <Link
          className="scbReadMore"
          to={publicStructuredOfferPath(offer.offer_id)}
        >
          Read the offer
          <span className="scbSr"> from {offer.business_name}</span>
        </Link>
      </p>
    </article>
  );
}

function SponsoredBox({ offer }: { offer: BookOffer }) {
  return (
    <aside
      className="scbSponsored"
      aria-labelledby={`scb-sponsored-${offer.offer_id}`}
    >
      <p className="scbSlotLabel">
        <Badge tone="warning">Sponsored</Badge>
        <span className="scbMuted scbSmall">Paid placement</span>
      </p>
      <h3 id={`scb-sponsored-${offer.offer_id}`} className="scbSubTitle">
        {guardianReward(offer)}: {offer.title}
      </h3>
      <p>
        <strong>{offer.business_name}</strong> · {everyoneElseLine(offer)}.{" "}
        {endLine(offer)}.
      </p>
      <p className="scbMuted scbSmall">
        {offer.business_name} paid for this spot. Paying does not change the
        reward, the order of offers, or Featured.
      </p>
      <p>
        <Link to={publicStructuredOfferPath(offer.offer_id)}>
          See the offer
          <span className="scbSr"> from {offer.business_name}</span>
        </Link>
      </p>
    </aside>
  );
}
