import { ArrowUpRight, HeartHandshake, MapPin, PawPrint } from "lucide-react";
import { Link } from "react-router-dom";
import "./royal-oak.css";

const officialLinks = {
  shelter: "https://romi.gov/362/Animal-Shelter",
  animals: "https://romi.gov/382/Pet-List",
  volunteer: "https://romi.gov/702/Volunteer",
  events: "https://romi.gov/539/Special-Events",
};

export function RoyalOakPages({ shelter = false }: { shelter?: boolean }) {
  return (
    <article className="shell royalOakPage">
      <header className="royalOakHero">
        <p className="eyebrow">
          <MapPin aria-hidden="true" /> Royal Oak, Michigan
        </p>
        <h1>{shelter ? "Royal Oak Animal Shelter" : "Royal Oak Locals"}</h1>
        <p className="lead">
          {shelter
            ? "Find the City of Royal Oak’s current information about adopting, fostering and supporting the animals in its care."
            : "Find local resources to help shelter pets, lend your time and get involved in the Royal Oak community."}
        </p>
        {shelter ? (
          <a className="btn" href={officialLinks.shelter}>
            Official city shelter page <ArrowUpRight aria-hidden="true" />
          </a>
        ) : (
          <Link className="btn" to="/royal-oak/animal-shelter">
            Explore Royal Oak Animal Shelter
          </Link>
        )}
      </header>
      {shelter ? (
        <div className="royalOakGrid">
          <section aria-labelledby="ro-adopt">
            <PawPrint aria-hidden="true" />
            <h2 id="ro-adopt">Adopt or foster</h2>
            <p>
              The city lists where to find animals available for adoption. Check
              the shelter’s instructions before making a visit.
            </p>
            <a href={officialLinks.animals}>City pet listing information</a>
          </section>
          <section aria-labelledby="ro-shelter-support">
            <HeartHandshake aria-hidden="true" />
            <h2 id="ro-shelter-support">Ask how to help</h2>
            <p>
              Check with the shelter about its current volunteer needs and
              instructions for dropping off supplies.
            </p>
            <a href={officialLinks.shelter}>City shelter contact and hours</a>
          </section>
        </div>
      ) : (
        <div className="royalOakGrid">
          <section aria-labelledby="ro-volunteer">
            <HeartHandshake aria-hidden="true" />
            <h2 id="ro-volunteer">Volunteer locally</h2>
            <p>
              Use the city’s listings to find service opportunities that fit
              your time and interests.
            </p>
            <a href={officialLinks.volunteer}>City volunteer opportunities</a>
          </section>
          <section aria-labelledby="ro-events">
            <MapPin aria-hidden="true" />
            <h2 id="ro-events">Find community events</h2>
            <p>
              Check the city’s events page for dates and participation details.
            </p>
            <a href={officialLinks.events}>City special events</a>
          </section>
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
