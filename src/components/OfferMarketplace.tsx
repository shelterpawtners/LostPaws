import {
  Fragment,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Link, useSearchParams, useParams } from "react-router-dom";
import {
  BadgeCheck,
  LayoutGrid,
  List,
  Map as MapIcon,
  MapPin,
  Search,
  X,
} from "lucide-react";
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
import {
  CertifiedLockedNotice,
  useCertifiedLock,
} from "./marketplace/CertifiedLockedNotice";
import {
  GivingFirstNotice,
  useGivingBackOfferIds,
} from "./giving/OfferGiveBack";
import { givingFirst } from "../lib/giveback";
import {
  marketSortLabels,
  matchesOfferFilters,
  placeLabels,
  rewardLabels,
  sortOffers,
  type MarketSort,
  type PlaceFilter,
  type RewardFilter,
} from "../lib/offer-sort";
import { isInStore, shopPlace, useOfferAddresses } from "../lib/shop-address";
import { useOfferPrices } from "../lib/offer-price";
import { useRecordOfferOpen } from "../lib/offer-opened";
import { useCityOfferIds } from "../lib/city-offers";
const CityMap = lazy(() => import("./marketplace/CityMap"));
import "../marketplace.css";
import "../marketplace-flagship.css";
import "../marketplace-premium.css";
import "../marketplace-launch-density.css";

import { isPhone, PHONE_QUERY } from "../lib/use-phone";

const offerUuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function usePhone() {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia?.(PHONE_QUERY);
      query?.addEventListener("change", changed);
      return () => query?.removeEventListener("change", changed);
    },
    isPhone,
    () => false,
  );
}

const noAddresses: never[] = [];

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
  const [sort, setSort] = useState<MarketSort>("ending");
  const [reward, setReward] = useState<RewardFilter>("any");
  const [place, setPlace] = useState<PlaceFilter>("any");
  const [view, setView] = useState<"grid" | "list">("grid");
  const certifiedOnly = listing && params.get("audience") === "certified";
  function showCertified(next: boolean) {
    const changed = new URLSearchParams(params);
    if (next) changed.set("audience", "certified");
    else changed.delete("audience");
    setParams(changed);
  }
  // A community page links here to show one city's businesses.
  const {
    place: town,
    ids: townIds,
    retry: retryTown,
  } = useCityOfferIds(
    listing ? params.get("city") : null,
    listing ? params.get("state") : null,
  );
  function showEverywhere() {
    const changed = new URLSearchParams(params);
    changed.delete("city");
    changed.delete("state");
    setParams(changed);
  }
  // The map covers Royal Oak and a mile around it, so it shows every listed
  // offer in that area, including shops just over the city line.
  const mapAllowed =
    listing &&
    (!town ||
      (town.city.toLowerCase() === "royal oak" &&
        town.region.toUpperCase() === "MI"));
  const mapView = mapAllowed && params.get("view") === "map";
  function showMap(next: boolean) {
    const changed = new URLSearchParams(params);
    if (next) changed.set("view", "map");
    else changed.delete("view");
    setParams(changed);
  }
  const givingIds = useGivingBackOfferIds(
    useMemo(() => (offers ?? []).map((offer) => offer.offer_id), [offers]),
  );
  const prices = useOfferPrices((offers ?? []).map((offer) => offer.offer_id));
  useRecordOfferOpen(
    offers?.find(({ offer_id }) => offer_id === offerId?.toLowerCase())
      ?.offer_id,
    claimUserId,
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
    const sorted = sortOffers(
      (offers ?? [])
        .filter(
          (offer) =>
            mapView ||
            !town ||
            (townIds instanceof Set && townIds.has(offer.offer_id)),
        )
        .filter((offer) => !certifiedOnly || !!offer.certified_benefit)
        .filter((offer) => matchesOfferFilters(offer, reward, place))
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
      certifiedOnly,
    );
    return givingFirst(sorted, givingIds);
  }, [
    offers,
    query,
    sort,
    reward,
    place,
    certifiedOnly,
    givingIds,
    town,
    townIds,
    mapView,
  ]);
  const narrowed = reward !== "any" || place !== "any";
  function clearFilters() {
    setQuery("");
    setReward("any");
    setPlace("any");
  }
  const anyGiving = visible.some((offer) => givingIds.has(offer.offer_id));
  const lock = useCertifiedLock(claimUserId, listing);
  // On phones offers lead: the locked notice follows the first one, unless the
  // Guardian asked for Certified rewards or there is no offer to lead with.
  const noticeAmongOffers = usePhone() && !certifiedOnly;
  const noticeOnTop =
    !noticeAmongOffers || (!loading && (failed || !visible.length));

  const busy = loading || (!!town && townIds === undefined);
  const broken = failed || townIds === "error";

  const state = busy ? (
    <StateBlock
      state="loading"
      title={offerId ? "Loading offer…" : "Loading current offers…"}
    />
  ) : broken ? (
    <StateBlock
      state="error"
      title="We couldn’t load current offers."
      retry={() => {
        if (failed) retry();
        if (townIds === "error") retryTown();
      }}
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
                  price={prices.get(offer.offer_id)}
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
      {noticeOnTop && <CertifiedLockedNotice status={lock} />}
      {town && (
        <button
          type="button"
          className="marketButton marketButtonSecondary marketTown"
          onClick={showEverywhere}
        >
          <MapPin aria-hidden="true" /> {town.city}, {town.region}
          <X aria-hidden="true" />
          <span className="srOnly">. Show offers from everywhere</span>
        </button>
      )}
      {linkedEvent !== undefined && (
        <Link className="marketButton marketButtonSecondary" to="/marketplace">
          Browse all current offers
        </Link>
      )}
      {mapAllowed && (
        <div
          className="marketView marketMapSwitch"
          role="group"
          aria-label="List or map"
        >
          <button
            type="button"
            className="marketButton marketButtonSecondary"
            aria-pressed={!mapView}
            onClick={() => showMap(false)}
          >
            <List aria-hidden="true" /> List
          </button>
          <button
            type="button"
            className="marketButton marketButtonSecondary"
            aria-pressed={mapView}
            onClick={() => showMap(true)}
          >
            <MapIcon aria-hidden="true" /> Map
          </button>
        </div>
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
                onChange={(event) => setSort(event.target.value as MarketSort)}
              >
                {Object.entries(marketSortLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {sort === "value" && (
              <p className="marketSheetNote">
                Percent off first, then money off, buy and get, and free items.
                Different kinds are not compared.
              </p>
            )}
            <label>
              Reward type
              <select
                value={reward}
                onChange={(event) =>
                  setReward(event.target.value as RewardFilter)
                }
              >
                {Object.entries(rewardLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Where to use
              <select
                value={place}
                onChange={(event) =>
                  setPlace(event.target.value as PlaceFilter)
                }
              >
                {Object.entries(placeLabels).map(([value, label]) => (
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
            {(query || narrowed) && (
              <button
                type="button"
                className="marketButton marketButtonSecondary"
                onClick={clearFilters}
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
            {town && !mapView && ` in ${town.city}`}
            {narrowed && " · filtered"}
          </p>
          {mapView ? (
            <Suspense fallback={<p role="status">Loading the map…</p>}>
              <CityMap
                offers={visible.map((offer) => ({
                  id: offer.offer_id,
                  title: offer.title,
                  business: offer.business_name,
                  addresses: addresses.get(offer.offer_id) ?? noAddresses,
                }))}
              />
            </Suspense>
          ) : !offers?.length ? (
            <StateBlock
              state="empty"
              title={
                linkedEvent !== undefined
                  ? "No current offers for this event"
                  : audience === "rave"
                    ? "No current offers for Human Guardians"
                    : audience === "pet"
                      ? "No current offers for your pet"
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
          ) : town &&
            !visible.length &&
            !certifiedOnly &&
            !narrowed &&
            !query.trim() ? (
            <StateBlock
              state="empty"
              title={`No current offers in ${town.city} yet`}
            >
              <button
                type="button"
                className="marketButton marketButtonSecondary"
                onClick={showEverywhere}
              >
                Show offers from everywhere
              </button>
            </StateBlock>
          ) : !visible.length && certifiedOnly && !narrowed && !query.trim() ? (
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
              title={
                narrowed
                  ? "No current offers match these filters."
                  : "No current offers match that search."
              }
            >
              <button
                type="button"
                className="marketButton marketButtonSecondary"
                onClick={clearFilters}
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
                {visible.map((offer, index) => (
                  <Fragment key={offer.offer_id}>
                    <MarketplaceOfferCard
                      offer={offer}
                      givesBack={givingIds.has(offer.offer_id)}
                      place={shopPlace(addresses.get(offer.offer_id))}
                      price={prices.get(offer.offer_id)}
                    />
                    {index === 0 && noticeAmongOffers && (
                      <CertifiedLockedNotice status={lock} heading="h3" />
                    )}
                  </Fragment>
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
