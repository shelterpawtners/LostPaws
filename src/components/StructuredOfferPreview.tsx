import { OfferClaimLimits } from "./OfferClaimLimits";
import { GuardianPrices } from "./OfferPrices";
import { isExamplePrice } from "../lib/offer-price";
import { marketSideNames } from "../lib/business-catalog";
import {
  applicabilityNames,
  benefitDescription,
  displayOfferDate,
  offerIssueMessage,
  rewardForms,
  type DraftPreview,
} from "../lib/structured-offer";

export function StructuredOfferPreview({
  preview,
  showIssues = true,
}: {
  preview: DraftPreview;
  showIssues?: boolean;
}) {
  const { offer, issues } = preview;
  const start = displayOfferDate(offer.starts_at, "When published");
  const end = displayOfferDate(
    offer.ends_at,
    offer.open_ended ? "No expiration" : "Choose an end date or No expiration",
  );
  const applicability = offer.applicability.map(
    (key) => applicabilityNames[key as keyof typeof applicabilityNames] ?? key,
  );
  return (
    <div className="structuredOfferPreview">
      <p className="structuredOfferContext">
        {offer.business_name} · {marketSideNames[offer.market_side]}
      </p>
      <h3>{offer.title}</h3>
      {offer.event_title && <p>Event: {offer.event_title}</p>}
      {offer.summary && <p>{offer.summary}</p>}
      {offer.details && <p className="structuredOfferText">{offer.details}</p>}
      {offer.reward_form && <p>{rewardForms[offer.reward_form]}</p>}
      {offer.standard_price_minor && (
        <GuardianPrices
          offer={offer}
          price={{
            price: offer.standard_price_minor,
            example: isExamplePrice(
              offer.scope_kind,
              offer.scope_item_names.length,
              offer.certified_benefit?.kind,
            ),
          }}
        />
      )}
      <div className="structuredOfferColumns">
        <section className="structuredOfferTier" aria-label="Standard benefit">
          <h4>Standard benefit</h4>
          <p>{benefitDescription(offer.standard_benefit)}</p>
          {offer.standard_benefit && (
            <p>General eligibility. Merchant terms apply.</p>
          )}
        </section>
        <section
          className="structuredOfferTier"
          aria-label="Certified Shelter Pet benefit"
        >
          <h4>Certified Shelter Pet benefit</h4>
          <p>{benefitDescription(offer.certified_benefit)}</p>
          <p>
            For Guardians with a verified shelter adoption, subject to the
            merchant terms.
          </p>
        </section>
      </div>
      <dl className="structuredOfferFacts">
        <div>
          <dt>Starts</dt>
          <dd>
            {offer.starts_at ? (
              <time dateTime={offer.starts_at}>{start}</time>
            ) : (
              start
            )}
          </dd>
        </div>
        <div>
          <dt>Ends</dt>
          <dd>
            {offer.ends_at ? <time dateTime={offer.ends_at}>{end}</time> : end}
          </dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>{applicability.join(", ") || "Not set"}</dd>
        </div>
        <div>
          <dt>Applies to</dt>
          <dd>
            {offer.scope_kind === "all"
              ? "All items on this market side"
              : offer.scope_kind === "group"
                ? (offer.scope_group_name ?? "Catalog group")
                : offer.scope_item_names.join(", ") || "No items selected"}
          </dd>
        </div>
      </dl>
      <OfferClaimLimits
        limits={offer}
        side={offer.market_side}
        headingLevel={4}
      />
      {offer.terms && (
        <>
          <h4>Merchant terms</h4>
          <p className="structuredOfferText">{offer.terms}</p>
        </>
      )}
      {offer.redemption_instructions && (
        <>
          <h4>How to use this offer</h4>
          <p className="structuredOfferText">{offer.redemption_instructions}</p>
        </>
      )}
      {offer.disclosure && (
        <>
          <h4>Disclosure</h4>
          <p className="structuredOfferText">{offer.disclosure}</p>
        </>
      )}
      {offer.destination_url && (
        <p className="structuredOfferText">
          Destination link {offer.destination_url}
        </p>
      )}
      {showIssues &&
        issues.some((issue) => issue !== "merchant_terms_not_acknowledged") && (
          <div className="notice">
            <h4>Before you can publish</h4>
            <ul>
              {issues
                .filter((issue) => issue !== "merchant_terms_not_acknowledged")
                .map((issue) => (
                  <li key={issue}>{offerIssueMessage(issue)}</li>
                ))}
            </ul>
          </div>
        )}
    </div>
  );
}
