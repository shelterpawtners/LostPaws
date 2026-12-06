import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { isSafeHttpsUrl, mediaPublicUrl } from "../../lib/offer-media";
import { marketSideNames } from "../../lib/business-catalog";
import { benefitDescription } from "../../lib/offer-benefits";
import {
  publicStructuredOfferPath,
  structuredScopeLabel,
  type PublicStructuredOffer,
} from "../../lib/marketplace-offers";
import {
  structuredClaimError,
  type ClaimStructuredArgs,
  type StructuredClaim,
} from "../../lib/structured-claim";
import { supabase } from "../../lib/supabase";
import { OfferClaimLimits } from "../OfferClaimLimits";
import { FormStatus } from "../FormStatus";
import { StatusChip, StickyAction } from "./MarketplacePrimitives";

const certifiedOnly = "Certified shelter pets only";

function OfferPhoto({ path }: { path: string | null }) {
  const [failed, setFailed] = useState(false);
  const url = mediaPublicUrl(path);
  return url && !failed ? (
    <img
      className="marketOfferPhoto marketListingPhoto"
      src={url}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  ) : null;
}

function StructuredOfferFacts({ offer }: { offer: PublicStructuredOffer }) {
  const scope = structuredScopeLabel(offer);
  const date = (value: string) =>
    new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
  return (
    <>
      {scope && <p className="marketSecondary">Applies to {scope}</p>}
      {offer.event_id && offer.event_title && (
        <p className="marketSecondary">
          Event:{" "}
          <Link to={`/events/${offer.event_id}`}>{offer.event_title}</Link>
        </p>
      )}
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
            "No expiration"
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

export function MarketplaceOfferCard({
  offer,
}: {
  offer: PublicStructuredOffer;
}) {
  return (
    <article className="offerCard marketListing marketOfferCard-partner_published">
      <div className="marketListingBody">
        <div className="marketChips">
          <StatusChip>{marketSideNames[offer.market_side]}</StatusChip>
        </div>
        <h3>
          <Link to={publicStructuredOfferPath(offer.offer_id)}>
            {offer.title} <ArrowRight aria-hidden="true" />
          </Link>
        </h3>
        <p className="marketProvider">{offer.business_name}</p>
        {offer.summary !== offer.title && <p>{offer.summary}</p>}
        <StructuredBenefits offer={offer} />
        <StructuredOfferFacts offer={offer} />
        <p className="marketOfferTerms">{offer.terms}</p>
        {offer.reward_form === "certified_only" && (
          <p className="marketSecondary">Certified claims will open later.</p>
        )}
      </div>
      <OfferPhoto key={offer.image_path} path={offer.image_path} />
    </article>
  );
}

function CodeDisplay({ claim }: { claim: StructuredClaim }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const code = useRef<HTMLElement>(null);
  const [message, setMessage] = useState("");
  const [photo, setPhoto] = useState("");
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (!supabase || !claim.pet_photo_path) return;
    let current = true;
    void supabase.storage
      .from("pet-photos")
      .createSignedUrl(claim.pet_photo_path, 300)
      .then(({ data, error }) => {
        if (current && !error) setPhoto(data?.signedUrl ?? "");
      });
    return () => {
      current = false;
    };
  }, [claim.pet_photo_path]);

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

      <div className="marketClaimDetails">
        {photo && <img src={photo} alt="" onError={() => setPhoto("")} />}
        <div>
          {claim.pet_name && (
            <p>
              Pet: <strong>{claim.pet_name}</strong>
            </p>
          )}
          {claim.offer_ends_at ? (
            <p>
              Offer ends{" "}
              <time dateTime={claim.offer_ends_at}>
                {new Date(claim.offer_ends_at).toLocaleDateString(undefined, {
                  dateStyle: "medium",
                })}
              </time>
              .
            </p>
          ) : (
            claim.offer_open_ended && <p>Offer has no expiration.</p>
          )}
        </div>
      </div>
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

type ClaimSession = {
  claimUserId?: string;
  authLoading: boolean;
  recoverySession: boolean;
};

type ClaimPet = { id: string; name: string };

function ClaimPanel({
  offer,
  claimUserId,
  authLoading,
  recoverySession,
}: ClaimSession & { offer: PublicStructuredOffer }) {
  const navigate = useNavigate();
  const [claim, setClaim] = useState<StructuredClaim>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pets, setPets] = useState<ClaimPet[]>([]);
  const [petsUnavailable, setPetsUnavailable] = useState(false);
  const [petId, setPetId] = useState("");
  const inFlight = useRef(false);
  const offerPath = publicStructuredOfferPath(offer.offer_id);
  const allowPet = offer.market_side === "pets" || offer.per_pet_limit != null;

  useEffect(() => {
    if (!supabase || !claimUserId || recoverySession || !allowPet) return;
    let current = true;
    void supabase
      .from("guardianships")
      .select("pets(id,name)")
      .eq("guardian_id", claimUserId)
      .eq("status", "active")
      .is("ended_at", null)
      .then(({ data, error }) => {
        if (!current) return;
        if (error) {
          setPetsUnavailable(true);
          return;
        }
        const rows = (data ?? []) as { pets: ClaimPet | ClaimPet[] | null }[];
        setPets(rows.flatMap(({ pets }) => pets ?? []));
      });
    return () => {
      current = false;
    };
  }, [claimUserId, allowPet, recoverySession]);

  function signIn() {
    navigate("/login?next=" + encodeURIComponent(offerPath));
  }

  async function getCode() {
    if (authLoading || inFlight.current || claim) return;
    if (recoverySession) {
      navigate("/reset-password");
      return;
    }
    if (!claimUserId) {
      signIn();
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
      if (data.session?.user.id !== claimUserId) {
        signIn();
        return;
      }
      const args: ClaimStructuredArgs = {
        p_offer_id: offer.offer_id,
        p_pet_id: petId || null,
        p_item_id: null,
      };
      const response = await supabase.rpc("claim_structured_offer", args);
      if (response.error) {
        if (response.error.message === "Authentication required") signIn();
        else setError(structuredClaimError(response.error.message));
        return;
      }
      const result = response.data?.[0] as StructuredClaim | undefined;
      if (
        result?.tier_applied === "standard" &&
        typeof result.redeem_code === "string" &&
        result.redeem_code
      ) {
        setClaim(result);
      } else {
        setError(structuredClaimError(""));
      }
    } catch {
      setError(structuredClaimError(""));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  if (claim) return <CodeDisplay claim={claim} />;
  return (
    <>
      {pets.length > 0 && (
        <label>
          Pet (optional)
          <select
            value={petId}
            disabled={busy}
            onChange={(event) => setPetId(event.target.value)}
          >
            <option value="">No pet selected</option>
            {pets.map((pet) => (
              <option key={pet.id} value={pet.id}>
                {pet.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {petsUnavailable && (
        <p role="status">
          We couldn’t load your pets. You can still claim the standard benefit.
        </p>
      )}
      {error && <FormStatus message={error} isError />}
      <StickyAction>
        <button
          type="button"
          className="marketButton marketButtonPrimary"
          disabled={busy || authLoading}
          onClick={getCode}
        >
          {busy ? "Getting your code…" : "Get my code"}
        </button>
      </StickyAction>
    </>
  );
}

export function MarketplaceOfferDetail({
  offer,
  ...session
}: ClaimSession & { offer: PublicStructuredOffer }) {
  const destination = offer.destination_url?.trim();
  const standardAvailable =
    offer.reward_form !== "certified_only" &&
    !!benefitDescription(offer.standard_benefit);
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
          <OfferPhoto key={offer.image_path} path={offer.image_path} />
        </div>
        <div className="marketDetailInfo">
          <section>
            <h2>Benefits and eligibility</h2>
            <StructuredBenefits offer={offer} />
            <p>
              Certified benefits require a verified shelter adoption. Certified
              claims will open later.
            </p>
            {standardAvailable && (
              <p>Claiming now applies the standard benefit shown above.</p>
            )}
          </section>
          <OfferClaimLimits limits={offer} headingLevel={2} />
          <section>
            <h2>Terms</h2>
            <p className="marketOfferTerms">{offer.terms}</p>
            {!!offer.applicability.length && (
              <p>
                {offer.applicability
                  .map((value) => value.replaceAll("_", " "))
                  .join(" · ")}
              </p>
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
          {destination && isSafeHttpsUrl(destination) && (
            <a
              className="marketSource"
              href={destination}
              target="_blank"
              rel="noreferrer"
            >
              Visit provider website <ArrowUpRight aria-hidden="true" />
            </a>
          )}
          {standardAvailable && <ClaimPanel offer={offer} {...session} />}
        </div>
      </div>
    </section>
  );
}
