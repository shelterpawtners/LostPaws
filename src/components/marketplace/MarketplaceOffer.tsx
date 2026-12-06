import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import { ctaLabelFor, isSafeHttpsUrl } from "../../lib/offer-media";
import { marketSideNames } from "../../lib/business-catalog";
import { benefitDescription } from "../../lib/offer-benefits";
import {
  publicStructuredOfferPath,
  structuredScopeLabel,
  type PublicStructuredOffer,
} from "../../lib/marketplace-offers";
import { supabase } from "../../lib/supabase";
import { mediaPublicUrl, type PublicOffer } from "../OfferCard";
import { OfferClaimLimits } from "../OfferClaimLimits";
import { FormStatus } from "../FormStatus";
import { StatusChip, StickyAction } from "./MarketplacePrimitives";

export function categoryLabel(value: string) {
  const text = value.replace(/[_-]+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Other";
}

export function isPublicResource(offer: PublicOffer) {
  return (
    offer.classification === "public_program" ||
    offer.classification === "community"
  );
}

export function listingLabel(classification: string) {
  if (classification === "public_program") return "Public program";
  if (classification === "community") return "Community resource";
  if (classification === "sponsored") return "Sponsored offer";
  if (classification === "affiliate") return "Affiliate offer";
  return "Partner offer";
}

function externalUrl(value: string | null) {
  return value?.trim() && isSafeHttpsUrl(value) ? value.trim() : "";
}

function offerPhotos(offer: PublicOffer) {
  return [
    ...new Set(
      [
        mediaPublicUrl(offer.image_path),
        externalUrl(offer.image_url),
        ...(offer.image_urls || []).map(externalUrl),
      ].filter(Boolean),
    ),
  ];
}

function OfferPhoto({ urls }: { urls: string[] }) {
  const [index, setIndex] = useState(0);
  const url = urls[index];
  if (!url) return null;
  return (
    <img
      key={url}
      className="marketOfferPhoto marketListingPhoto"
      src={url}
      alt=""
      loading="lazy"
      onError={() => setIndex((previous) => previous + 1)}
    />
  );
}

function OfferFacts({ offer }: { offer: PublicOffer }) {
  if (!offer.ends_at && !offer.applicability?.length) return null;
  return (
    <div className="marketFacts">
      {!!offer.applicability?.length && (
        <span>
          <MapPin aria-hidden="true" />
          {offer.applicability.map(categoryLabel).join(" · ")}
        </span>
      )}
      {offer.ends_at && (
        <span>
          <CalendarDays aria-hidden="true" />
          Ends{" "}
          <time dateTime={offer.ends_at}>
            {new Date(offer.ends_at).toLocaleDateString()}
          </time>
        </span>
      )}
    </div>
  );
}

const claimingNotice = "Claiming is coming to the Marketplace.";
const certifiedOnly = "Certified shelter pets only";

function StructuredOfferFacts({ offer }: { offer: PublicStructuredOffer }) {
  const scope = structuredScopeLabel(offer);
  const date = (value: string) =>
    new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
  return (
    <>
      {scope && <p className="marketSecondary">Applies to {scope}</p>}
      <div className="marketFacts">
        {offer.starts_at && (
          <span>
            Starts{" "}
            <time dateTime={offer.starts_at}>{date(offer.starts_at)}</time>
          </span>
        )}
        <span>
          {offer.ends_at ? (
            <>
              Ends <time dateTime={offer.ends_at}>{date(offer.ends_at)}</time>
            </>
          ) : (
            "No end date listed"
          )}
        </span>
      </div>
    </>
  );
}

function StructuredBenefits({ offer }: { offer: PublicStructuredOffer }) {
  const exclusive = offer.reward_form === "certified_only";
  return (
    <dl className="marketBenefitTiers">
      {!exclusive && (
        <div>
          <dt>Standard benefit</dt>
          <dd>
            {benefitDescription(offer.standard_benefit) || "Value unavailable"}
          </dd>
        </div>
      )}
      <div>
        <dt>{exclusive ? certifiedOnly : "Certified shelter pet benefit"}</dt>
        <dd>
          {benefitDescription(offer.certified_benefit) || "Value unavailable"}
        </dd>
      </div>
    </dl>
  );
}

export type MarketplaceListing =
  | { source: "legacy"; offer: PublicOffer }
  | { source: "structured"; offer: PublicStructuredOffer };

export function MarketplaceOfferCard({
  listing,
}: {
  listing: MarketplaceListing;
}) {
  const { offer } = listing;
  const structured = listing.source === "structured" ? listing.offer : null;
  const legacy = listing.source === "legacy" ? listing.offer : null;
  const heading = legacy?.summary?.trim() || offer.title;
  const classification = legacy?.classification ?? "partner_published";
  const photos = legacy
    ? offerPhotos(legacy)
    : [mediaPublicUrl(offer.image_path)];

  return (
    <article
      className={"offerCard marketListing marketOfferCard-" + classification}
    >
      <div className="marketListingBody">
        <div className="marketChips">
          <StatusChip>
            {structured
              ? marketSideNames[structured.market_side]
              : listingLabel(classification)}
          </StatusChip>
          {legacy?.category && <span>{categoryLabel(legacy.category)}</span>}
        </div>
        <h3>
          <Link
            to={
              structured
                ? publicStructuredOfferPath(offer.offer_id)
                : "/offers/" + encodeURIComponent(offer.offer_id)
            }
          >
            {heading}
            <ArrowRight aria-hidden="true" />
          </Link>
        </h3>
        <p className="marketProvider">{offer.business_name}</p>
        {legacy && (
          <>
            {offer.title !== heading && (
              <p className="marketSecondary">{offer.title}</p>
            )}
            <OfferFacts offer={legacy} />
          </>
        )}
        {structured && (
          <>
            {structured.summary !== heading && <p>{structured.summary}</p>}
            <StructuredBenefits offer={structured} />
            <StructuredOfferFacts offer={structured} />
            <p className="marketOfferTerms">{structured.terms}</p>
            <p className="marketSecondary">{claimingNotice}</p>
          </>
        )}
      </div>
      <OfferPhoto
        key={legacy?.version_id ?? structured?.offer_version_id}
        urls={photos}
      />
    </article>
  );
}

export function StructuredMarketplaceOfferDetail({
  offer,
}: {
  offer: PublicStructuredOffer;
}) {
  const destination = externalUrl(offer.destination_url);

  return (
    <section
      className="marketJ1 marketDetail shell"
      data-side={offer.market_side}
    >
      <Link className="marketBack" to="/marketplace">
        ← Marketplace
      </Link>
      <div className="marketDetailLayout">
        <div className="marketDetailHead">
          <div className="marketChips">
            <StatusChip>{marketSideNames[offer.market_side]}</StatusChip>
          </div>
          <h1>{offer.title}</h1>
          <p className="marketProvider">{offer.business_name}</p>
          {offer.summary !== offer.title && <p>{offer.summary}</p>}
          <StructuredOfferFacts offer={offer} />
          <OfferPhoto
            key={offer.offer_version_id}
            urls={[mediaPublicUrl(offer.image_path)]}
          />
        </div>
        <div className="marketDetailInfo">
          <section>
            <h2>Benefits and eligibility</h2>
            <StructuredBenefits offer={offer} />
            <p>Certified benefits require a verified shelter adoption.</p>
            <p className="marketDisclosure">{claimingNotice}</p>
          </section>
          <OfferClaimLimits limits={offer} headingLevel={2} />
          <section>
            <h2>Terms</h2>
            <p className="marketOfferTerms">{offer.terms}</p>
            {!!offer.applicability.length && (
              <p>{offer.applicability.map(categoryLabel).join(" · ")}</p>
            )}
            {offer.redemption_instructions && (
              <p className="marketOfferTerms">
                {offer.redemption_instructions}
              </p>
            )}
          </section>
          {offer.details && offer.details !== offer.summary && (
            <p>{offer.details}</p>
          )}
          {offer.disclosure && (
            <p className="marketDisclosure">{offer.disclosure}</p>
          )}
          {destination && (
            <a
              className="marketSource"
              href={destination}
              target="_blank"
              rel="noreferrer"
            >
              Visit provider website <ArrowUpRight aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

type Claim = { redeem_code: string; expires_at: string | null };

function claimError(message: string) {
  if (message.includes("claim limit"))
    return "You’ve reached the claim limit for this offer.";
  if (message.includes("inventory"))
    return "This offer has reached its availability limit.";
  if (message.includes("official source"))
    return "Visit the official source to access this public program.";
  if (/not claimable|ended|expired/i.test(message))
    return "This offer can no longer be claimed. It may have ended.";
  return "We couldn’t get your code. Please try again.";
}

function CodeDisplay({ claim }: { claim: Claim }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const code = useRef<HTMLElement>(null);
  const [message, setMessage] = useState("");
  useEffect(() => heading.current?.focus(), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(claim.redeem_code);
      setMessage("Code copied.");
    } catch {
      const range = document.createRange();
      if (code.current) range.selectNodeContents(code.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setMessage("Automatic copy is unavailable. Copy the selected code.");
    }
  }

  return (
    <section className="marketCode" aria-labelledby="offer-code-heading">
      <h2 id="offer-code-heading" ref={heading} tabIndex={-1}>
        Your private code
      </h2>
      <p>This code is shown once. Copy it before leaving this page.</p>
      <p>The code contains no name, email, or pet information.</p>
      <div className="marketCodeRow">
        <code ref={code}>{claim.redeem_code}</code>
        <button
          type="button"
          className="marketButton marketButtonSecondary"
          onClick={copy}
        >
          Copy code
        </button>
      </div>
      {claim.expires_at && (
        <p>Expires {new Date(claim.expires_at).toLocaleString()}.</p>
      )}
      <FormStatus message={message} />
    </section>
  );
}

export function MarketplaceOfferDetail({
  offer,
  claimUserId,
  authLoading,
  recoverySession,
}: {
  offer: PublicOffer;
  claimUserId?: string;
  authLoading: boolean;
  recoverySession: boolean;
}) {
  const navigate = useNavigate();
  const [claim, setClaim] = useState<Claim | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const resource = isPublicResource(offer);
  const source = externalUrl(offer.source_url);
  const destination = externalUrl(offer.destination_url);
  const official = destination || source;
  const benefit = offer.summary?.trim() || offer.title;
  const returnPath = "/offers/" + encodeURIComponent(offer.offer_id);
  const gallery = offerPhotos(offer).slice(1);
  const audience =
    offer.channel === "rave"
      ? "people"
      : offer.channel === "pet"
        ? "pets"
        : undefined;

  function signIn() {
    navigate("/login?next=" + encodeURIComponent(returnPath));
  }

  async function getCode() {
    if (resource || authLoading || inFlight.current || claim) return;
    if (recoverySession) {
      navigate("/reset-password");
      return;
    }
    if (!supabase) {
      setError("We couldn’t connect. Please try again.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      if (!claimUserId || data.session?.user.id !== claimUserId) {
        signIn();
        return;
      }
      const response = await supabase.rpc("claim_offer", {
        p_offer_id: offer.offer_id,
        p_pet_id: null,
      });
      if (response.error) {
        if (response.error.message === "Authentication required") signIn();
        else setError(claimError(response.error.message));
        return;
      }
      const result = response.data?.[0];
      if (typeof result?.redeem_code === "string" && result.redeem_code)
        setClaim(result);
      else setError(claimError(""));
    } catch {
      setError(claimError(""));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <section className="marketJ1 marketDetail shell" data-side={audience}>
      <Link className="marketBack" to="/marketplace">
        ← Marketplace
      </Link>
      <div className="marketDetailLayout">
        <div className="marketDetailHead">
          <div className="marketChips">
            <StatusChip>{listingLabel(offer.classification)}</StatusChip>
            {offer.category && <span>{categoryLabel(offer.category)}</span>}
          </div>
          <h1>{benefit}</h1>
          <p className="marketProvider">{offer.business_name}</p>
          {offer.title !== benefit && <p>{offer.title}</p>}
          <OfferFacts offer={offer} />
          <OfferPhoto key={offer.version_id} urls={offerPhotos(offer)} />
        </div>
        <div className="marketDetailInfo">
          <section>
            <h2>How it works</h2>
            {resource ? (
              <p>
                This resource is listed independently. ShelterPawtners does not
                partner with or endorse its provider through this listing. Check
                the official source for current eligibility and instructions.
              </p>
            ) : (
              <ol className="marketClaimSteps">
                <li>Get your code.</li>
                <li>Show it before you pay.</li>
                <li>If a purchase is required, pay the business directly.</li>
              </ol>
            )}
            {offer.redemption_instructions && (
              <p>{offer.redemption_instructions}</p>
            )}
          </section>
          {offer.eligibility && (
            <section>
              <h2>Eligibility</h2>
              <p>{offer.eligibility}</p>
            </section>
          )}
          <section>
            <h2>Terms</h2>
            <p>{offer.terms || "Check with the provider for current terms."}</p>
            <p className="marketSecondary">
              Advertised savings are provided by the source and are unverified
              by ShelterPawtners.
            </p>
          </section>
          {offer.details && offer.details !== offer.summary && (
            <p>{offer.details}</p>
          )}
          {offer.disclosure && (
            <p className="marketDisclosure">{offer.disclosure}</p>
          )}
          {resource && offer.last_verified_at && (
            <p className="marketSecondary">
              Source last checked{" "}
              <time dateTime={offer.last_verified_at}>
                {new Date(offer.last_verified_at).toLocaleDateString()}
              </time>
              .
            </p>
          )}
          {!resource && destination && (
            <div className="marketVendorLink">
              {offer.product_label && <p>{offer.product_label}</p>}
              <a href={destination} target="_blank" rel="noreferrer">
                {offer.cta_label || ctaLabelFor(destination)}{" "}
                <ArrowUpRight aria-hidden="true" />
              </a>
              <p>
                Opens the provider’s site. Purchases are handled by the
                provider.
              </p>
            </div>
          )}
          {source && source !== (resource ? official : destination) && (
            <a
              className="marketSource"
              href={source}
              target="_blank"
              rel="noreferrer"
            >
              {resource
                ? "View official source"
                : "Review source or current terms"}{" "}
              <ArrowUpRight aria-hidden="true" />
            </a>
          )}
          {gallery.length > 0 && (
            <div className="marketGallery" aria-label="Offer images">
              {gallery.map((url) => (
                <img key={url} src={url} alt="" loading="lazy" />
              ))}
            </div>
          )}
          {claim && <CodeDisplay claim={claim} />}
          {error && <FormStatus message={error} isError />}
          {resource && !official && (
            <p className="marketDisclosure">
              The official link is currently unavailable.
            </p>
          )}
          {((resource && official) || (!resource && !claim)) && (
            <StickyAction>
              {resource ? (
                <a
                  className="marketButton marketButtonPrimary"
                  href={official}
                  target="_blank"
                  rel="noreferrer"
                >
                  Visit official program <ArrowUpRight aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  className="marketButton marketButtonPrimary"
                  disabled={busy || authLoading}
                  onClick={getCode}
                >
                  {busy ? "Getting your code…" : "Get my code"}
                </button>
              )}
            </StickyAction>
          )}
        </div>
      </div>
    </section>
  );
}
