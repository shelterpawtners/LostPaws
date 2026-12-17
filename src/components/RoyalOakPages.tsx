import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  HeartHandshake,
  MapPin,
  PawPrint,
} from "lucide-react";
import { Button, Card, PageHeader } from "../design/ui";
import { Link } from "react-router-dom";
import "./royal-oak.css";

/**
 * Royal Oak Animal Shelter resource page. The Royal Oak hub at /royal-oak is
 * the community landing template (components/community/CommunityPage).
 */
const officialLinks = {
  shelter: "https://romi.gov/362/Animal-Shelter",
  animals: "https://romi.gov/382/Pet-List",
};

/** A link to the City of Royal Oak's own website, marked as leaving this site. */
function CityLink({ href, children }: { href: string; children: string }) {
  return (
    <a className="royalOakCityLink" href={href}>
      {children} <ArrowUpRight aria-hidden="true" />
    </a>
  );
}

export function RoyalOakShelterPage() {
  return (
    <article className="shell royalOakPage">
      <Link className="royalOakBack" to="/royal-oak">
        <ArrowLeft aria-hidden="true" /> Back to Royal Oak Locals
      </Link>
      <div className="royalOakHero">
        <PageHeader
          title="Royal Oak Animal Shelter"
          lead="Find the City of Royal Oak’s current information about adopting, fostering and supporting the animals in its care."
        />
        <dl className="royalOakFacts">
          <div>
            <dt>
              <MapPin aria-hidden="true" /> Area
            </dt>
            <dd>Royal Oak, Michigan</dd>
          </div>
          <div>
            <dt>
              <Building2 aria-hidden="true" /> Run by
            </dt>
            <dd>City of Royal Oak</dd>
          </div>
        </dl>
        <Button href={officialLinks.shelter}>
          Official city shelter page <ArrowUpRight aria-hidden="true" />
        </Button>
      </div>
      <section className="royalOakCity" aria-labelledby="ro-city">
        <h2 id="ro-city">City resources</h2>
        <p>These links open the City of Royal Oak website.</p>
        <div className="royalOakGrid">
          <Card as="section" aria-labelledby="ro-adopt">
            <PawPrint aria-hidden="true" />
            <h3 id="ro-adopt">Adopt or foster</h3>
            <p>
              The city lists where to find animals available for adoption. Check
              the shelter’s instructions before making a visit.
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
      </section>
      <p className="royalOakSource">
        ShelterPawtners provides this resource guide. The City of Royal Oak
        manages the services listed here.
      </p>
    </article>
  );
}
