/**
 * The ShelterCARD offers a pet's card is for, on both layers of the pet page
 * (issue 610 P1b). The same live offers and order as the Offer Rewards Book; the
 * first few here, the rest in the book. If they can't be read the section
 * points to the book, so the adoption check above never waits on offers.
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { rankOffers } from "../../lib/sheltercard-book";
import { useGivingBackOfferIds } from "../giving/OfferGiveBack";
import { OfferCoupon } from "../sheltercard-book/OfferCoupon";
import { useRoyalOakOffers } from "../sheltercard-book/useRoyalOakOffers";
import "../sheltercard-book/sheltercard-book.css";
import { useOfferPrices } from "../../lib/offer-price";

const SHOWN = 3;

export function CardOffers({
  title,
  species,
  book,
}: {
  title: string;
  species?: string;
  book: { to: string; label: string };
}) {
  const result = useRoyalOakOffers();
  const offers = useMemo(
    () =>
      result.state === "ready"
        ? rankOffers(result.offers, species).slice(0, SHOWN)
        : [],
    [result, species],
  );
  const givingIds = useGivingBackOfferIds(
    useMemo(() => offers.map((o) => o.offer_id), [offers]),
  );
  const prices = useOfferPrices(offers.map((o) => o.offer_id));
  return (
    <section
      className="scPage__offers"
      aria-labelledby="sc-offers-title"
      aria-busy={result.state === "loading"}
    >
      <h2 id="sc-offers-title">{title}</h2>
      {result.state === "loading" ? (
        <p>Loading current offers…</p>
      ) : offers.length ? (
        <>
          <p>
            From participating Royal Oak businesses. Each offer follows the
            business’s own terms.
          </p>
          <ul className="scbCoupons">
            {offers.map((offer) => (
              <li key={offer.offer_id}>
                <OfferCoupon
                  offer={offer}
                  givesBack={givingIds.has(offer.offer_id)}
                  price={prices.get(offer.offer_id)}
                />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>
          {result.state === "error"
            ? "Offers didn’t load here. The adoption check is not affected."
            : "No ShelterCARD offers are live in Royal Oak yet. New ones appear here as businesses publish them."}
        </p>
      )}
      <Link to={book.to}>
        {offers.length ? book.label : "Open the Offer Rewards Book"}
      </Link>
    </section>
  );
}
