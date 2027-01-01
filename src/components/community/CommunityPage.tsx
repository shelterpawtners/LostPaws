/**
 * Community landing template (owner ask 2026-12-17). One page for every city
 * or neighborhood program: the community ShelterCARD with its local shelter,
 * offers that give back to that shelter, local offers, the Pawtners taking
 * part, local pet events, how ShelterPawtners helps and why community matters.
 * Every fact comes from a public read; a section with no data says so plainly
 * and points somewhere useful. Nothing here invents an event, sponsor, figure
 * or affiliation (docs/design/CONTENT-STANDARDS.md, SHELTER-PRELOAD CB15).
 */
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  ChevronDown,
  HeartHandshake,
  MapPin,
  PawPrint,
  Store,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "../../design/ui";
import {
  cityMarketplacePath,
  communityCardModel,
  communityPath,
  howWeHelp,
  isCommunitySlug,
  shelterHasJoined,
  whyCommunity,
} from "../../lib/communities";
import { formatEventWhen, formatEventWhere } from "../../lib/events";
import { giveBackComingSoon } from "../../lib/giveback";
import {
  publicStructuredOfferPath,
  type PublicStructuredOffer,
} from "../../lib/marketplace-offers";
import { listingCopy } from "../../lib/directory-listings";
import { supabase } from "../../lib/supabase";
import { isPhone } from "../../lib/use-phone";
import { directoryListingPath } from "../DirectoryListingDetail";
import { LoadingState } from "../LoadingState";
import { BusinessIdentity } from "../marketplace/BusinessIdentity";
import { MarketplaceOfferCard } from "../marketplace/MarketplaceOffer";
import { useOfferPrices } from "../../lib/offer-price";
import { CommunityCardDemo } from "./CommunityCardDemo";
import { CommunityShelterCard } from "./CommunityShelterCard";
import {
  useCommunity,
  useCommunityEvents,
  useCommunityOffers,
  useCommunityParticipants,
  useCommunityShelter,
  useShelterGiveBackOffers,
  type CommunityIdentity,
  type CommunityShelter,
  type Loaded,
} from "./useCommunityData";
import "./community.css";

/** How many offers the landing page shows; the rest are in the Marketplace. */
const OFFER_PREVIEW = 3;
/** How many Pawtners the landing page shows before "See all". */
const PAWTNER_PREVIEW = 8;

const newest = (offers: PublicStructuredOffer[]) =>
  [...offers]
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""))
    .slice(0, OFFER_PREVIEW);

/** Long reading that starts closed on a phone, so the page is quicker to scan. */
function ReadingBlock({
  id,
  title,
  className,
  children,
}: {
  id: string;
  title: string;
  className: string;
  children: ReactNode;
}) {
  const [startsClosed] = useState(isPhone);
  return (
    <section className={"communityBlock " + className} aria-labelledby={id}>
      {startsClosed ? (
        <details className="communityDisclosure">
          <summary>
            <h2 id={id}>{title}</h2>
            <ChevronDown aria-hidden="true" />
          </summary>
          {children}
        </details>
      ) : (
        <>
          <SectionHead id={id} title={title} />
          {children}
        </>
      )}
    </section>
  );
}

function RetryState({
  title,
  onRetry,
  children,
  headingLevel = 3,
}: {
  title: string;
  onRetry: () => void;
  children?: ReactNode;
  headingLevel?: 2 | 3;
}) {
  return (
    <div role="status">
      <EmptyState
        headingLevel={headingLevel}
        title={title}
        action={
          <Button variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        }
      >
        {children}
      </EmptyState>
    </div>
  );
}

function SectionHead({
  id,
  title,
  lead,
  tabIndex,
}: {
  id: string;
  title: string;
  lead?: ReactNode;
  tabIndex?: number;
}) {
  return (
    <div className="communitySectionHead">
      <h2 id={id} tabIndex={tabIndex}>
        {title}
      </h2>
      {lead && <p>{lead}</p>}
    </div>
  );
}

/** `/communities/:slug`. Royal Oak keeps `/royal-oak` (redirected in main). */
export function CommunityRoute() {
  const { slug } = useParams();
  if (!isCommunitySlug(slug)) return <UnknownCommunity />;
  return <CommunityPage slug={slug} />;
}

function UnknownCommunity() {
  return (
    <article className="shell communityPage">
      <EmptyState
        headingLevel={1}
        title="We could not find that community"
        action={<Button to="/events">See local pet events</Button>}
      >
        Community pages appear here once a local program is listed.
      </EmptyState>
    </article>
  );
}

export function CommunityPage({ slug }: { slug: string }) {
  const [params] = useSearchParams();
  const [community, retryCommunity] = useCommunity(slug);

  if (community === undefined)
    return (
      <article className="shell communityPage">
        <LoadingSpinner label="Loading community…" visibleLabel center />
      </article>
    );
  if (community === "error")
    return (
      <article className="shell communityPage">
        <RetryState
          headingLevel={2}
          title="This community page could not load"
          onRetry={retryCommunity}
        />
      </article>
    );
  if (community === null) return <UnknownCommunity />;

  if (params.get("view") === "businesses" && community.program)
    return <CommunityBusinesses community={community} />;
  return <CommunityLanding community={community} retry={retryCommunity} />;
}

function CommunityBusinesses({ community }: { community: CommunityIdentity }) {
  const [participants, retry] = useCommunityParticipants(
    community.program?.program_id,
  );
  return (
    <article className="shell communityPage">
      <Link className="communityBack" to={communityPath(community.slug)}>
        <ArrowLeft aria-hidden="true" /> Back to {community.name}
      </Link>
      <PageHeader
        title={`${community.city} businesses supporting the mission`}
      />
      <section className="communityBlock" aria-labelledby="community-pawtners">
        <SectionHead id="community-pawtners" title="Supporting businesses" />
        <PawtnerList participants={participants} retry={retry} />
      </section>
    </article>
  );
}

function CommunityLanding({
  community,
  retry,
}: {
  community: CommunityIdentity;
  retry: () => void;
}) {
  const programId = community.program?.program_id;
  const [shelter, retryShelter] = useCommunityShelter(community);
  const [offers, retryOffers] = useCommunityOffers(community);
  const shelterRow = shelter && shelter !== "error" ? shelter : null;
  const prices = useOfferPrices(
    Array.isArray(offers) ? offers.map((offer) => offer.offer_id) : [],
  );
  const giveBack = useShelterGiveBackOffers(
    Array.isArray(offers) ? offers : undefined,
    shelterRow?.listing.listing_id,
  );
  const giveBackIds =
    giveBack && Array.isArray(giveBack[0]) ? giveBack[0] : null;
  const offerCount = Array.isArray(offers) ? offers.length : null;
  const hasOffers = Boolean(offerCount);

  const card = communityCardModel({
    name: community.name,
    city: community.city,
    state: community.state,
    shelter: shelterRow?.listing ?? null,
    shelterLogoSrc: shelterRow?.logoSrc,
    offerCount,
    givesBackCount: giveBackIds ? giveBackIds.length : null,
  });
  const reference = community.reference;
  const program = community.program;

  return (
    <article className="shell communityPage">
      <div className="communityHero sp-inverse">
        <div className="communityHero__text">
          <PageHeader
            title={community.name}
            lead={
              program || hasOffers
                ? `Browse offers from participating ${community.city} businesses. Each offer lists who qualifies, when it’s available and how to use it.`
                : `Find the local shelter, pet events and ways to help animals in ${community.city}, and see how local businesses can reward adoption.`
            }
          />
          {community.summary && (
            <p className="communityHero__summary">{community.summary}</p>
          )}
          <dl className="communityFacts">
            <div>
              <dt>
                <MapPin aria-hidden="true" /> Area
              </dt>
              <dd>
                {community.city}, {community.state}
              </dd>
            </div>
            {program && (
              <div>
                <dt>
                  <Building2 aria-hidden="true" /> Run by
                </dt>
                <dd>
                  {program.steward_credit &&
                  program.steward_has_public_profile &&
                  program.steward_organization_id ? (
                    <Link to={`/partners/${program.steward_organization_id}`}>
                      {program.steward_credit}
                    </Link>
                  ) : (
                    (program.steward_credit ?? program.operated_by)
                  )}
                </dd>
              </div>
            )}
          </dl>
          <div className="communityActions">
            {program || hasOffers ? (
              <Button href="#community-offers" className="communityPrimary">
                Browse local offers <ArrowDown aria-hidden="true" />
              </Button>
            ) : (
              <Button to="/marketplace" className="communityPrimary">
                Browse Marketplace offers
              </Button>
            )}
            {reference?.shelterGuidePath && reference.shelterName && (
              <Button to={reference.shelterGuidePath} variant="secondary">
                Explore {reference.shelterName}
              </Button>
            )}
            {program && (
              <Button
                variant="secondary"
                to={`${communityPath(community.slug)}?view=businesses`}
              >
                See supporting businesses
              </Button>
            )}
          </div>
        </div>
        <div className="communityHero__card">
          <CommunityShelterCard model={card} />
        </div>
      </div>

      {(program || hasOffers || offers === "error") && (
        <section className="communityBlock" aria-labelledby="community-offers">
          <SectionHead
            id="community-offers"
            title={
              offers && offers !== "error" && offers.length > 1
                ? "Newest local offers"
                : "Local offers"
            }
            tabIndex={-1}
            lead={
              program
                ? `Offers from businesses in ${community.city} or taking part in this program. Terms sit with each offer.`
                : `Offers from businesses in ${community.city}. Terms sit with each offer.`
            }
          />
          {offers === undefined ? (
            <LoadingState>Loading offers…</LoadingState>
          ) : offers === "error" ? (
            <RetryState
              title="The offers could not load"
              onRetry={retryOffers}
            />
          ) : offers.length ? (
            <>
              <div className="communityGrid marketJ1">
                {newest(offers).map((offer) => (
                  <MarketplaceOfferCard
                    key={offer.offer_id}
                    offer={offer}
                    linkProvider={false}
                    price={prices.get(offer.offer_id)}
                  />
                ))}
              </div>
              <Button
                className="communityAllOffers"
                to={cityMarketplacePath(community.city, community.state)}
              >
                See all {community.city} offers{" "}
                <ArrowRight aria-hidden="true" />
              </Button>
              {reference?.bookPath && (
                <p className="communityMore">
                  <Link to={reference.bookPath}>
                    Open the {community.city} Offer Rewards Book{" "}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </p>
              )}
            </>
          ) : (
            <EmptyState headingLevel={3} title="No offers yet">
              No local offers are available right now.
            </EmptyState>
          )}
        </section>
      )}

      {reference?.cardDemo && (
        <CommunityCardDemo
          city={community.city}
          shelter={card.shelterName ?? reference.shelterName ?? community.city}
        />
      )}

      {supabase && community.programFailed && (
        <div className="communityBlock">
          <RetryState
            headingLevel={2}
            title="Local program information could not load"
            onRetry={retry}
          >
            The city resources below are still available.
          </RetryState>
        </div>
      )}
      {!community.programFailed &&
        !program &&
        offers !== undefined &&
        !hasOffers && (
          <p className="communityUnavailable" role="status">
            {supabase
              ? "No local program is listed right now. The city resources below are available."
              : "Local offers are unavailable right now. The city resources below are available."}
          </p>
        )}

      <ShelterPanel
        community={community}
        shelter={shelter}
        retry={retryShelter}
        giveBackIds={giveBackIds}
        giveBackFailed={Boolean(giveBack && giveBack[0] === "error")}
        retryGiveBack={giveBack?.[1]}
        offers={Array.isArray(offers) ? offers : []}
      />

      {program && <PawtnerPreview community={community} />}

      <EventsBlock community={community} />

      <ReadingBlock
        id="community-help"
        className="communityStory"
        title={`How ShelterPawtners helps in ${community.city}`}
      >
        <ol className="communitySteps">
          {howWeHelp(community.city).map((item, index) => (
            <li key={item.title}>
              <span className="communitySteps__number" aria-hidden="true">
                {index + 1}
              </span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ol>
      </ReadingBlock>

      <ReadingBlock
        id="community-why"
        className="communityWhy"
        title="Why community matters"
      >
        <div className="communityWhy__body">
          {whyCommunity(community.city).map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </ReadingBlock>

      <section className="communityBlock" aria-labelledby="community-take-part">
        <SectionHead
          id="community-take-part"
          title="Take part locally"
          lead="Every role below helps a shelter pet find a home that lasts."
        />
        <div className="communityRoles">
          <Card as="section" aria-labelledby="role-business">
            <Store aria-hidden="true" />
            <h3 id="role-business">Businesses</h3>
            <p>
              Publish an everyday offer and a bigger reward for adopted pets.
              You set the terms.
            </p>
            <Button to="/participate/pet-businesses" variant="secondary">
              Publish business offers
            </Button>
          </Card>
          <Card as="section" aria-labelledby="role-shelter">
            <HeartHandshake aria-hidden="true" />
            <h3 id="role-shelter">Shelters and rescues</h3>
            <p>
              Claim your listing to confirm adoptions and connect your adopters
              with local offers.
            </p>
            <Button to="/shelters" variant="secondary">
              Find your shelter listing
            </Button>
          </Card>
          <Card as="section" aria-labelledby="role-guardian">
            <PawPrint aria-hidden="true" />
            <h3 id="role-guardian">Guardians</h3>
            <p>
              Adopted from a shelter or rescue? ShelterCARD keeps your pet’s
              profile and offers together. It’s free.
            </p>
            <Button to="/sheltercard" variant="secondary">
              See how ShelterCARD works
            </Button>
          </Card>
        </div>
      </section>

      {reference?.cityLinks.length ? (
        <section className="communityBlock" aria-labelledby="community-city">
          <SectionHead
            id="community-city"
            title="City resources"
            lead={`These links open the ${reference.cityName ?? community.city} website.`}
          />
          <ul className="communityLinks">
            {reference.cityLinks.map((item) => (
              <li key={item.href}>
                <a href={item.href}>
                  {item.label} <ArrowUpRight aria-hidden="true" />
                </a>
                <p>{item.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="communitySource">
        ShelterPawtners provides this community page.
        {reference?.cityName &&
          ` The ${reference.cityName} manages the city services linked here.`}{" "}
        Shelter, offer, business and event details come from each organization’s
        own listing.
      </p>
    </article>
  );
}

function ShelterPanel({
  community,
  shelter,
  retry,
  giveBackIds,
  giveBackFailed,
  retryGiveBack,
  offers,
}: {
  community: CommunityIdentity;
  shelter: Loaded<CommunityShelter | null>;
  retry: () => void;
  giveBackIds: string[] | null;
  giveBackFailed: boolean;
  retryGiveBack?: () => void;
  offers: PublicStructuredOffer[];
}) {
  const reference = community.reference;
  return (
    <section className="communityBlock" aria-labelledby="community-shelter">
      <SectionHead
        id="community-shelter"
        title={`The ${community.city} shelter`}
        lead="The ShelterCARD on this page carries the local shelter’s name, and its logo once the shelter registers."
      />
      {shelter === undefined ? (
        <LoadingState>Loading the local shelter…</LoadingState>
      ) : shelter === "error" ? (
        <RetryState title="The local shelter could not load" onRetry={retry} />
      ) : !shelter ? (
        <EmptyState
          headingLevel={3}
          title={`No shelter is listed for ${community.city} yet`}
          action={
            <Button to="/shelters" variant="secondary">
              Browse shelters and rescues
            </Button>
          }
        >
          Shelters near {community.city} appear here once they are in the
          directory.
        </EmptyState>
      ) : (
        <div className="communityShelter">
          <Card className="communityShelter__card">
            <h3>{shelter.listing.display_name}</h3>
            <p className="communityShelter__place">
              {[shelter.listing.city, shelter.listing.state_province]
                .filter(Boolean)
                .join(", ")}
            </p>
            {shelterHasJoined(shelter.listing) ? (
              <Badge tone="success">{listingCopy.participatingBadge}</Badge>
            ) : (
              <>
                <Badge>{listingCopy.sourceBadge}</Badge>
                <p className="communityShelter__notice">
                  {listingCopy.notice} {listingCopy.notClaimed}
                </p>
              </>
            )}
            <div className="communityActions">
              <Button
                to={directoryListingPath(shelter.listing.listing_id)}
                variant="secondary"
              >
                View the shelter listing
              </Button>
              {reference?.shelterGuidePath &&
                reference.shelterName === shelter.listing.display_name && (
                  <Button to={reference.shelterGuidePath} variant="secondary">
                    Adoption and volunteer links
                  </Button>
                )}
            </div>
          </Card>
          <Card
            className="communityShelter__card"
            aria-labelledby="community-gives"
          >
            <h3 id="community-gives">Offers that give back to this shelter</h3>
            {giveBackIds === null && !giveBackFailed ? (
              <>
                <Badge tone="info">{giveBackComingSoon}</Badge>
                <p>
                  Businesses will be able to pledge a gift to{" "}
                  {shelter.listing.display_name} each time their offer is used.
                  Those offers will be listed here once donations open.
                </p>
              </>
            ) : giveBackFailed ? (
              <RetryState
                title="Give-back offers could not load"
                onRetry={() => retryGiveBack?.()}
              />
            ) : giveBackIds!.length ? (
              <ul className="communityGiving">
                {offers
                  .filter((offer) => giveBackIds!.includes(offer.offer_id))
                  .map((offer) => (
                    <li key={offer.offer_id}>
                      <Link to={publicStructuredOfferPath(offer.offer_id)}>
                        {offer.title}
                      </Link>
                    </li>
                  ))}
              </ul>
            ) : (
              <p>No local offers give back to this shelter yet.</p>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}

function PawtnerList({
  participants,
  retry,
  limit,
}: {
  participants: ReturnType<typeof useCommunityParticipants>[0];
  retry: () => void;
  limit?: number;
}) {
  if (participants === undefined)
    return <LoadingState>Loading businesses…</LoadingState>;
  if (participants === "error")
    return <RetryState title="The businesses could not load" onRetry={retry} />;
  if (!participants.length)
    return (
      <EmptyState headingLevel={3} title="No businesses yet">
        No supporting businesses are listed yet.
      </EmptyState>
    );
  return (
    <ul className="communityPawtners">
      {participants.slice(0, limit).map((business) => (
        <Card as="li" key={business.organization_id}>
          <BusinessIdentity
            name={business.business_name}
            logoPath={business.logo_path}
            organizationId={
              business.has_public_profile ? business.organization_id : undefined
            }
            detail={[business.city, business.state_province]
              .filter(Boolean)
              .join(", ")}
          />
        </Card>
      ))}
    </ul>
  );
}

function PawtnerPreview({ community }: { community: CommunityIdentity }) {
  const [participants, retry] = useCommunityParticipants(
    community.program?.program_id,
  );
  const more =
    Array.isArray(participants) && participants.length > PAWTNER_PREVIEW;
  return (
    <section className="communityBlock" aria-labelledby="community-pawtners">
      <SectionHead
        id="community-pawtners"
        title={`Pawtners in ${community.name}`}
        lead="Registered businesses taking part in this program."
      />
      <PawtnerList
        participants={participants}
        retry={retry}
        limit={PAWTNER_PREVIEW}
      />
      {more && (
        <p className="communityMore">
          <Link to={`${communityPath(community.slug)}?view=businesses`}>
            See all {(participants as unknown[]).length} businesses{" "}
            <ArrowRight aria-hidden="true" />
          </Link>
        </p>
      )}
    </section>
  );
}

function EventsBlock({ community }: { community: CommunityIdentity }) {
  const [events, retry] = useCommunityEvents(community.city);
  const cityEvents = community.reference?.cityLinks.find(
    (item) => item.kind === "events",
  );
  return (
    <section className="communityBlock" aria-labelledby="community-events">
      <SectionHead
        id="community-events"
        title={`Pet events in ${community.city}`}
        lead="Adoption events, clinics and community activities published on ShelterPawtners."
      />
      {events === undefined ? (
        <LoadingState>Loading events…</LoadingState>
      ) : events === "error" ? (
        <RetryState title="The events could not load" onRetry={retry} />
      ) : events.length ? (
        <ul className="communityEvents">
          {events.map((event) => (
            <Card as="li" key={event.id} className="communityEvent">
              <p className="communityEvent__when">
                <CalendarDays aria-hidden="true" />
                {formatEventWhen(event.starts_at, event.ends_at)}
              </p>
              <h3>
                <Link to={`/events/${event.id}`}>{event.title}</Link>
              </h3>
              <p>{event.summary}</p>
              <p className="communityEvent__where">
                <MapPin aria-hidden="true" />
                {formatEventWhere(event.is_online, event.service_area)}
              </p>
            </Card>
          ))}
        </ul>
      ) : (
        <EmptyState
          headingLevel={3}
          title={`No ${community.city} pet events are listed yet`}
          action={
            <div className="communityActions">
              <Button to="/events" variant="secondary">
                See all pet events
              </Button>
              {cityEvents && (
                <Button href={cityEvents.href} variant="secondary">
                  {cityEvents.label} <ArrowUpRight aria-hidden="true" />
                </Button>
              )}
            </div>
          }
        >
          Events show here when local organizations publish them on
          ShelterPawtners.
        </EmptyState>
      )}
    </section>
  );
}
