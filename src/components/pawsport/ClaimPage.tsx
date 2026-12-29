/**
 * /pets/:petId/offers/:claimCode (issue 558, P4): the claimed offer a
 * pet profile offer stamp opens. Read from `pawsport_claim`: active Guardians,
 * own claims only. The private redemption code is shown once at claim time
 * and is never stored readable, so this page shows the claim code as a
 * reference only and offers a new code when the first one is lost. Businesses keep using /redeem/:code.
 */
import { ChevronLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Database } from "../../../supabase/types/database";
import { Badge, Button, type BadgeTone } from "../../design/ui";
import { benefitDescription } from "../../lib/offer-benefits";
import { supabase } from "../../lib/supabase";
import { LoadingState } from "../LoadingState";
import { ReissueCode } from "../ReissueCode";
import { formatDate } from "./pawsport-record";
import { BusinessIdentity } from "../marketplace/BusinessIdentity";
import { ShopAddressList } from "../ShopAddress";
import { useOfferAddresses } from "../../lib/shop-address";
import "./claim.css";

type Claim =
  Database["public"]["Functions"]["pawsport_claim"]["Returns"][number];

type Load =
  | { state: "loading" }
  | { state: "missing" }
  | { state: "error" }
  | { state: "ready"; claim: Claim };

const statusLabel: Record<string, string> = {
  claimed: "Ready to use",
  redeemed: "Redeemed",
  expired: "Expired",
  cancelled: "Cancelled",
  reversed: "Redemption reversed",
  disputed: "Under review",
};

const statusTone: Record<string, BadgeTone> = {
  claimed: "success",
  redeemed: "brand",
};

function date(value?: string | null) {
  return formatDate(value) ?? "";
}

function statusNote(claim: Claim) {
  switch (claim.display_state) {
    case "claimed":
      return "To use this offer, show the business the private code you saw when you claimed it.";
    case "redeemed":
      return `The business confirmed this offer${claim.redeemed_at ? ` on ${date(claim.redeemed_at)}` : ""}.`;
    case "expired":
      return "This claim has expired and can no longer be redeemed.";
    case "disputed":
      return "The redemption is being reviewed. Contact the business if you have questions.";
    default:
      return "This claim can no longer be redeemed.";
  }
}

export function ClaimPage() {
  const { petId = "", claimCode = "" } = useParams();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const back = `/pets/${petId}/pawsport`;
  // A code still to use: the Guardian needs to know where.
  const offerId =
    load.state === "ready" && load.claim.display_state === "claimed"
      ? load.claim.offer_id
      : undefined;
  const addresses =
    useOfferAddresses(offerId ? [offerId] : []).get(offerId ?? "") ?? [];

  useEffect(() => {
    let current = true;
    setLoad({ state: "loading" });
    if (!supabase) {
      setLoad({ state: "error" });
      return;
    }
    void supabase
      .rpc("pawsport_claim", { p_pet_id: petId, p_claim_code: claimCode })
      .then(({ data, error }) => {
        if (!current) return;
        if (error) {
          setLoad({
            state:
              error.code === "42501" || error.code === "22P02"
                ? "missing"
                : "error",
          });
          return;
        }
        const claim = data?.[0];
        setLoad(claim ? { state: "ready", claim } : { state: "missing" });
      });
    return () => {
      current = false;
    };
  }, [petId, claimCode, attempt]);

  const backLink = (
    <Link className="ppClaimBack" to={back}>
      <ChevronLeft aria-hidden="true" />
      Back to the pet profile
    </Link>
  );

  if (load.state === "loading")
    return <LoadingState>Opening the claim…</LoadingState>;
  if (load.state !== "ready")
    return (
      <section className="section shell narrow ppClaim">
        {backLink}
        <h1>
          {load.state === "missing"
            ? "Claim not found"
            : "The claim didn’t load"}
        </h1>
        <p>
          {load.state === "missing"
            ? "Only the Guardian who claimed this offer can open it, while they are a current Guardian of this pet."
            : "Check your connection and try again."}
        </p>
        {load.state === "error" && (
          <p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Try again
            </Button>
          </p>
        )}
      </section>
    );

  const { claim } = load;
  const value = benefitDescription(claim.benefit);
  const tier =
    claim.tier_applied === "certified"
      ? "Certified benefit"
      : claim.tier_applied
        ? "Standard benefit"
        : "";
  const scope = claim.scope_group_name || claim.scope_item_names?.join(", ");
  const offerEnds = claim.offer_ends_at
    ? date(claim.offer_ends_at)
    : claim.offer_open_ended
      ? "No expiration"
      : "";

  return (
    <section
      className="section shell narrow ppClaim"
      aria-labelledby="pp-claim-title"
    >
      {backLink}
      <div className="ppClaimHead">
        <BusinessIdentity
          name={claim.business_name}
          logoPath={claim.business_logo_path}
        />
        <h1 id="pp-claim-title">{claim.offer_title}</h1>
        {(value || tier) && (
          <p className="ppClaimValue">
            {value}
            {value && tier && " · "}
            {tier}
          </p>
        )}
        <Badge tone={statusTone[claim.display_state] ?? "neutral"}>
          {statusLabel[claim.display_state] ?? "Status unavailable"}
        </Badge>
      </div>

      <p className="ppClaimNote" role="status">
        {statusNote(claim)}
      </p>
      {addresses.length > 0 && (
        <ShopAddressList name={claim.business_name} addresses={addresses} />
      )}
      {claim.display_state === "claimed" && (
        <div>
          <p>Lost your private code? Get a new one.</p>
          <ReissueCode
            key={claim.claim_id}
            claimId={claim.claim_id}
            offerTitle={claim.offer_title}
          />
        </div>
      )}

      <dl className="ppClaimFacts">
        <div>
          <dt>Claim code</dt>
          <dd>{claim.claim_code}</dd>
        </div>
        <div>
          <dt>Claimed</dt>
          <dd>{date(claim.claimed_at)}</dd>
        </div>
        {claim.display_state === "redeemed" && claim.redeemed_at && (
          <div>
            <dt>Redeemed</dt>
            <dd>{date(claim.redeemed_at)}</dd>
          </div>
        )}
        {claim.display_state === "claimed" && claim.available_until && (
          <div>
            <dt>Use by</dt>
            <dd>{date(claim.available_until)}</dd>
          </div>
        )}
        {claim.display_state !== "claimed" && claim.expires_at && (
          <div>
            <dt>Claim expiry</dt>
            <dd>{date(claim.expires_at)}</dd>
          </div>
        )}
        {offerEnds && (
          <div>
            <dt>Offer ends</dt>
            <dd>{offerEnds}</dd>
          </div>
        )}
        {claim.pet_name && (
          <div>
            <dt>Pet</dt>
            <dd>{claim.pet_name}</dd>
          </div>
        )}
        {scope && (
          <div>
            <dt>Applies to</dt>
            <dd>{scope}</dd>
          </div>
        )}
        {claim.claimed_item_name && (
          <div>
            <dt>Claimed item</dt>
            <dd>{claim.claimed_item_name}</dd>
          </div>
        )}
      </dl>
      <p className="ppClaimSmall">
        The claim code identifies this claim. It is not the redemption code and
        cannot be redeemed.
      </p>

      <div className="ppClaimTerms">
        {claim.redemption_instructions && (
          <>
            <h2>How to redeem</h2>
            <p>{claim.redemption_instructions}</p>
          </>
        )}
        <h2>Merchant terms</h2>
        <p>{claim.offer_terms || "No terms recorded."}</p>
        {claim.offer_disclosure && (
          <>
            <h2>Disclosure</h2>
            <p>{claim.offer_disclosure}</p>
          </>
        )}
        <p className="ppClaimSmall">
          Saved exactly as the offer read when you claimed it.
        </p>
      </div>
    </section>
  );
}
