import {
  ArrowRight,
  BadgePercent,
  BookHeart,
  Check,
  MapPin,
  PawPrint,
} from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "../design/ui";
import { personaLandings } from "../lib/persona-landings";
import { HomeHeroMark } from "./HomeHeroMark";
import { PlateHomePath, SpotHouseHeart } from "./illustrations";
import { asset, plates } from "./PersonaLanding";
import "./home-value.css";

/**
 * Public home. Visitors pick who they are and land on that audience's value
 * page first; the signup form comes after they have seen what they get.
 * A signed-in Guardian keeps the direct "Add your pet" action.
 */
export function HomePage({ petPath }: { petPath: string }) {
  const base = import.meta.env.BASE_URL;
  const signedInGuardian = petPath === "/pets/new";
  return (
    <div className="spHome">
      <section className="spHero sp-inverse" aria-labelledby="u1-home-title">
        <div className="sp-container spHeroLayout">
          <div className="spHeroCopy">
            <h1 id="u1-home-title">Shelter adoption, rewarded.</h1>
            <p className="spHeroLead">
              Participating businesses can reward Certified Shelter Pets with
              bigger offers on food, care and everyday services. Your free
              PawsPort keeps your pet’s record and shelter confirmation in one
              place.
            </p>
            <div className="spHeroActions">
              {signedInGuardian ? (
                <Button to={petPath} data-side="pets">
                  Add your pet <PawPrint aria-hidden="true" />
                </Button>
              ) : (
                <Button to="/participate/guardians" data-side="pets">
                  See how Guardians save <ArrowRight aria-hidden="true" />
                </Button>
              )}
              <Button to="/marketplace" variant="secondary">
                Browse the Marketplace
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

      <AudienceSwitcher />

      <section className="hvPath" aria-labelledby="hv-path-title">
        <div className="sp-container">
          <div className="hvPathHead">
            <h2 id="hv-path-title" className="hvH2">
              From adoption day to bigger offers.
            </h2>
            <p className="hvLead">
              Certified Shelter Pet rewards are tied to a verified shelter
              adoption. That link is what makes ShelterPawtners more than a
              coupon directory.
            </p>
          </div>
          <PlateHomePath className="hvPathPlate" />
          <ol className="hvPathSteps">
            <li>
              <SpotHouseHeart className="hvStepIcon" />
              <h3>Adopt</h3>
              <p>Bring home a pet from a shelter or rescue.</p>
            </li>
            <li>
              <BookHeart
                className="hvStepIcon"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h3>Confirm</h3>
              <p>
                Your shelter confirms the adoption, and your pet becomes a
                Certified Shelter Pet in its PawsPort.
              </p>
            </li>
            <li>
              <BadgePercent
                className="hvStepIcon"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h3>Use offers</h3>
              <p>
                Claim bigger offers from participating businesses, following
                each offer’s terms.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className="spPassportBand" aria-labelledby="u1-passport-title">
        <div className="sp-container spPassportLayout">
          <span className="spIconTile" aria-hidden="true">
            <BookHeart />
          </span>
          <div>
            <h2 id="u1-passport-title">PawsPort</h2>
            <p>
              Start a private record of your pet’s identity and shelter
              adoption. Core features are free for Pet Guardians.
            </p>
          </div>
          <Link className="spTextLink" to="/passport">
            Learn about the PawsPort <ArrowRight aria-hidden="true" />
          </Link>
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

/**
 * "Start with who you are": an accessible tab set (WAI-ARIA tabs pattern,
 * automatic activation). Each panel previews one audience's value and links
 * to its landing page; the account form is one step further on.
 */
function AudienceSwitcher() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const select = (index: number) => {
    const next = (index + personaLandings.length) % personaLandings.length;
    setActive(next);
    tabs.current[next]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const moves: Record<string, number> = {
      ArrowRight: active + 1,
      ArrowDown: active + 1,
      ArrowLeft: active - 1,
      ArrowUp: active - 1,
      Home: 0,
      End: personaLandings.length - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    select(moves[event.key]);
  };
  const landing = personaLandings[active];
  const Plate = plates[landing.plate];

  return (
    <section className="hvAudience" aria-labelledby="hv-audience-title">
      <div className="sp-container">
        <div className="hvAudienceHead">
          <h2 id="hv-audience-title" className="hvH2">
            Start with who you are.
          </h2>
          <p className="hvLead">
            See what you get before you sign up. Every role is free to join.
            Businesses can list offers for free.
          </p>
        </div>
        <div className="hvTabs" role="tablist" aria-label="Choose who you are">
          {personaLandings.map((item, index) => (
            <button
              key={item.slug}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`hv-tab-${item.slug}`}
              aria-selected={index === active}
              aria-controls={`hv-panel-${item.slug}`}
              tabIndex={index === active ? 0 : -1}
              data-tone={item.tone}
              className="hvTab"
              onClick={() => setActive(index)}
              onKeyDown={onKeyDown}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div
          key={landing.slug}
          className="hvPanel"
          role="tabpanel"
          id={`hv-panel-${landing.slug}`}
          aria-labelledby={`hv-tab-${landing.slug}`}
          data-tone={landing.tone}
          tabIndex={0}
        >
          <figure className="hvPanelMedia">
            <img
              src={asset(landing.photo.src)}
              alt={landing.photo.alt}
              width={1600}
              height={1067}
              loading="lazy"
            />
            <span className="hvPanelPlate" aria-hidden="true">
              <Plate />
            </span>
          </figure>
          <div className="hvPanelCopy">
            <h3>{landing.teaser.headline}</h3>
            <ul>
              {landing.teaser.points.map((point) => (
                <li key={point}>
                  <Check aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
            <div className="hvPanelActions">
              <Button to={`/participate/${landing.slug}`}>
                See what {landing.label} get <ArrowRight aria-hidden="true" />
              </Button>
              <Link className="spTextLink" to={landing.primary.to}>
                Ready now? Create a free account
              </Link>
            </div>
          </div>
        </div>
        <p className="hvMore">
          Vets, retailers, technology partners, animal welfare networks and
          volunteers:{" "}
          <Link className="spTextLink" to="/participate">
            see more ways to participate <ArrowRight aria-hidden="true" />
          </Link>
        </p>
      </div>
    </section>
  );
}
