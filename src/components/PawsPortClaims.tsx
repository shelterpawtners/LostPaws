import { useCallback } from "react";
import { Badge, Button, Card, type BadgeTone } from "../design/ui";
import type { Database } from "../../supabase/types/database";
import { benefitDescription } from "../lib/offer-benefits";
import { displayOfferDate } from "../lib/structured-offer";
import { supabase } from "../lib/supabase";
import { LoadingState } from "./LoadingState";
import { useLifecycleRead } from "./passport-lifecycle/useLifecycleRead";

type Claim =
  Database["public"]["Functions"]["offer_claim_details"]["Returns"][number];

const claimStatus: Record<string, string> = {
  claimed: "Claimed",
  redeemed: "Redeemed",
  expired: "Expired",
  cancelled: "Cancelled",
  reversed: "Reversed",
};

const claimTone: Record<string, BadgeTone> = {
  claimed: "success",
  redeemed: "brand",
};

function ClaimCard({ claim }: { claim: Claim }) {
  const value = benefitDescription(claim.benefit);
  const scope = claim.scope_group_name || claim.scope_item_names?.join(", ");
  const end = claim.offer_ends_at
    ? displayOfferDate(claim.offer_ends_at, "Date unavailable")
    : claim.offer_open_ended
      ? "No expiration"
      : "End date unavailable";
  const tier =
    claim.tier_applied === "certified"
      ? "Certified"
      : claim.tier_applied
        ? "Standard"
        : "";
  return (
    <Card as="article" className="pawsPortClaim">
      <div className="pawsPortClaimHeader">
        <div>
          <p className="pawsPortClaimTitle">
            <strong>{claim.offer_title}</strong>
          </p>
          <p>{claim.business_name}</p>
        </div>
        <Badge
          className="pawsPortClaimStatus"
          tone={claimTone[claim.status] ?? "neutral"}
        >
          {claimStatus[claim.status] ?? claim.status.replaceAll("_", " ")}
        </Badge>
      </div>
      {(value || tier) && (
        <p className="pawsPortClaimValue">
          {value}
          {value && tier && " · "}
          {tier && `${tier} tier`}
        </p>
      )}
      <p className="pawsPortClaimDate">
        Claimed {displayOfferDate(claim.claimed_at, "Date unavailable")}
      </p>
      <details>
        <summary>As claimed</summary>
        <p className="pawsPortClaimNote">
          Saved exactly as the offer read when you claimed it.
        </p>
        <dl>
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
          {claim.offer_starts_at && (
            <div>
              <dt>Offer starts</dt>
              <dd>
                {displayOfferDate(claim.offer_starts_at, "Date unavailable")}
              </dd>
            </div>
          )}
          <div>
            <dt>Offer ends</dt>
            <dd>{end}</dd>
          </div>
          {claim.expires_at && (
            <div>
              <dt>Claim expiry</dt>
              <dd>{displayOfferDate(claim.expires_at, "Date unavailable")}</dd>
            </div>
          )}
          <div className="pawsPortClaimWide">
            <dt>Merchant terms</dt>
            <dd>{claim.offer_terms || "No terms recorded."}</dd>
          </div>
          {claim.redemption_instructions && (
            <div className="pawsPortClaimWide">
              <dt>Redemption instructions</dt>
              <dd>{claim.redemption_instructions}</dd>
            </div>
          )}
          {claim.offer_disclosure && (
            <div className="pawsPortClaimWide">
              <dt>Disclosure</dt>
              <dd>{claim.offer_disclosure}</dd>
            </div>
          )}
        </dl>
      </details>
    </Card>
  );
}

function ClaimList({ claims, empty }: { claims: Claim[]; empty: string }) {
  return claims.length ? (
    <ul className="pawsPortClaimList">
      {claims.map((claim) => (
        <li key={claim.claim_id}>
          <ClaimCard claim={claim} />
        </li>
      ))}
    </ul>
  ) : (
    <p>{empty}</p>
  );
}

export function PawsPortClaims({
  petId,
  petName,
}: {
  petId: string;
  petName: string;
}) {
  const read = useCallback(async (): Promise<Claim[]> => {
    if (!supabase) throw new Error("Offer history unavailable");
    const { data, error } = await supabase.rpc("offer_claim_details");
    if (error) throw error;
    return data ?? [];
  }, []);
  const { data, loading, failed, reload } = useLifecycleRead(read);
  if (loading) return <LoadingState>Loading claimed offers</LoadingState>;
  if (failed)
    return (
      <div role="status">
        <p>Claim history is unavailable.</p>
        <Button variant="secondary" onClick={reload}>
          Retry claim history
        </Button>
      </div>
    );
  const petClaims = (data ?? []).filter((claim) => claim.pet_id === petId);
  const householdClaims = (data ?? []).filter((claim) => claim.pet_id === null);
  return (
    <div className="pawsPortOfferSections">
      <section>
        <h3>Claimed for {petName}</h3>
        <ClaimList
          claims={petClaims.filter((claim) => claim.status !== "redeemed")}
          empty="No claimed offers for this pet."
        />
      </section>
      <section>
        <h3>Redeemed for {petName}</h3>
        <ClaimList
          claims={petClaims.filter((claim) => claim.status === "redeemed")}
          empty="No redeemed offers for this pet."
        />
      </section>
      <section>
        <h3>Household offers</h3>
        <ClaimList claims={householdClaims} empty="No household claims." />
      </section>
    </div>
  );
}
