import {
  deal,
  minimumPledgeMinor,
  platformFeeMinor,
  priceText,
  type Deal,
  type OfferPrice,
} from "../lib/offer-price";
import { pledgePayeeNote } from "../lib/giveback";
import type { PublicBenefit } from "../lib/structured-offer";
import "./offer-prices.css";

type Benefits = {
  standard_benefit?: unknown;
  certified_benefit?: unknown;
  reward_form?: string | null;
};

function tiers(price: number, offer: Benefits) {
  return {
    shelter: deal(price, offer.certified_benefit as PublicBenefit | null),
    others:
      offer.reward_form === "certified_only"
        ? null
        : deal(price, offer.standard_benefit as PublicBenefit | null),
  };
}

const forMany = (value: Deal) =>
  value.quantity > 1 ? ` for ${value.quantity}` : "";

/** What a Guardian can expect to pay, shelter pet price first. */
export function GuardianPrices({
  price,
  offer,
}: {
  price?: OfferPrice;
  offer: Benefits;
}) {
  if (!price) return null;
  const { shelter, others } = tiers(price.price, offer);
  const basis = shelter ?? others;
  if (!basis) return null;
  return (
    <div className="offerPrices">
      {shelter && (
        <p className="offerPricesShelter">
          Shelter pet price: <strong>{priceText(shelter.pays)}</strong>
          {forMany(shelter)}
        </p>
      )}
      {others && (
        <p>
          Everyone else: {priceText(others.pays)}
          {forMany(others)}
        </p>
      )}
      <p>
        {price.example ? "Example purchase, standard price" : "Standard price"}:{" "}
        {priceText(basis.standard)}
        {forMany(basis)}
      </p>
    </div>
  );
}

function TierMoney({
  heading,
  value,
  pledge,
  example,
}: {
  heading: string;
  value: Deal;
  pledge: number;
  example: boolean;
}) {
  const keeps = value.pays - pledge - platformFeeMinor;
  const rows: [string, string][] = [
    [
      example ? "Standard price (example)" : "Standard price",
      priceText(value.standard) + forMany(value),
    ],
    ["Discount", "-" + priceText(value.saves)],
    ["Guardian pays", priceText(value.pays)],
    ["Guardian saves (estimated)", priceText(value.saves)],
    [
      pledge > minimumPledgeMinor
        ? "Your shelter pledge"
        : "Shelter pledge (minimum)",
      priceText(pledge),
    ],
    ["Shelter Pawtners fee", priceText(platformFeeMinor)],
    ["You keep", priceText(keeps)],
  ];
  return (
    <section className="offerDealTier" aria-label={heading}>
      <h4>{heading}</h4>
      <dl>
        {rows.map(([label, amount]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{amount}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The Pawtner's view of one redemption, before publishing. */
export function PawtnerDealPreview({
  price,
  offer,
  pledgeMinor = minimumPledgeMinor,
}: {
  price: OfferPrice;
  offer: Benefits;
  pledgeMinor?: number;
}) {
  const { shelter, others } = tiers(price.price, offer);
  if (!shelter && !others) return null;
  const pledge = Math.max(minimumPledgeMinor, pledgeMinor);
  return (
    <div className="offerDeal" role="group" aria-label="Money per redemption">
      <h3>Per redemption</h3>
      {shelter && (
        <TierMoney
          heading="Shelter pet Guardian"
          value={shelter}
          pledge={pledge}
          example={price.example}
        />
      )}
      {others && (
        <TierMoney
          heading="Everyone else"
          value={others}
          pledge={pledge}
          example={price.example}
        />
      )}
      <p className="rewardHelp">
        Estimates from your own prices, before tax. The Guardian pays you, and
        you handle sales tax as on any other sale. Your pledge goes to the
        shelter on the pet’s ShelterCARD. If the card has none, it goes to your
        chosen shelter or the one the Guardian picks. {pledgePayeeNote} The fee
        goes to Shelter Pawtners.
      </p>
    </div>
  );
}
