import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  HeartHandshake,
  MapPin,
  PawPrint,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "../design/ui";
import { Link, useSearchParams } from "react-router-dom";
import type { Database } from "../../supabase/types/database";
import type { PublicStructuredOffer } from "../lib/marketplace-offers";
import { supabase } from "../lib/supabase";
import { BusinessIdentity } from "./marketplace/BusinessIdentity";
import { MarketplaceOfferCard } from "./marketplace/MarketplaceOffer";
import { LoadingState } from "./LoadingState";
import "./royal-oak.css";

const officialLinks = {
  shelter: "https://romi.gov/362/Animal-Shelter",
  animals: "https://romi.gov/382/Pet-List",
  volunteer: "https://romi.gov/702/Volunteer",
  events: "https://romi.gov/539/Special-Events",
};

type CommunityProgram =
  Database["public"]["Functions"]["public_community_programs"]["Returns"][number];
type CommunityParticipant =
  Database["public"]["Functions"]["public_community_participants"]["Returns"][number];

const businessesPath = "/royal-oak?view=businesses";

/** A link to the City of Royal Oak's own website, marked as leaving this site. */
function CityLink({ href, children }: { href: string; children: string }) {
  return (
    <a className="royalOakCityLink" href={href}>
      {children} <ArrowUpRight aria-hidden="true" />
    </a>
  );
}

function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link className="royalOakBack" to={to}>
      <ArrowLeft aria-hidden="true" /> {children}
    </Link>
  );
}

export function RoyalOakPages({ shelter = false }: { shelter?: boolean }) {
  const [params] = useSearchParams();
  const businesses = params.get("view") === "businesses";
  const [program, setProgram] = useState<CommunityProgram | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const client = supabase;
    if (shelter || !client) return;
    let current = true;
    void (async () => {
      try {
        const { data, error } = await client.rpc("public_community_programs", {
          p_slug: "royal-oak",
        });
        if (error) throw error;
        if (current) setProgram(data?.[0] ?? null);
      } catch {
        if (current) setFailed(true);
      }
    })();
    return () => {
      current = false;
    };
  }, [shelter, attempt]);

  if (!shelter && businesses && program) {
    return (
      <article className="shell royalOakPage">
        <BackLink to="/royal-oak">{`Back to ${program.name}`}</BackLink>
        <div className="royalOakHero">
          <PageHeader title="Royal Oak businesses supporting the mission" />
        </div>
        <RoyalOakProgramResults programId={program.program_id} businesses />
      </article>
    );
  }

  return (
    <article className="shell royalOakPage">
      {shelter && <BackLink to="/royal-oak">Back to Royal Oak Locals</BackLink>}
      <div
        className={
          shelter ? "royalOakHero" : "royalOakHero royalOakHero--hub sp-inverse"
        }
      >
        <PageHeader
          title={
            shelter
              ? "Royal Oak Animal Shelter"
              : (program?.name ?? "Royal Oak Locals")
          }
          lead={
            shelter
              ? "Find the City of Royal Oak’s current information about adopting, fostering and supporting the animals in its care."
              : program
                ? "Browse offers from participating Royal Oak businesses. Each offer lists who qualifies, when it’s available and how to use it."
                : "Explore shelter adoption resources, local events and ways to help in Royal Oak."
          }
        />
        {!shelter && program?.summary && (
          <p className="royalOakSummary">{program.summary}</p>
        )}
        <dl className="royalOakFacts">
          <div>
            <dt>
              <MapPin aria-hidden="true" /> Area
            </dt>
            <dd>
              {!shelter && program
                ? [program.city, program.state_province]
                    .filter(Boolean)
                    .join(", ")
                : "Royal Oak, Michigan"}
            </dd>
          </div>
          {(shelter || program) && (
            <div>
              <dt>
                <Building2 aria-hidden="true" /> Run by
              </dt>
              <dd>
                {shelter ? (
                  "City of Royal Oak"
                ) : program?.steward_credit &&
                  program.steward_has_public_profile &&
                  program.steward_organization_id ? (
                  <Link to={`/partners/${program.steward_organization_id}`}>
                    {program.steward_credit}
                  </Link>
                ) : (
                  (program?.steward_credit ?? program?.operated_by)
                )}
              </dd>
            </div>
          )}
        </dl>
        {shelter ? (
          <Button href={officialLinks.shelter}>
            Official city shelter page <ArrowUpRight aria-hidden="true" />
          </Button>
        ) : (
          <div className="royalOakActions">
            {program ? (
              <Button href="#royal-oak-results" className="royalOakOfferAction">
                Browse local offers <ArrowDown aria-hidden="true" />
              </Button>
            ) : (
              <Button to="/marketplace" className="royalOakOfferAction">
                Browse Marketplace offers
              </Button>
            )}
            <Button to="/royal-oak/animal-shelter" variant="secondary">
              Explore Royal Oak Animal Shelter
            </Button>
            {program && (
              <Button variant="secondary" to={businessesPath}>
                See supporting businesses
              </Button>
            )}
          </div>
        )}
      </div>
      {!shelter && supabase && !failed && program === undefined && (
        <LoadingSpinner label="Loading local program…" visibleLabel center />
      )}
      {!shelter && failed && (
        <div className="royalOakResults" role="status">
          <EmptyState
            title="Local program information could not load"
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setFailed(false);
                  setAttempt((value) => value + 1);
                }}
              >
                Retry
              </Button>
            }
          >
            The city resources below are still available.
          </EmptyState>
        </div>
      )}
      {!shelter && program && (
        <RoyalOakProgramResults programId={program.program_id} />
      )}
      {!shelter && !failed && (program === null || !supabase) && (
        <p className="royalOakUnavailable" role="status">
          {supabase
            ? "No local program is listed right now. The city resources below are available."
            : "Local offers are unavailable right now. The city resources below are available."}
        </p>
      )}
      {!shelter && (
        <section
          className="royalOakParticipation"
          aria-labelledby="ro-participate"
        >
          <h2 id="ro-participate">Take part locally</h2>
          <div className="royalOakActions">
            <Button to="/participate/pet-businesses" variant="secondary">
              Publish business offers
            </Button>
            <Button to="/shelters" variant="secondary">
              Find your shelter listing
            </Button>
          </div>
        </section>
      )}
      <section className="royalOakCity" aria-labelledby="ro-city">
        <h2 id="ro-city">City resources</h2>
        <p>These links open the City of Royal Oak website.</p>
        {shelter ? (
          <div className="royalOakGrid">
            <Card as="section" aria-labelledby="ro-adopt">
              <PawPrint aria-hidden="true" />
              <h3 id="ro-adopt">Adopt or foster</h3>
              <p>
                The city lists where to find animals available for adoption.
                Check the shelter’s instructions before making a visit.
              </p>
              <CityLink href={officialLinks.animals}>
                City pet listing information
              </CityLink>
            </Card>
            <Card as="section" aria-labelledby="ro-shelter-support">
              <HeartHandshake aria-hidden="true" />
              <h3 id="ro-shelter-support">Ask how to help</h3>
              <p>
                Check with the shelter about its current volunteer needs and
                instructions for dropping off supplies.
              </p>
              <CityLink href={officialLinks.shelter}>
                City shelter contact and hours
              </CityLink>
            </Card>
          </div>
        ) : (
          <div className="royalOakGrid">
            <Card as="section" aria-labelledby="ro-volunteer">
              <HeartHandshake aria-hidden="true" />
              <h3 id="ro-volunteer">Volunteer locally</h3>
              <p>
                Use the city’s listings to find service opportunities that fit
                your time and interests.
              </p>
              <CityLink href={officialLinks.volunteer}>
                City volunteer opportunities
              </CityLink>
            </Card>
            <Card as="section" aria-labelledby="ro-events">
              <MapPin aria-hidden="true" />
              <h3 id="ro-events">Find community events</h3>
              <p>
                Check the city’s events page for dates and participation
                details.
              </p>
              <CityLink href={officialLinks.events}>
                City special events
              </CityLink>
            </Card>
          </div>
        )}
      </section>
      <p className="royalOakSource">
        ShelterPawtners provides this resource guide. The City of Royal Oak
        manages the services listed here.
      </p>
    </article>
  );
}

function RoyalOakProgramResults({
  programId,
  businesses = false,
}: {
  programId: string;
  businesses?: boolean;
}) {
  const [result, setResult] = useState<
    | { participants: CommunityParticipant[] }
    | { offers: PublicStructuredOffer[] }
    | { failed: true }
  >();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let current = true;
    void (async () => {
      try {
        if (businesses) {
          const { data, error } = await client.rpc(
            "public_community_participants",
            {
              p_program_id: programId,
            },
          );
          if (error) throw error;
          if (current) setResult({ participants: data ?? [] });
        } else {
          const { data, error } = await client.rpc("public_structured_offers", {
            p_community_id: programId,
          });
          if (error) throw error;
          if (current) setResult({ offers: data ?? [] });
        }
      } catch {
        if (current) setResult({ failed: true });
      }
    })();
    return () => {
      current = false;
    };
  }, [attempt, businesses, programId]);

  return (
    <section className="royalOakResults" aria-labelledby="royal-oak-results">
      <h2 id="royal-oak-results" tabIndex={-1}>
        {businesses ? "Supporting businesses" : "Local offers"}
      </h2>
      {!result ? (
        <LoadingState>
          Loading {businesses ? "businesses" : "offers"}…
        </LoadingState>
      ) : "failed" in result ? (
        <div role="status">
          <EmptyState
            headingLevel={3}
            title={`The ${businesses ? "businesses" : "offers"} could not load`}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setResult(undefined);
                  setAttempt((value) => value + 1);
                }}
              >
                Retry
              </Button>
            }
          />
        </div>
      ) : "participants" in result ? (
        result.participants.length ? (
          <ul className="royalOakBusinesses">
            {result.participants.map((business) => (
              <Card as="li" key={business.organization_id}>
                <BusinessIdentity
                  name={business.business_name}
                  logoPath={business.logo_path}
                  organizationId={
                    business.has_public_profile
                      ? business.organization_id
                      : undefined
                  }
                  detail={[business.city, business.state_province]
                    .filter(Boolean)
                    .join(", ")}
                />
              </Card>
            ))}
          </ul>
        ) : (
          <EmptyState headingLevel={3} title="No businesses yet">
            No supporting businesses are listed yet.
          </EmptyState>
        )
      ) : result.offers.length ? (
        <div className="royalOakGrid marketJ1">
          {result.offers.map((offer) => (
            <MarketplaceOfferCard
              key={offer.offer_id}
              offer={offer}
              linkProvider={false}
            />
          ))}
        </div>
      ) : (
        <EmptyState headingLevel={3} title="No offers yet">
          No local offers are available right now.
        </EmptyState>
      )}
    </section>
  );
}
