import {
  ArrowRight,
  BadgeCheck,
  CalendarHeart,
  Fingerprint,
  HeartHandshake,
  Lock,
  MapPin,
  PawPrint,
  ShieldCheck,
  Store,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import "./home-polish.css";

export function HomePage({
  petPath,
  children,
}: {
  petPath: string;
  children: ReactNode;
}) {
  return (
    <div className="u1Home">
      <section className="u1Hero" aria-labelledby="u1-home-title">
        <div className="shell u1HeroLayout">
          <div className="u1HeroCopy">
            <p className="hpEyebrow">
              <HeartHandshake aria-hidden="true" />
              Free for Pet Guardians
            </p>
            <h1 id="u1-home-title">
              Better pet care starts with a{" "}
              <span className="hpMark">connected community.</span>
            </h1>
            <p className="u1Lead">
              Care and savings for life after adoption. Keep your pet’s story
              together and find offers from participating businesses.
            </p>
            <div className="u1Actions">
              <Link className="u1Button" data-side="pets" to={petPath}>
                Add your pet <PawPrint aria-hidden="true" />
              </Link>
              <Link className="u1Button u1ButtonSecondary" to="/marketplace">
                Browse the Marketplace <ArrowRight aria-hidden="true" />
              </Link>
            </div>
            <p className="u1Launch">
              <MapPin aria-hidden="true" />
              Signups are open across the U.S. We’re starting in Metro Detroit
              and Michigan.
            </p>
          </div>
          <aside className="u1Passport" aria-labelledby="u1-passport-title">
            <span className="u1PassportIcon">
              <ShieldCheck aria-hidden="true" />
            </span>
            <h2 id="u1-passport-title">PawsPort</h2>
            <p>
              Start a private record of your pet’s identity and adoption story.
              Core features are free for Pet Guardians.
            </p>
            <ul className="hpPassportList">
              <li>
                <Fingerprint aria-hidden="true" />
                One identity for your pet
              </li>
              <li>
                <CalendarHeart aria-hidden="true" />
                Their adoption story, kept together
              </li>
              <li>
                <Lock aria-hidden="true" />
                Kept as a private record
              </li>
            </ul>
            <Link className="u1TextLink" to="/passport">
              Learn about the PawsPort <ArrowRight aria-hidden="true" />
            </Link>
          </aside>
        </div>
      </section>

      <section className="u1Paths shell" aria-labelledby="u1-paths-title">
        <p className="hpEyebrow hpEyebrowQuiet">
          <BadgeCheck aria-hidden="true" />
          Guardians, shelters and pet businesses
        </p>
        <h2 id="u1-paths-title">Get involved</h2>
        <p>
          Choose the role that fits you today. You can add another role later
          using the same login. Businesses can list offers for free.
        </p>
        {children}
      </section>

      <section
        className="u1Rave"
        data-testid="home-rave-shelter-teaser"
        aria-labelledby="u1-rave-title"
      >
        <div className="shell u1RaveLayout">
          <div>
            <p className="u1RaveLabel">RAVE Shelter</p>
            <h2 id="u1-rave-title">
              Our community initiative for shelter support, everywhere.
            </h2>
            <p>
              RAVE Shelter connects festival vendors, ravers, and shelter
              supporters. Offers are subject to each participating provider’s
              terms and availability.
            </p>
            <div className="u1Actions">
              <Link className="u1Button" data-side="people" to="/rave">
                See the RAVE Shelter mission <ArrowRight aria-hidden="true" />
              </Link>
              <Link
                className="u1Button u1ButtonSecondary"
                to="/marketplace?channel=rave"
              >
                Browse RAVE offers <Store aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className="u1RaveLinks">
            <Link className="u1TextLink" to="/lostpaws">
              Explore LostPaws <ArrowRight aria-hidden="true" />
            </Link>
            <Link className="u1TextLink" to="/sevenstars">
              Seven Star Shelters <ArrowRight aria-hidden="true" />
            </Link>
            <Link className="u1TextLink" to="/events">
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
