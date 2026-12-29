import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams, useParams } from "react-router-dom";
import { BadgeCheck, LayoutGrid, List, Search } from "lucide-react";
import { supabase } from "../lib/supabase";
import { benefitDescription } from "../lib/offer-benefits";
import {
  marketSideFromAudience,
  structuredScopeLabel,
  type PublicStructuredOffer,
} from "../lib/marketplace-offers";
import {
  audienceFromChannelParam,
  readMarketplaceAudience,
  storeMarketplaceAudience,
  type MarketplaceAudience,
} from "../lib/marketplace-audience";
import {
  ChannelSwitch,
  ChoiceSheet,
  StateBlock,
} from "./marketplace/MarketplacePrimitives";
import {
  MarketplaceOfferCard,
  MarketplaceOfferDetail,
} from "./marketplace/MarketplaceOffer";
import { CertifiedLockedNotice } from "./marketplace/CertifiedLockedNotice";
import {
  GivingFirstNotice,
  useGivingBackOfferIds,
} from "./giving/OfferGiveBack";
import { givingFirst } from "../lib/giveback";
import { isInStore, shopPlace, useOfferAddresses } from "../lib/shop-address";
import "../marketplace.css";
import "../marketplace-flagship.css";
import "../marketplace-premium.css";
import "../marketplace-launch-density.css";

const sortLabels = {
  ending: "Ending first",
  newest: "Newest",
  provider: "Provider A–Z",
  title: "Title A–Z",
} as const;
type SortKey = keyof typeof sortLabels;
const offerUuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function usePublicOffers(
  organizationId: string | undefined,
  audience: MarketplaceAudience,
  offerId: string | undefined,
  eventId: string | undefined,
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    offers?: PublicStructuredOffer[];
  }>();
  const key = JSON.stringify([
    organizationId,
    audience,
    offerId,
    eventId,
    attempt,
  ]);
  const unavailable =
    (eventId !== undefined && !offerUuid.test(eventId)) ||
    (!!offerId && !offerUuid.test(offerId));
  useEffect(() => {
    if (!supabase || unavailable) return;
    const request = supabase.rpc("public_structured_offers", {
      p_organization_id: organizationId ?? null,
      p_market_side: marketSideFromAudience(audience),
      ...(eventId ? { p_event_id: eventId } : {}),
    });
    let current = true;
    void Promise.resolve(
      offerId ? request.eq("offer_id", offerId) : request,
    ).then(
      ({ data, error }) => {
        if (current)
          setResult({ key, offers: error ? undefined : (data ?? []) });
      },
      () => {
        if (current) setResult({ key });
      },
    );
    return () => {
      current = false;
    };
  }, [key, organizationId, audience, offerId, eventId, unavailable]);

  return {
    offers: unavailable ? [] : result?.key === key ? result.offers : undefined,
    loading: !unavailable && !!supabase && result?.key !== key,
    failed:
      !unavailable && (!supabase || (result?.key === key && !result.offers)),
    retry: () => setAttempt((count) => count + 1),
  };
}

function sortedBy(offers: PublicStructuredOffer[], sort: SortKey) {
  const timestamp = (value: string | null, fallback: number) =>
    value ? Date.parse(value) : fallback;
  return [...offers].sort((first, second) => {
    if (sort === "provider")
      return first.business_name.localeCompare(second.business_name);
    if (sort === "title") return first.title.localeCompare(second.title);
    if (sort === "newest")
      return (
        timestamp(second.published_at, 0) - timestamp(first.published_at, 0)
      );
    return (
      timestamp(first.ends_at, Infinity) - timestamp(second.ends_at, Infinity)
    );
  });
}

export function OfferMarketplace({
  organizationId,
  eventId,
  claimUserId,
  authLoading = false,
  recoverySession = false,
}: {
  organizationId?: string;
  eventId?: string;
  claimUserId?: string;
  authLoading?: boolean;
  recoverySession?: boolean;
}) {
  const { offerId: legacyId, structuredOfferId } = useParams();
  const offerId = structuredOfferId ?? legacyId;
  const [params, setParams] = useSearchParams();
  const listing = !offerId && !eventId && !organizationId;
  const linkedEvent = listing ? (params.get("event") ?? undefined) : undefined;
  const audience = params.has("channel")
    ? audienceFromChannelParam(params.get("channel"))
    : listing && linkedEvent === undefined
      ? readMarketplaceAudience()
      : "all";
  const { offers, loading, failed, retry } = usePublicOffers(
    organizationId,
    offerId ? "all" : audience,
    offerId,
    eventId ?? linkedEvent,
  );
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("ending");
  const [view, setView] = useState<"grid" | "list">("grid");
  const certifiedOnly = listing && params.get("audience") === "certified";
  function showCertified(next: boolean) {
    const changed = new URLSearchParams(params);
    if (next) changed.set("audience", "certified");
    else changed.delete("audience");
    setParams(changed);
  }
  const givingIds = useGivingBackOfferIds(
    useMemo(() => (offers ?? []).map((offer) => offer.offer_id), [offers]),
  );
  // The offer page and a business's own profile show the full address instead.
  const addresses = useOfferAddresses(
    listing
      ? (offers ?? [])
          .filter((offer) => isInStore(offer.applicability))
          .map((offer) => offer.offer_id)
      : [],
  );
  const visible = useMemo(() => {
    const search = query.trim().toLowerCase();
    // Disclosed placement (issue 583): giving offers first, then the chosen sort.
    const sorted = sortedBy(
      (offers ?? [])
        .filter((offer) => !certifiedOnly || !!offer.certified_benefit)
        .filter(
          (offer) =>
            !search ||
            [
              offer.title,
              offer.summary,
              offer.business_name,
              offer.terms,
              structuredScopeLabel(offer),
              benefitDescription(offer.standard_benefit),
              benefitDescription(offer.certified_benefit),
              ...offer.applicability.map((value) => value.replaceAll("_", " ")),
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(search),
        ),
      sort,
    );
    return givingFirst(sorted, givingIds);
  }, [offers, query, sort, certifiedOnly, givingIds]);
  const anyGiving = visible.some((offer) => givingIds.has(offer.offer_id));

  const state = loading ? (
    <StateBlock
      state="loading"
      title={offerId ? "Loading offer…" : "Loading current offers…"}
    />
  ) : failed ? (
    <StateBlock
      state="error"
      title="We couldn’t load current offers."
      retry={retry}
    />
  ) : null;

  if (offerId) {
    if (state) return <div className="marketJ1 shell">{state}</div>;
    const offer = offers?.find(
      ({ offer_id }) => offer_id === offerId.toLowerCase(),
    );
    if (offer)
      return (
        <MarketplaceOfferDetail
          key={JSON.stringify([
            offer.offer_version_id,
            claimUserId,
            recoverySession,
          ])}
          offer={offer}
          claimUserId={claimUserId}
          authLoading={authLoading}
          recoverySession={recoverySession}
          refreshOffer={retry}
        />
      );
    return (
      <section className="marketJ1 marketDetail shell">
        <Link className="marketBack" to="/marketplace">
          ← Marketplace
        </Link>
        <h1>Offer unavailable</h1>
        <p>This offer may have ended, or it may no longer be published.</p>
      </section>
    );
  }

  if (eventId || organizationId) {
    return (
      <section
        className="marketJ1 marketplaceEmbedded"
        aria-labelledby="embedded-offers-heading"
      >
        <div className="marketplaceEmbeddedHeading">
          <h2 id="embedded-offers-heading">
            {eventId ? "Offers for this event" : "Offers from this provider"}
          </h2>
        </div>
        {state ??
          (offers?.length ? (
            <div className="marketplaceCardGrid marketplaceEmbeddedGrid">
              {offers.map((offer) => (
                <MarketplaceOfferCard
                  key={offer.offer_id}
                  offer={offer}
                  linkProvider={!organizationId}
                />
              ))}
            </div>
          ) : (
            <p>
              {eventId
                ? "Event-specific offers are currently unavailable."
                : "No current offers are available from this provider."}
            </p>
          ))}
      </section>
    );
  }

  return (
    <section
      className="marketJ1 marketBrowse shell"
      data-side={marketSideFromAudience(audience) ?? undefined}
      data-marketplace-concept="compact"
    >
      <div className="marketBrowseHead">
        <h1>Shelter Saver Marketplace</h1>
        <ChannelSwitch
          value={audience}
          onChange={(next) => {
            storeMarketplaceAudience(next);
            const changed = new URLSearchParams(params);
            changed.set("channel", next);
            setParams(changed);
          }}
        />
      </div>
      <button
        type="button"
        className="marketButton marketButtonSecondary marketCertified"
        aria-pressed={certifiedOnly}
        onClick={() => showCertified(!certifiedOnly)}
      >
        <BadgeCheck aria-hidden="true" /> Certified Shelter Pet rewards
      </button>
      <CertifiedLockedNotice userId={claimUserId} />
      {linkedEvent !== undefined && (
        <Link className="marketButton marketButtonSecondary" to="/marketplace">
          Browse all current offers
        </Link>
      )}
      <div className="marketSearchBar">
        <label className="marketSearch">
          <Search aria-hidden="true" />
          <span className="srOnly">Search current offers</span>
          <input
            value={query}
            type="search"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search offers"
          />
        </label>
        <ChoiceSheet label="Filters and sort">
          <div className="marketSheetFields">
            <label>
              Sort by
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as SortKey)}
              >
                {Object.entries(sortLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div
              className="marketView"
              role="group"
              aria-label="Marketplace view"
            >
              <button
                type="button"
                className="marketButton marketButtonSecondary"
                aria-pressed={view === "grid"}
                onClick={() => setView("grid")}
              >
                <LayoutGrid aria-hidden="true" /> Grid
              </button>
              <button
                type="button"
                className="marketButton marketButtonSecondary"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                <List aria-hidden="true" /> List
              </button>
            </div>
            {query && (
              <button
                type="button"
                className="marketButton marketButtonSecondary"
                onClick={() => setQuery("")}
              >
                Clear filters
              </button>
            )}
          </div>
        </ChoiceSheet>
      </div>
      {state ?? (
        <>
          <p className="marketResultCount marketCompactCount" role="status">
            {visible.length} {visible.length === 1 ? "listing" : "listings"}
          </p>
          {!offers?.length ? (
            <StateBlock
              state="empty"
              title={
                linkedEvent !== undefined
                  ? "No current offers for this event"
                  : audience === "rave"
                    ? "No current offers for people"
                    : audience === "pet"
                      ? "No current offers for pets"
                      : "No current offers yet"
              }
            >
              <p>Check back as businesses publish offers.</p>
              <Link
                className="marketButton marketButtonSecondary"
                to={
                  audience === "rave"
                    ? "/register?type=rave_vendor"
                    : "/register?type=petbiz"
                }
              >
                List your business
              </Link>
            </StateBlock>
          ) : !visible.length && certifiedOnly && !query.trim() ? (
            <StateBlock
              state="empty"
              title="No current offers with a Certified Shelter Pet reward."
            >
              <button
                type="button"
                className="marketButton marketButtonSecondary"
                onClick={() => showCertified(false)}
              >
                Show all offers
              </button>
            </StateBlock>
          ) : !visible.length ? (
            <StateBlock
              state="empty"
              title="No current offers match that search."
            >
              <button
                type="button"
                className="marketButton marketButtonSecondary"
                onClick={() => setQuery("")}
              >
                Clear filters
              </button>
            </StateBlock>
          ) : (
            <section
              className="marketListingGroup"
              aria-labelledby="market-partner-offers"
            >
              <h2 id="market-partner-offers">Pawtner offers</h2>
              {anyGiving && <GivingFirstNotice />}
              <div
                className={
                  "marketListingGrid" +
                  (view === "list" ? " marketListingGridList" : "")
                }
              >
                {visible.map((offer) => (
                  <MarketplaceOfferCard
                    key={offer.offer_id}
                    offer={offer}
                    givesBack={givingIds.has(offer.offer_id)}
                    place={shopPlace(addresses.get(offer.offer_id))}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
      <aside className="marketTrust" aria-label="About Marketplace listings">
        <p>
          Businesses provide the advertised savings and set their own terms.
          ShelterPawtners has not verified the advertised savings.
        </p>
        <Link className="marketSource" to="/support">
          Report a listing
        </Link>
      </aside>
    </section>
  );
}
