import { ArrowRight, MapPin, PawPrint, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "../design/ui";
import { HomeHeroMark } from "./HomeHeroMark";

export function HomePage({
  petPath,
  children,
}: {
  petPath: string;
  children: ReactNode;
}) {
  const base = import.meta.env.BASE_URL;
  return (
    <div className="spHome">
      <section className="spHero sp-inverse" aria-labelledby="u1-home-title">
        <div className="sp-container spHeroLayout">
          <div className="spHeroCopy">
            <h1 id="u1-home-title">
              Better pet care starts with a connected community.
            </h1>
            <p className="spHeroLead">
              Care and savings for life after adoption. Keep your pet’s story
              together and find offers from participating businesses.
            </p>
            <div className="spHeroActions">
              <Button to={petPath} data-side="pets">
                Add your pet <PawPrint aria-hidden="true" />
              </Button>
              <Button to="/marketplace" variant="secondary">
                Browse the Marketplace <ArrowRight aria-hidden="true" />
              </Button>
            </div>
            <p className="spHeroLaunch">
              <MapPin aria-hidden="true" />
              Signups are open across the U.S. We’re starting in Metro Detroit
              and Michigan.
            </p>
          </div>
          <div className="spHeroBrand">
            <HomeHeroMark />
            <p className="spTagline">Rewarding Adoption. Everyone Saves.</p>
            <p className="spTaglineNote">
              Offers come from participating businesses and follow each offer’s
              terms.
            </p>
          </div>
        </div>
      </section>

      <section className="spPassportBand" aria-labelledby="u1-passport-title">
        <div className="sp-container spPassportLayout">
          <span className="spIconTile" aria-hidden="true">
            <ShieldCheck />
          </span>
          <div>
            <h2 id="u1-passport-title">PawsPort</h2>
            <p>
              Start a private record of your pet’s identity and adoption story.
              Core features are free for Pet Guardians.
            </p>
          </div>
          <Link className="spTextLink" to="/passport">
            Learn about the PawsPort <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section className="spPaths sp-section" aria-labelledby="u1-paths-title">
        <div className="sp-container">
          <h2 id="u1-paths-title" className="sp-section__title">
            Get involved
          </h2>
          <p className="spSectionLead">
            Choose the role that fits you today. You can add another role later
            using the same login. Businesses can list offers for free.
          </p>
          {children}
        </div>
      </section>

      <section
        className="spRave sp-section sp-section--subtle"
        data-testid="home-rave-shelter-teaser"
        aria-labelledby="u1-rave-title"
      >
        <div className="sp-container spRaveLayout">
          <div>
            <img
              className="spRaveMark"
              src={`${base}brand/RAVE Shelter/rave-shelter-logo-mark.svg`}
              alt="RAVE Shelter"
              width={150}
              height={81}
            />
            <h2 id="u1-rave-title" className="sp-section__title">
              Our community initiative for shelter support, everywhere.
            </h2>
            <p className="spSectionLead">
              RAVE Shelter connects festival vendors, ravers, and shelter
              supporters. Offers are subject to each participating provider’s
              terms and availability.
            </p>
            <div className="spHeroActions">
              <Button to="/rave" data-side="people">
                See the RAVE Shelter mission <ArrowRight aria-hidden="true" />
              </Button>
              <Button to="/marketplace?channel=rave" variant="secondary">
                Browse RAVE offers
              </Button>
            </div>
          </div>
          <div className="spRaveLinks">
            <Link className="spTextLink" to="/lostpaws">
              Explore LostPaws <ArrowRight aria-hidden="true" />
            </Link>
            <Link className="spTextLink" to="/sevenstars">
              Seven Star Shelters <ArrowRight aria-hidden="true" />
            </Link>
            <Link className="spTextLink" to="/events">
              Events <ArrowRight aria-hidden="true" />
            </Link>
            <p>
              Independent community initiative. No festival affiliation or
              endorsement is implied.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
