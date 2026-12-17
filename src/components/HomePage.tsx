import {
  ArrowRight,
  BadgePercent,
  HandHeart,
  HeartHandshake,
  MapPin,
  PawPrint,
  Shirt,
  Store,
  type LucideIcon,
} from "lucide-react";
import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { Button } from "../design/ui";
import "./home-value.css";
import "./home-story.css";

// The ShelterCARD motion set (issue 610), in its own chunk so the entry bundle
// every visitor downloads stays within budget. The hero copy is eager, so the
// heading never waits on it.
const HomeHeroCard = lazy(() =>
  import("./home/HomeShelterCardMotion").then((m) => ({
    default: m.HomeHeroCard,
  })),
);
const HomeBookletLoop = lazy(() =>
  import("./home/HomeShelterCardMotion").then((m) => ({
    default: m.HomeBookletLoop,
  })),
);

/**
 * Public home, mobile first (R5.16 polish). Four short hooks, aimed at
 * Guardians and the offers:
 *
 * 1. Hero, on a light surface that stands apart from the dark header: the
 *    promise, the turning ShelterCARD and the two main actions.
 * 2. How it works in three steps, beside the card opening its book of offers.
 * 3. Where you fit: one line and one link per role.
 * 4. The mission in one line, then the RAVE Shelter pointer.
 *
 * The long pet profile pair, the nine-step network story, the punch band and
 * the separate "why" section left the home page in this pass; their content
 * lives on /sheltercard, /how-it-works, /passport and /about. Every statement
 * stays supportable (PRODUCT.md, OD-003): no savings totals, ratings or
 * outcomes.
 */
export function HomePage({ petPath }: { petPath: string }) {
  const signedInGuardian = petPath === "/pets/new";
  return (
    <div className="spHome">
      <section className="spHero hhHero" aria-labelledby="u1-home-title">
        <div className="sp-container spHeroLayout hhHeroLayout">
          <div className="spHeroCopy hhHeroTop">
            <h1 id="u1-home-title">
              ShelterCARD is the best value in pet care.
            </h1>
            <p className="hhHook">Exclusive savings for adopted pets.</p>
            <p className="hhHeroLead">
              We reward adoption. Your shelter pet’s ShelterCARD unlocks new
              discounts from local businesses, for life.
            </p>
          </div>
          {/* Card slot: the demo card today. Ruby's Royal Oak ShelterCARD
              takes this place once its component lands. */}
          <div className="hhHeroBook" data-card-slot="hero">
            <Suspense
              fallback={<div className="hhBookHold" aria-hidden="true" />}
            >
              <HomeHeroCard />
            </Suspense>
          </div>
          <div className="spHeroCopy hhHeroRest">
            <div className="spHeroActions">
              {signedInGuardian ? (
                <Button to={petPath} data-side="pets">
                  Add your pet <PawPrint aria-hidden="true" />
                </Button>
              ) : (
                <Button to="/participate/guardians" data-side="pets">
                  See what you get <ArrowRight aria-hidden="true" />
                </Button>
              )}
              <Button to="/marketplace" variant="secondary">
                Browse offers
              </Button>
            </div>
            <p className="spHeroLaunch">
              <MapPin aria-hidden="true" />
              Signups are open across the U.S. We’re starting in Metro Detroit
              and Michigan. Offers come from participating businesses, subject
              to availability and each offer’s terms.
            </p>
          </div>
        </div>
      </section>

      <WhyShelterCard />
      <HowItWorks />
      <WhereYouFit />
      <Mission signedInGuardian={signedInGuardian} petPath={petPath} />
      <RaveStrip />
    </div>
  );
}

const values: {
  key: string;
  title: string;
  body: string;
  icon: LucideIcon;
  tone: string;
  link?: { to: string; label: string };
}[] = [
  {
    key: "adopt",
    title: "We reward adoption.",
    body: "Adopted pets get exclusive savings on food, care and services, so choosing a shelter pet pays off.",
    icon: HeartHandshake,
    tone: "pets",
  },
  {
    key: "local",
    title: "Free for local pet businesses.",
    body: "Local Pawtners join at no cost and post new discounts made only for adopted pets.",
    icon: Store,
    tone: "business",
    link: { to: "/participate/pet-businesses", label: "Join as a business" },
  },
  {
    key: "people",
    title: "Rewards for you, too.",
    body: "Offers for people, like clothing and restaurants, from businesses that back your local shelter.",
    icon: Shirt,
    tone: "offers",
    link: { to: "/marketplace?channel=rave", label: "See offers for people" },
  },
  {
    key: "give",
    title: "Give back to your community.",
    body: "Pawtners will pledge part of each redeemed offer to local shelters. Donations are coming soon.",
    icon: HandHeart,
    tone: "shelter",
  },
];

/** The four reasons to care, in Jim's order of weight. */
function WhyShelterCard() {
  return (
    <section className="hhWhy" aria-labelledby="hh-why-card-title">
      <div className="sp-container">
        <h2 id="hh-why-card-title" className="hvH2 hhH2">
          Adoption, rewarded.
        </h2>
        <ul className="hhValueList">
          {values.map((value) => {
            const Icon = value.icon;
            return (
              <li key={value.key} className="hhValue" data-tone={value.tone}>
                <span className="hhRoleIcon" aria-hidden="true">
                  <Icon />
                </span>
                <h3>{value.title}</h3>
                <p>{value.body}</p>
                {value.link && (
                  <Link className="spTextLink" to={value.link.to}>
                    {value.link.label} <ArrowRight aria-hidden="true" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

const steps: { title: string; body: string }[] = [
  {
    title: "Adopt, or join with your shelter pet.",
    body: "Start a free pet profile in a few minutes.",
  },
  {
    title: "Your shelter confirms it.",
    body: "Your pet’s ShelterCARD unlocks.",
  },
  {
    title: "Redeem offers at local Pawtners.",
    body: "Every offer you redeem adds a punch to the card.",
  },
];

/** The card is the cover; it opens to the book of offers. */
function HowItWorks() {
  return (
    <section
      id="how-sheltercard"
      className="hhHow hhAnchor"
      aria-labelledby="hh-how-title"
    >
      <div className="sp-container hhHowLayout">
        <div className="hhHowCopy">
          <h2 id="hh-how-title" className="hvH2 hhH2">
            Your card opens a book of offers.
          </h2>
          <ol className="hhSteps">
            {steps.map((step, i) => (
              <li key={step.title}>
                <span className="hhStepNum" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link className="spTextLink" to="/sheltercard">
            How the ShelterCARD works <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <Suspense fallback={<div className="hhLoopHold" aria-hidden="true" />}>
          <HomeBookletLoop />
        </Suspense>
      </div>
    </section>
  );
}

const roles: {
  key: string;
  tone: "pets" | "offers" | "shelter" | "business";
  icon: LucideIcon;
  title: string;
  body: string;
  to: string;
}[] = [
  {
    key: "guardians",
    tone: "pets",
    icon: PawPrint,
    title: "Guardians",
    body: "Free card, exclusive offers, one record for your pet.",
    to: "/participate/guardians",
  },
  {
    key: "offers",
    tone: "offers",
    icon: BadgePercent,
    title: "Offers",
    body: "See what participating businesses offer today.",
    to: "/marketplace",
  },
  {
    key: "shelters",
    tone: "shelter",
    icon: HeartHandshake,
    title: "Shelters and rescues",
    body: "Confirm adoptions free and send adopters home with more.",
    to: "/participate/shelters-and-rescues",
  },
  {
    key: "business",
    tone: "business",
    icon: Store,
    title: "Businesses and vets",
    body: "Become a Pawtner and reach new adopters on your terms.",
    to: "/participate/pet-businesses",
  },
];

/** One line and one link per role; each landing page tells the rest. */
function WhereYouFit() {
  return (
    <section className="hhFit" aria-labelledby="hh-fit-title">
      <div className="sp-container">
        <h2 id="hh-fit-title" className="hvH2 hhH2">
          Find your place.
        </h2>
        <p className="hhFitLead">Every role is free to join.</p>
        <ul className="hhRoleList">
          {roles.map((role) => {
            const Icon = role.icon;
            return (
              <li key={role.key} data-tone={role.tone}>
                <Link className="hhRole" to={role.to}>
                  <span className="hhRoleIcon" aria-hidden="true">
                    <Icon />
                  </span>
                  <span className="hhRoleText">
                    <strong>{role.title}</strong>
                    <span>{role.body}</span>
                  </span>
                  <ArrowRight className="hhRoleArrow" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** The mission, in one line, with one way in. */
function Mission({
  signedInGuardian,
  petPath,
}: {
  signedInGuardian: boolean;
  petPath: string;
}) {
  return (
    <section className="hhMission sp-inverse" aria-labelledby="hh-why-title">
      <div className="sp-container hhMissionLayout">
        <div>
          <h2 id="hh-why-title" className="hhMissionTitle">
            More adoptions that last. Fewer avoidable deaths in shelters.
          </h2>
          <p>
            Families hold back from adopting over the cost of care. When
            shelters, businesses and neighbors team up, choosing a shelter pet
            comes with real help.
          </p>
        </div>
        <div className="hsCloseActions">
          {signedInGuardian ? (
            <Button to={petPath} data-side="pets">
              Add your pet <PawPrint aria-hidden="true" />
            </Button>
          ) : (
            <Button to="/participate/guardians" data-side="pets">
              Get your ShelterCARD <ArrowRight aria-hidden="true" />
            </Button>
          )}
          <Link className="hhWhyLink" to="/about">
            Read why we started <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

/** RAVE Shelter: a short pointer, not a feature section. */
function RaveStrip() {
  const base = import.meta.env.BASE_URL;
  return (
    <section
      className="hsRave"
      data-testid="home-rave-shelter-teaser"
      aria-labelledby="u1-rave-title"
    >
      <div className="sp-container hsRaveLayout">
        <img
          className="hsRaveMark"
          src={`${base}brand/RAVE Shelter/rave-shelter-logo-mark.svg`}
          alt="RAVE Shelter"
          width={96}
          height={52}
        />
        <div className="hsRaveCopy">
          <h2 id="u1-rave-title">
            Our community initiative for shelter support, everywhere.
          </h2>
          <p>
            RAVE Shelter brings festival vendors and shelter supporters
            together. Independent community initiative; no festival affiliation
            or endorsement is implied.
          </p>
        </div>
        <div className="hsRaveLinks">
          <Link className="spTextLink" to="/rave">
            See the RAVE Shelter mission <ArrowRight aria-hidden="true" />
          </Link>
          <Link className="spTextLink" to="/marketplace?channel=rave">
            Browse RAVE offers <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
