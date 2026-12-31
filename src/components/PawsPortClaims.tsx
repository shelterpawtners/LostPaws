import { useCallback, useRef, useState } from "react";
import { Badge, Button, Card, type BadgeTone } from "../design/ui";
import type { Database } from "../../supabase/types/database";
import { benefitDescription } from "../lib/offer-benefits";
import { displayOfferDate } from "../lib/structured-offer";
import { supabase } from "../lib/supabase";
import { BusinessIdentity } from "./marketplace/BusinessIdentity";
import { LoadingState } from "./LoadingState";
import { OfferCode } from "./OfferCode";
import { ShopAddressList } from "./ShopAddress";
import {
  isInStore,
  useOfferAddresses,
  type PublicShopAddress,
} from "../lib/shop-address";
import { useLifecycleRead } from "./passport-lifecycle/useLifecycleRead";

type Claim =
  Database["public"]["Functions"]["pawsport_offer_history"]["Returns"][number] & {
    marked_by_business?: boolean;
  };

const pageSize = 25;

/**
 * Which redeemed claims the business marked used from its own list, without
 * the Guardian's code. The Guardian is told, and can say it wasn't them.
 */
async function markedByBusiness(claims: Claim[]): Promise<Set<string>> {
  const ids = claims
    .filter((claim) => claim.display_state === "redeemed")
    .map((claim) => claim.claim_id);
  if (!supabase || !ids.length) return new Set();
  const { data } = await supabase
    .from("redemptions")
    .select("claim_id")
    .in("claim_id", ids)
    .eq("status", "confirmed")
    .eq("verification_method", "claimed_list");
  return new Set((data ?? []).map((row) => row.claim_id));
}

const claimStatus: Record<string, string> = {
  claimed: "Claimed",
  redeemed: "Redeemed",
  expired: "Expired",
  cancelled: "Cancelled",
  reversed: "Reversed",
  disputed: "Disputed",
};

const claimTone: Record<string, BadgeTone> = {
  claimed: "success",
  redeemed: "brand",
};

/** A code still to use in a shop: the Guardian needs to know where. */
const usable = (claim: Claim) =>
  claim.display_state === "claimed" && isInStore(claim.applicability);

function ClaimCard({
  claim,
  addresses,
}: {
  claim: Claim;
  addresses?: PublicShopAddress[];
}) {
  const redeemed = claim.display_state === "redeemed";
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
        </div>
        <Badge
          className="pawsPortClaimStatus"
          tone={claimTone[claim.display_state] ?? "neutral"}
        >
          {claimStatus[claim.display_state] ?? "Status unavailable"}
        </Badge>
      </div>
      <div className={redeemed ? undefined : "pawsPortStampPending"}>
        <BusinessIdentity
          name={claim.business_name}
          logoPath={claim.business_logo_path}
        />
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
      {redeemed && claim.redeemed_at && (
        <p className="pawsPortClaimDate">
          Redeemed {displayOfferDate(claim.redeemed_at, "Date unavailable")}
        </p>
      )}
      {redeemed && claim.marked_by_business && (
        <p className="pawsPortClaimDate">
          {claim.business_name} marked this used without your code.{" "}
          <a href="/support?topic=offer-use">Not you? Tell us</a>
        </p>
      )}
      {claim.display_state === "claimed" && claim.available_until && (
        <p className="pawsPortClaimDate">
          Available until{" "}
          {displayOfferDate(claim.available_until, "Date unavailable")}
        </p>
      )}
      {!!addresses?.length && usable(claim) && (
        <ShopAddressList name={claim.business_name} addresses={addresses} />
      )}
      {claim.display_state === "claimed" && (
        <OfferCode claimId={claim.claim_id} offerTitle={claim.offer_title} />
      )}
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
  const addresses = useOfferAddresses(
    claims.filter(usable).map(({ offer_id }) => offer_id),
  );
  return claims.length ? (
    <ul className="pawsPortClaimList">
      {claims.map((claim) => (
        <li key={claim.claim_id}>
          <ClaimCard claim={claim} addresses={addresses.get(claim.offer_id)} />
        </li>
      ))}
    </ul>
  ) : (
    <p>{empty}</p>
  );
}

function ClaimHistory({
  petId,
  petName,
}: {
  petId?: string;
  petName?: string;
}) {
  const readPage = useCallback(
    async (before?: Claim) => {
      if (!supabase) throw new Error("Offer history unavailable");
      const { data, error } = await supabase.rpc("pawsport_offer_history", {
        p_pet_id: petId,
        p_attribution: petId ? "pet" : "household",
        p_limit: pageSize + 1,
        p_before: before?.claimed_at,
        p_before_claim_id: before?.claim_id,
      });
      if (error) throw error;
      const rows: Claim[] = data ?? [];
      const marked = await markedByBusiness(rows);
      return rows.map((row) => ({
        ...row,
        marked_by_business: marked.has(row.claim_id),
      }));
    },
    [petId],
  );
  const { data, loading, failed, reload } = useLifecycleRead(readPage);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [additional, setAdditional] = useState<Claim[]>([]);
  const [hasMore, setHasMore] = useState<boolean>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageFailed, setPageFailed] = useState(false);
  const claims = [...(data ?? []).slice(0, pageSize), ...additional];
  const cursor = claims.at(-1);
  const canLoadMore = hasMore ?? (data?.length ?? 0) > pageSize;
  const heading = petName ? "Pet offers" : "Household offers";
  const historyLabel = petName ? "pet offers" : "household offers";

  async function loadMore() {
    if (loadingMore || !canLoadMore || !cursor) return;
    setLoadingMore(true);
    setPageFailed(false);
    try {
      const next = await readPage(cursor);
      setAdditional((previous) => [...previous, ...next.slice(0, pageSize)]);
      setHasMore(next.length > pageSize);
    } catch {
      setPageFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section aria-label={heading}>
      <h3 ref={headingRef} tabIndex={-1}>
        {heading}
      </h3>
      {loading ? (
        <LoadingState>Loading {historyLabel}</LoadingState>
      ) : failed ? (
        <>
          <p role="status">Could not load {historyLabel}.</p>
          <Button
            variant="secondary"
            onClick={() => {
              // The Retry button unmounts while the list reloads; keep
              // keyboard focus on this section instead of dropping to <body>.
              headingRef.current?.focus();
              reload();
            }}
          >
            Retry {historyLabel}
          </Button>
        </>
      ) : (
        <>
          <h4>Claim history</h4>
          <ClaimList
            claims={claims.filter(
              (claim) => claim.display_state !== "redeemed",
            )}
            empty={
              canLoadMore
                ? "No claims in the loaded history."
                : "No other claims yet."
            }
          />
          <h4>Redeemed offers</h4>
          <ClaimList
            claims={claims.filter(
              (claim) => claim.display_state === "redeemed",
            )}
            empty={
              canLoadMore
                ? "No redemptions in the loaded history."
                : "No redemptions yet."
            }
          />
          {pageFailed && (
            <p role="status">Could not load older {historyLabel}.</p>
          )}
          {(canLoadMore || hasMore === false) && (
            <Button
              variant="secondary"
              aria-disabled={loadingMore || !canLoadMore}
              onClick={() => void loadMore()}
            >
              {!canLoadMore
                ? "All offers loaded"
                : loadingMore
                  ? "Loading offers…"
                  : pageFailed
                    ? `Retry older ${historyLabel}`
                    : `Load older ${historyLabel}`}
            </Button>
          )}
          {additional.length > 0 && (
            <p role="status">
              Showing {claims.length} {historyLabel}.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function PawsPortClaims({
  petId,
  petName,
}: {
  petId: string;
  petName: string;
}) {
  const read = useCallback(async () => {
    if (!supabase) throw new Error("Offer summary unavailable");
    const [all, pet] = await Promise.all([
      supabase.rpc("pawsport_offer_summary"),
      supabase.rpc("pawsport_offer_summary", { p_pet_id: petId }),
    ]);
    if (all.error || pet.error || !all.data?.[0] || !pet.data?.[0]) {
      throw new Error("Offer summary unavailable");
    }
    return {
      household: all.data[0].household_redeemed,
      pet: pet.data[0].pet_redeemed,
    };
  }, [petId]);
  const { data, failed, loading, reload } = useLifecycleRead(read);
  const countsRef = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={countsRef} tabIndex={-1} className="pawsPortOfferCounts">
        {loading ? (
          <LoadingState>Loading offer counts</LoadingState>
        ) : failed ? (
          <>
            <p role="status">Could not load offer counts.</p>
            <Button
              variant="secondary"
              onClick={() => {
                countsRef.current?.focus();
                reload();
              }}
            >
              Retry offer counts
            </Button>
          </>
        ) : (
          data && (
            <p>
              {data.pet} redeemed for {petName} · {data.household} redeemed for
              your household
            </p>
          )
        )}
      </div>
      <div className="pawsPortOfferSections">
        <ClaimHistory key={petId} petId={petId} petName={petName} />
        <ClaimHistory />
      </div>
    </>
  );
}
