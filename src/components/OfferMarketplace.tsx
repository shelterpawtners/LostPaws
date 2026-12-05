import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams, useParams } from "react-router-dom";
import { LayoutGrid, List, Search } from "lucide-react";
import { supabase as db } from "../lib/supabase";
import { OfferCard, type PublicOffer } from "./OfferCard";
import { benefitDescription } from "../lib/offer-benefits";
import {
  marketSideFromAudience,
  structuredScopeLabel,
  type PublicStructuredOffer,
} from "../lib/marketplace-offers";
import {
  audienceFromChannelParam,
  channelParamFromAudience,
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
  categoryLabel,
  isPublicResource,
  listingLabel,
  MarketplaceOfferCard,
  MarketplaceOfferDetail,
  StructuredMarketplaceOfferDetail,
  type MarketplaceListing,
} from "./marketplace/MarketplaceOffer";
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

type LegacyOfferState = {
  offers: PublicOffer[];
  channelUnavailable: boolean;
  eventUnavailable: boolean;
};
type OfferState = LegacyOfferState & { structured: PublicStructuredOffer[] };
type LoadResult = { key: string; data?: OfferState };

async function loadLegacyOffers(
  client: NonNullable<typeof db>,
  organizationId: string | null,
  channel: "pet" | "rave" | null,
  eventId: string | null,
): Promise<LegacyOfferState> {
  const args = { p_organization_id: organizationId };
  const scoped = await client.rpc("public_active_offers", {
    ...args,
    p_channel: channel,
    p_event_id: eventId,
  });
  const asOffers = (data: unknown) => (data || []) as PublicOffer[];
  if (!scoped.error)
    return {
      offers: asOffers(scoped.data),
      channelUnavailable: false,
      eventUnavailable: false,
    };

  // Existing deployments may expose only an earlier signature.
  if (!["PGRST202", "42883"].includes(scoped.error.code)) throw scoped.error;
  const withoutEvent = await client.rpc("public_active_offers", {
    ...args,
    p_channel: channel,
  });
  if (!withoutEvent.error)
    return {
      offers: asOffers(withoutEvent.data),
      channelUnavailable: false,
      eventUnavailable: !!eventId,
    };

  if (!["PGRST202", "42883"].includes(withoutEvent.error.code))
    throw withoutEvent.error;
  const legacy = await client.rpc("public_active_offers", args);
  if (legacy.error) throw legacy.error;
  return {
    offers: asOffers(legacy.data),
    channelUnavailable: !!channel,
    eventUnavailable: !!eventId,
  };
}

async function loadStructuredOffers(
  client: NonNullable<typeof db>,
  organizationId: string | null,
  audience: MarketplaceAudience,
  offerId: string | undefined,
): Promise<PublicStructuredOffer[]> {
  if (offerId && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(offerId))
    return [];

  const request = client.rpc("public_structured_offers", {
    p_organization_id: organizationId,
    p_market_side: marketSideFromAudience(audience),
  });
  const { data, error } = await (offerId
    ? request.eq("offer_id", offerId)
    : request);
  if (error) throw error;
  return data || [];
}

function usePublicOffers(
  organizationId: string | undefined,
  audience: MarketplaceAudience,
  eventId: string | undefined,
  offerId: string | undefined,
  structuredOfferId: string | undefined,
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<LoadResult>();
  const key = JSON.stringify([
    organizationId,
    audience,
    eventId,
    offerId,
    structuredOfferId,
    attempt,
  ]);
  useEffect(() => {
    if (!db) return;
    let current = true;
    const legacy = structuredOfferId
      ? { offers: [], channelUnavailable: false, eventUnavailable: false }
      : loadLegacyOffers(
          db,
          organizationId || null,
          channelParamFromAudience(audience),
          eventId || null,
        );
    // Structured offers have no event association in the public contract.
    const structured =
      offerId || eventId
        ? []
        : loadStructuredOffers(
            db,
            organizationId || null,
            audience,
            structuredOfferId,
          );
    void Promise.all([legacy, structured]).then(
      ([legacyData, structuredData]) => {
        if (current)
          setResult({
            key,
            data: { ...legacyData, structured: structuredData },
          });
      },
      () => {
        if (current) setResult({ key });
      },
    );
    return () => {
      current = false;
    };
  }, [key, organizationId, audience, eventId, offerId, structuredOfferId]);

  return {
    data: result?.key === key ? result.data : undefined,
    loading: !!db && result?.key !== key,
    failed: !db || (result?.key === key && !result.data),
    retry: () => setAttempt((count) => count + 1),
  };
}

function EmbedOffers({ data, event }: { data: OfferState; event: boolean }) {
  const headingId = event ? "event-offers-heading" : "provider-offers-heading";
  return (
    <section className="marketplaceEmbedded" aria-labelledby={headingId}>
      <div className="marketplaceEmbeddedHeading">
        <span className="eyebrow">Current offers</span>
        <h2 id={headingId}>
          {event ? "Offers for this event" : "Offers from this provider"}
        </h2>
      </div>
      {event && data.eventUnavailable && (
        <p className="marketplaceFilterNotice" role="status">
          Event filtering is not available on this deployment yet, so every
          current offer is shown.
        </p>
      )}
      {data.offers.length || data.structured.length ? (
        <div className="marketplaceCardGrid marketplaceEmbeddedGrid">
          {data.structured.map((offer) => (
            <div
              key={offer.offer_id}
              className="marketJ1"
              data-side={offer.market_side}
            >
              <MarketplaceOfferCard listing={{ source: "structured", offer }} />
            </div>
          ))}
          {data.offers.map((offer) => (
            <OfferCard key={offer.offer_id} offer={offer} concept="value" />
          ))}
        </div>
      ) : (
        <div className="marketplaceEmpty">
          {event ? (
            <>
              <h3>No offers are attached to this event yet.</h3>
              <p>Check back as vendors publish event-specific listings.</p>
            </>
          ) : (
            <>
              <h3>No current offers are available from this provider.</h3>
              <p>Check back as listings are published or updated.</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function sortedBy(offers: MarketplaceListing[], sort: SortKey) {
  const timestamp = (value: string | null, fallback: number) =>
    value ? Date.parse(value) : fallback;
  const newest = (listing: MarketplaceListing) =>
    listing.source === "structured"
      ? listing.offer.published_at
      : listing.offer.starts_at;
  return [...offers].sort((a, b) => {
    const first = a.offer;
    const second = b.offer;
    if (sort === "provider")
      return (first.business_name || "").localeCompare(
        second.business_name || "",
      );
    if (sort === "title")
      return (first.title || "").localeCompare(second.title || "");
    if (sort === "newest")
      return timestamp(newest(b), 0) - timestamp(newest(a), 0);
    return (
      timestamp(first.ends_at, Infinity) - timestamp(second.ends_at, Infinity)
    );
  });
}

function ListingGroup({
  heading,
  id,
  offers,
  view,
  children,
}: {
  heading: string;
  id: string;
  offers: MarketplaceListing[];
  view: "grid" | "list";
  children?: React.ReactNode;
}) {
  if (!offers.length) return null;
  return (
    <section className="marketListingGroup" aria-labelledby={id}>
      <h2 id={id}>{heading}</h2>
      {children}
      <div
        className={
          "marketListingGrid" +
          (view === "list" ? " marketListingGridList" : "")
        }
      >
        {offers.map((listing) => (
          <MarketplaceOfferCard
            key={listing.offer.offer_id}
            listing={listing}
          />
        ))}
      </div>
    </section>
  );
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
  const { offerId, structuredOfferId } = useParams();
  const detail = !!(offerId || structuredOfferId);
  const [params, setParams] = useSearchParams();
  const listing = !detail && !eventId && !organizationId;
  const fromLink = params.get("channel");
  const linkedEvent = listing ? params.get("event") || undefined : undefined;
  const audience =
    fromLink !== null
      ? audienceFromChannelParam(fromLink)
      : listing && !linkedEvent
        ? readMarketplaceAudience()
        : "all";
  const { data, loading, failed, retry } = usePublicOffers(
    organizationId,
    detail ? "all" : audience,
    eventId || linkedEvent,
    offerId,
    structuredOfferId,
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState<SortKey>("ending");
  const [view, setView] = useState<"grid" | "list">("grid");
  const showFilters = !!(query || category || kind);

  const visible = useMemo(() => {
    const search = query.trim().toLowerCase();
    const all: MarketplaceListing[] = [
      ...(data?.structured || []).map((offer) => ({
        source: "structured" as const,
        offer,
      })),
      ...(data?.offers || []).map((offer) => ({
        source: "legacy" as const,
        offer,
      })),
    ];
    return sortedBy(
      all.filter((entry) => {
        const { offer } = entry;
        const legacy = entry.source === "legacy" ? entry.offer : undefined;
        const structured =
          entry.source === "structured" ? entry.offer : undefined;
        const classification = legacy?.classification ?? "partner_published";
        if (category && category !== legacy?.category) return false;
        if (kind && kind !== classification) return false;
        return (
          !search ||
          [
            offer.title,
            offer.summary,
            offer.business_name,
            offer.terms,
            legacy?.category && categoryLabel(legacy.category),
            listingLabel(classification),
            legacy?.eligibility,
            structured && structuredScopeLabel(structured),
            structured && benefitDescription(structured.standard_benefit),
            structured && benefitDescription(structured.certified_benefit),
            ...(offer.applicability || []).map(categoryLabel),
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(search)
        );
      }),
      sort,
    );
  }, [data, query, category, kind, sort]);

  function clearFilters() {
    setQuery("");
    setCategory("");
    setKind("");
  }

  function chooseAudience(next: MarketplaceAudience) {
    storeMarketplaceAudience(next);
    setCategory("");
    setKind("");
    const changed = new URLSearchParams(params);
    changed.set("channel", next);
    setParams(changed);
  }

  const loadingState = (
    <StateBlock
      state="loading"
      title={detail ? "Loading offer…" : "Loading current offers…"}
    />
  );
  const errorState = (
    <StateBlock
      state="error"
      title="We couldn’t load current offers."
      retry={retry}
    />
  );

  if (!listing) {
    if (loading || failed || !data) {
      return (
        <div className="marketJ1 shell">
          {loading ? loadingState : errorState}
        </div>
      );
    }
    if (!detail) return <EmbedOffers data={data} event={!!eventId} />;
    const structured = data.structured.find(
      (item) => item.offer_id === structuredOfferId?.toLowerCase(),
    );
    if (structured)
      return <StructuredMarketplaceOfferDetail offer={structured} />;
    const offer = data.offers.find((item) => item.offer_id === offerId);
    if (offer)
      return (
        <MarketplaceOfferDetail
          key={JSON.stringify([offer.offer_id, claimUserId, recoverySession])}
          offer={offer}
          claimUserId={claimUserId}
          authLoading={authLoading}
          recoverySession={recoverySession}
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

  const categories = [
    ...new Set(
      (data?.offers || []).flatMap((o) => (o.category ? [o.category] : [])),
    ),
  ].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b)));
  const kinds = [
    ...new Set([
      ...(data?.offers || []).map((o) => o.classification).filter(Boolean),
      ...(data?.structured.length ? ["partner_published"] : []),
    ]),
  ];
  const side = marketSideFromAudience(audience) ?? undefined;
  const resources = visible.filter(
    (entry) => entry.source === "legacy" && isPublicResource(entry.offer),
  );
  const partners = visible.filter((entry) => !resources.includes(entry));

  return (
    <section
      className="marketJ1 marketBrowse shell"
      data-side={side}
      data-marketplace-concept="compact"
    >
      <div className="marketBrowseHead">
        <h1>Marketplace</h1>
        <ChannelSwitch value={audience} onChange={chooseAudience} />
      </div>
      {audience === "rave" && (
        <p className="marketAudienceNote">
          For People includes People offers, RAVE Shelter listings and shared
          offers.
        </p>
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
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">All categories</option>
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {categoryLabel(item)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Listing type
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">All listing types</option>
                {kinds.map((item) => (
                  <option key={item} value={item}>
                    {listingLabel(item)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sort by
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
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
            {showFilters && (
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
      {categories.length > 0 && !failed && (
        <div
          className="marketCategoryRail"
          role="group"
          aria-label="Offer categories"
        >
          <button
            type="button"
            aria-pressed={!category}
            onClick={() => setCategory("")}
          >
            All categories
          </button>
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={category === item}
              onClick={() => setCategory(category === item ? "" : item)}
            >
              {categoryLabel(item)}
            </button>
          ))}
        </div>
      )}
      {linkedEvent && (
        <div className="marketScope">
          <span>
            {data?.eventUnavailable
              ? "Event filtering is unavailable. Showing current offers."
              : "Showing offers for this event only."}
          </span>
          <button
            type="button"
            className="marketButton marketButtonSecondary"
            onClick={() => {
              const changed = new URLSearchParams(params);
              changed.delete("event");
              setParams(changed);
            }}
          >
            Clear event filter
          </button>
        </div>
      )}
      {data?.channelUnavailable && (
        <p className="marketDisclosure" role="status">
          Audience filtering is unavailable. Showing all current offers.
        </p>
      )}
      {loading
        ? loadingState
        : failed
          ? errorState
          : data && (
              <>
                <p
                  className="marketResultCount marketCompactCount"
                  role="status"
                >
                  {visible.length}{" "}
                  {visible.length === 1 ? "listing" : "listings"}
                </p>
                {!data.offers.length && !data.structured.length ? (
                  <StateBlock
                    state="empty"
                    title={
                      audience === "rave"
                        ? "No current offers for people"
                        : audience === "pet"
                          ? "No current offers for pets"
                          : "No current offers yet"
                    }
                  >
                    <p>
                      {linkedEvent
                        ? "Check back for new listings from this event."
                        : "Check back as businesses publish offers."}
                    </p>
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
                ) : !visible.length ? (
                  <StateBlock
                    state="empty"
                    title="No current offers match that search."
                  >
                    <p>Try a different search or clear your filters.</p>
                    <button
                      type="button"
                      className="marketButton marketButtonSecondary"
                      onClick={clearFilters}
                    >
                      Clear filters
                    </button>
                  </StateBlock>
                ) : (
                  <>
                    <ListingGroup
                      heading="Partner offers"
                      id="market-partner-offers"
                      offers={partners}
                      view={view}
                    />
                    <ListingGroup
                      heading="Public programs and resources"
                      id="market-public-programs"
                      offers={resources}
                      view={view}
                    >
                      <p className="marketSecondary">
                        Independent providers set their own terms and
                        eligibility.
                      </p>
                    </ListingGroup>
                  </>
                )}
              </>
            )}
      <aside className="marketTrust" aria-label="About Marketplace listings">
        <p>
          Public programs and community resources are independently listed.
          Listing them does not mean ShelterPawtners partners with or endorses
          their providers.
        </p>
        <p>
          Advertised savings are provided by the source and are unverified by
          ShelterPawtners.
        </p>
        <p>Partner offers name the business responsible.</p>
        <Link className="marketSource" to="/support">
          Report a listing
        </Link>
      </aside>
    </section>
  );
}
