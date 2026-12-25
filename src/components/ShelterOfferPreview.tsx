import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "../design/ui";
import { benefitDescription } from "../lib/offer-benefits";
import type { PublicStructuredOffer } from "../lib/marketplace-offers";
import { certifiedOnlyLabel } from "../lib/structured-offer";
import { supabase } from "../lib/supabase";
import "./shelter-offer-preview.css";

/** Three current offers a shelter can show its adopters (W-019). */
export function ShelterOfferPreview() {
  const [offers, setOffers] = useState<PublicStructuredOffer[] | null>();

  useEffect(() => {
    if (!supabase) {
      setOffers(null);
      return;
    }
    let current = true;
    void Promise.resolve(
      supabase.rpc("public_structured_offers", {
        p_organization_id: null,
        p_market_side: null,
      }),
    ).then(
      ({ data, error }) =>
        current &&
        setOffers(
          error
            ? null
            : (data ?? [])
                .filter(
                  (offer: PublicStructuredOffer) => offer.certified_benefit,
                )
                .slice(0, 3),
        ),
      () => current && setOffers(null),
    );
    return () => {
      current = false;
    };
  }, []);

  return (
    <Card
      as="section"
      aria-labelledby="shelter-offers-title"
      className="shelterOffers"
    >
      <h3 id="shelter-offers-title">Offers your adopters can use</h3>
      {offers === undefined && <p role="status">Loading current offers…</p>}
      {offers === null && <p>We couldn’t load current offers.</p>}
      {offers && offers.length === 0 && (
        <p>
          No ShelterCARD offers are published yet. Invite a local business to
          add one.
        </p>
      )}
      {offers && offers.length > 0 && (
        <ul role="list">
          {offers.map((offer) => (
            <li key={offer.offer_id}>
              <Link to={`/offers/structured/${offer.offer_id}`}>
                {offer.title}
              </Link>
              <span>{offer.business_name}</span>
              <span>
                {offer.reward_form === "certified_only"
                  ? certifiedOnlyLabel
                  : "Certified Shelter Pets"}
                : {benefitDescription(offer.certified_benefit) ?? "See offer"}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link className="textButton" to="/marketplace?audience=certified">
        See all ShelterCARD offers
      </Link>
    </Card>
  );
}
