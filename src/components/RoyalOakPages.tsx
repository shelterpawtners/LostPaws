import { ArrowUpRight, HeartHandshake, MapPin, PawPrint } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, PageHeader } from "../design/ui";
import { Link, useSearchParams } from "react-router-dom";
import type { Database } from "../../supabase/types/database";
import type { PublicStructuredOffer } from "../lib/marketplace-offers";
import { supabase } from "../lib/supabase";
import { BusinessIdentity } from "./marketplace/BusinessIdentity";
import { MarketplaceOfferCard } from "./marketplace/MarketplaceOffer";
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
        <div className="royalOakHero">
          <PageHeader title="Royal Oak businesses supporting the mission" />
          <p>
            <Link to="/royal-oak">Back to {program.name}</Link>
          </p>
        </div>
        <RoyalOakProgramResults programId={program.program_id} businesses />
      </article>
    );
  }

  return (
    <article className="shell royalOakPage">
      <div className="royalOakHero">
        <PageHeader
          title={
            shelter
              ? "Royal Oak Animal Shelter"
              : (program?.name ?? "Royal Oak Locals")
          }
          lead={
            shelter
              ? "Find the City of Royal Oak’s current information about adopting, fostering and supporting the animals in its care."
              : (program?.summary ??
                "Find local resources to help shelter pets, lend your time and get involved in the Royal Oak community.")
          }
        />
        <p className="royalOakLocation">
          <MapPin aria-hidden="true" />{" "}
          {!shelter && program
            ? [program.city, program.state_province].filter(Boolean).join(", ")
            : "Royal Oak, Michigan"}
        </p>
        {!shelter && program && (
          <p>
            Run by{" "}
            {program.steward_credit &&
            program.steward_has_public_profile &&
            program.steward_organization_id ? (
              <Link to={`/partners/${program.steward_organization_id}`}>
                {program.steward_credit}
              </Link>
            ) : (
              (program.steward_credit ?? program.operated_by)
            )}
          </p>
        )}
        {shelter ? (
          <Button href={officialLinks.shelter}>
            Official city shelter page <ArrowUpRight aria-hidden="true" />
          </Button>
        ) : (
          <div className="royalOakActions">
            <Button to="/royal-oak/animal-shelter">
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
      {!shelter && failed && (
        <div className="royalOakResults">
          <p role="status">Local program information could not load.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </Button>
        </div>
      )}
      {!shelter && program && (
        <RoyalOakProgramResults programId={program.program_id} />
      )}
      {shelter ? (
        <div className="royalOakGrid">
          <Card as="section" aria-labelledby="ro-adopt">
            <PawPrint aria-hidden="true" />
            <h2 id="ro-adopt">Adopt or foster</h2>
            <p>
              The city lists where to find animals available for adoption. Check
              the shelter’s instructions before making a visit.
            </p>
            <a href={officialLinks.animals}>City pet listing information</a>
          </Card>
          <Card as="section" aria-labelledby="ro-shelter-support">
            <HeartHandshake aria-hidden="true" />
            <h2 id="ro-shelter-support">Ask how to help</h2>
            <p>
              Check with the shelter about its current volunteer needs and
              instructions for dropping off supplies.
            </p>
            <a href={officialLinks.shelter}>City shelter contact and hours</a>
          </Card>
        </div>
      ) : (
        <div className="royalOakGrid">
          <Card as="section" aria-labelledby="ro-volunteer">
            <HeartHandshake aria-hidden="true" />
            <h2 id="ro-volunteer">Volunteer locally</h2>
            <p>
              Use the city’s listings to find service opportunities that fit
              your time and interests.
            </p>
            <a href={officialLinks.volunteer}>City volunteer opportunities</a>
          </Card>
          <Card as="section" aria-labelledby="ro-events">
            <MapPin aria-hidden="true" />
            <h2 id="ro-events">Find community events</h2>
            <p>
              Check the city’s events page for dates and participation details.
            </p>
            <a href={officialLinks.events}>City special events</a>
          </Card>
        </div>
      )}
      <div className="royalOakSource">
        <p>
          ShelterPawtners provides this resource guide. The City of Royal Oak
          manages the services listed here.
        </p>
        {shelter && <Link to="/royal-oak">Back to Royal Oak Locals</Link>}
      </div>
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
      <h2 id="royal-oak-results">
        {businesses ? "Supporting businesses" : "Local offers"}
      </h2>
      {!result ? (
        <p role="status">Loading {businesses ? "businesses" : "offers"}…</p>
      ) : "failed" in result ? (
        <>
          <p role="status">
            The {businesses ? "businesses" : "offers"} could not load.
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setResult(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </Button>
        </>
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
          <p>No supporting businesses are listed yet.</p>
        )
      ) : result.offers.length ? (
        <div className="royalOakGrid">
          {result.offers.map((offer) => (
            <MarketplaceOfferCard
              key={offer.offer_id}
              offer={offer}
              linkProvider={false}
            />
          ))}
        </div>
      ) : (
        <p>No local offers are available right now.</p>
      )}
    </section>
  );
}
