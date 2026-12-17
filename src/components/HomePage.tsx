import {
  ArrowRight,
  BadgePercent,
  BookHeart,
  MapPin,
  PawPrint,
  Store,
  type LucideIcon,
} from "lucide-react";
import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { Button } from "../design/ui";
import { HomeHeroMark } from "./HomeHeroMark";
import "./home-value.css";
import "./home-story.css";

// pet profile story (issue 558): its own chunk, so the entry bundle that every
// visitor downloads stays within budget. All three come from one module; the
// hero copy around the book is eager, so the heading never waits on it.
import { BrandTagline } from "./BrandTagline";
// The ShelterCARD motion set (issue 610): the turning card and the punch loop.
const HomeHeroCard = lazy(() =>
  import("./home/HomeShelterCardMotion").then((m) => ({
    default: m.HomeHeroCard,
  })),
);
const HomePunchLoop = lazy(() =>
  import("./home/HomeShelterCardMotion").then((m) => ({
    default: m.HomePunchLoop,
  })),
);
const HomePawsPortPair = lazy(() =>
  import("./pawsport/HomeStory").then((m) => ({
    default: m.HomePawsPortPair,
  })),
);
const HomeNetworkStory = lazy(() =>
  import("./pawsport/HomeStory").then((m) => ({
    default: m.HomeNetworkStory,
  })),
);

/**
 * Public home (R5.6, issue 558): one story from top to bottom.
 *
 * 1. Hook: adoption now has rewards, beside the working pet profile.
 * 2. Local businesses become Pawtners; the pet profile keeps track.
 * 3. Every pet can have a pet profile; shelter pets get more.
 * 4. How the ShelterCARD works (the network story).
 * 5. Why we are doing this.
 * 6. Where you fit: Guardians and pets, then shelters, then vets,
 *    businesses and partners. Each links to its landing page first.
 * 7. Close, then the RAVE Shelter strip.
 *
 * Sections that used to live here moved to other pages (see
 * home/MovedSections.tsx). Every statement stays supportable (PRODUCT.md,
 * OD-003): no savings totals, percentages, ratings or outcomes.
 */
export function HomePage({ petPath }: { petPath: string }) {
  const signedInGuardian = petPath === "/pets/new";
  return (
    <div className="spHome">
      <section
        className="spHero hhHero sp-inverse"
        aria-labelledby="u1-home-title"
      >
        <div className="hhWatermark" aria-hidden="true">
          <HomeHeroMark />
        </div>
        <div className="sp-container spHeroLayout hhHeroLayout">
          <div className="spHeroCopy hhHeroTop">
            <h1 id="u1-home-title">Adoption now has rewards.</h1>
            <BrandTagline />
            <p className="hhHook">
              Meet the ShelterCARD. Once your shelter confirms the adoption, it
              unlocks exclusive savings for your pet, for life.
            </p>
          </div>
          <div className="hhHeroBook">
            <Suspense
              fallback={<div className="hhBookHold" aria-hidden="true" />}
            >
              <HomeHeroCard />
            </Suspense>
          </div>
          <div className="spHeroCopy hhHeroRest">
            <p className="spHeroLead">
              Local businesses join as Pawtners and offer adopted shelter pets
              more on food, care and everyday services. Already have a shelter
              pet? Join free, ask your shelter to confirm, and start getting
              rewards.
            </p>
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
              <Button href="#how-pawsport" variant="secondary">
                How the ShelterCARD works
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

      <PunchBand />
      <Pawtners />
      <TwoPawsPorts />
      <div id="how-pawsport" className="hhAnchor">
        <Suspense
          fallback={<div className="hpNetworkHold" aria-hidden="true" />}
        >
          <HomeNetworkStory />
        </Suspense>
      </div>
      <WhyThisMatters />
      <WhereYouFit />
      <ClosingCall signedInGuardian={signedInGuardian} petPath={petPath} />
      <RaveStrip />
    </div>
  );
}

const flow: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Store,
    title: "A Pawtner makes an offer",
    body: "Pet stores, groomers, trainers and neighborhood shops set their own offers, with more for Certified Shelter Pets.",
  },
  {
    icon: BadgePercent,
    title: "You claim it",
    body: "Find it in the Marketplace, see who qualifies and when it ends, then use it at the business.",
  },
  {
    icon: BookHeart,
    title: "Your pet profile keeps track",
    body: "Each claim is stamped into your pet’s profile with the date and a unique code, so nothing gets lost.",
  },
];

/** Business Pawtners make the offers; the pet profile tracks every claim. */
/** Just below the hero: every redeemed offer is a punch (issue 610 motion set). */
function PunchBand() {
  return (
    <section className="hhPunch" aria-labelledby="hh-punch-title">
      <div className="sp-container hhPunchLayout">
        <div className="hhPunchCopy">
          <h2 id="hh-punch-title" className="hvH2 hhH2">
            A punch for every offer you redeem.
          </h2>
          <p className="hvLead">
            Show your ShelterCARD at a participating business and redeem an
            offer. Each one adds a house-shaped punch to the card, and every
            fifth punch is a violet milestone.
          </p>
          <Link className="spTextLink" to="/sheltercard">
            See how the ShelterCARD works <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <Suspense fallback={<div className="hhPunchHold" aria-hidden="true" />}>
          <HomePunchLoop />
        </Suspense>
      </div>
    </section>
  );
}

function Pawtners() {
  return (
    <section className="hhPawtners" aria-labelledby="hh-pawtners-title">
      <div className="sp-container">
        <h2 id="hh-pawtners-title" className="hvH2 hhH2">
          Local businesses become Pawtners. Your pet profile keeps track.
        </h2>
        <p className="hvLead">
          Pawtners are businesses that want to help shelter pets find homes.
          They make offers just for Guardians, and adopted shelter pets get the
          best of them.
        </p>
        <ol className="hhFlow">
          {flow.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title}>
                <span className="hhFlowIcon" aria-hidden="true">
                  <Icon />
                </span>
                <h3>
                  {item.title} <span className="hhChip is-today">Today</span>
                </h3>
                <p>{item.body}</p>
              </li>
            );
          })}
        </ol>
        <div className="hsLinks hhLinks">
          <Link className="spTextLink" to="/marketplace">
            Browse current offers <ArrowRight aria-hidden="true" />
          </Link>
          <Link className="spTextLink" to="/participate/pet-businesses">
            Own a pet business? Become a Pawtner{" "}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

/** All pets benefit; shelter pets get extra, exclusive rewards. */
function TwoPawsPorts() {
  return (
    <section className="hhTwo" aria-labelledby="hh-two-title">
      <div className="sp-container hhTwoLayout">
        <div className="hhTwoCopy">
          <h2 id="hh-two-title" className="hvH2 hhH2">
            Every pet can have a profile. Shelter pets get a ShelterCARD.
          </h2>
          <p className="hvLead">
            All pets benefit: one private record for their whole life, and
            everyday offers from participating businesses.
          </p>
          <p className="hhTwoExtra">
            Adopted from a shelter or rescue? Once the shelter confirms it, your
            pet’s profile becomes Shelter Certified and unlocks extra, exclusive
            rewards just for them.
          </p>
          <Link className="spTextLink" to="/passport">
            Inside the pet profile <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <Suspense fallback={<div className="hhPairHold" aria-hidden="true" />}>
          <HomePawsPortPair />
        </Suspense>
      </div>
    </section>
  );
}

/** The mission, from the heart. */
function WhyThisMatters() {
  return (
    <section className="hhWhy sp-inverse" aria-labelledby="hh-why-title">
      <div className="sp-container hhWhyLayout">
        <h2 id="hh-why-title" className="hhWhyTitle">
          Why we’re doing this.
        </h2>
        <div className="hhWhyBody">
          <p>
            Good pets wait in shelters while families who would love them hold
            back over the cost of food, vet visits and everyday care, at a time
            when many families are already stretched.
          </p>
          <p>
            We believe a community can change that. When shelters, businesses,
            vets and neighbors come together as Pawtners, choosing a shelter pet
            comes with real help: savings on the cost, support with the care,
            and people in your corner.
          </p>
          <p className="hhWhyGoal">
            More adoptions that last. Fewer avoidable deaths in shelters.
          </p>
          <Link className="hhWhyLink" to="/about">
            Read why we started <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

type Status = "Today" | "Planned";
const roles: {
  key: string;
  tone: "pets" | "shelter" | "business";
  title: string;
  steps: { text: string; status: Status }[];
  cta: { label: string; to: string };
  more?: { label: string; to: string };
}[] = [
  {
    key: "guardians",
    tone: "pets",
    title: "Guardians and pets",
    steps: [
      {
        text: "Adopt from a shelter or rescue, or join with the shelter pet you already have.",
        status: "Today",
      },
      {
        text: "Start your free pet profile and ask your shelter to confirm.",
        status: "Today",
      },
      {
        text: "Get the Certified Shelter Pet Stamp and claim exclusive offers.",
        status: "Today",
      },
    ],
    cta: { label: "What Guardians get", to: "/participate/guardians" },
  },
  {
    key: "shelters",
    tone: "shelter",
    title: "Shelters and rescues",
    steps: [
      {
        text: "Confirm adoptions through a secure, single-purpose link. Free, with no subscription.",
        status: "Today",
      },
      {
        text: "Send adopters home with savings and support that keep going.",
        status: "Today",
      },
      {
        text: "Start a pet’s profile on the day they arrive.",
        status: "Planned",
      },
    ],
    cta: {
      label: "What shelters get",
      to: "/participate/shelters-and-rescues",
    },
  },
  {
    key: "partners",
    tone: "business",
    title: "Vets, businesses and partners",
    steps: [
      {
        text: "Register free and publish offers on your own terms.",
        status: "Today",
      },
      {
        text: "Vets and care providers join a care network with adopter benefits.",
        status: "Planned",
      },
      {
        text: "Give back to local shelters. Coming soon.",
        status: "Planned",
      },
    ],
    cta: { label: "What businesses get", to: "/participate/pet-businesses" },
    more: { label: "Vets and other partners", to: "/participate" },
  },
];

/** Where you fit, in the owner's order: Guardians, shelters, then partners. */
function WhereYouFit() {
  return (
    <section className="hhFit" aria-labelledby="hh-fit-title">
      <div className="sp-container">
        <h2 id="hh-fit-title" className="hvH2 hhH2">
          Adoption now has rewards. Here’s where you fit.
        </h2>
        <p className="hvLead">
          Everyone who joins makes it easier to choose a shelter pet. See what
          you get before you sign up; every role is free to join.
        </p>
        <ol className="hhFitList">
          {roles.map((role) => (
            <li key={role.key} className="hhFitRole" data-tone={role.tone}>
              <h3>{role.title}</h3>
              <ol className="hhFitSteps">
                {role.steps.map((step) => (
                  <li key={step.text}>
                    <span>{step.text}</span>
                    <span className={`hhChip is-${step.status.toLowerCase()}`}>
                      {step.status}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="hhFitActions">
                <Button to={role.cta.to} variant="secondary">
                  {role.cta.label} <ArrowRight aria-hidden="true" />
                </Button>
                {role.more && (
                  <Link className="spTextLink" to={role.more.to}>
                    {role.more.label} <ArrowRight aria-hidden="true" />
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function ClosingCall({
  signedInGuardian,
  petPath,
}: {
  signedInGuardian: boolean;
  petPath: string;
}) {
  return (
    <section className="hsClose sp-inverse" aria-labelledby="hs-close-title">
      <div className="sp-container hsCloseLayout">
        <div>
          <h2 id="hs-close-title" className="hsCloseTitle">
            Adoption now has rewards. See what’s in it for you.
          </h2>
          <p>
            Read exactly what Guardians get, how the shelter confirms, and which
            offers your pet can claim. Joining is free.
          </p>
          <BrandTagline />
        </div>
        <div className="hsCloseActions">
          {signedInGuardian ? (
            <Button to={petPath} data-side="pets">
              Add your pet <PawPrint aria-hidden="true" />
            </Button>
          ) : (
            <Button to="/participate/guardians" data-side="pets">
              See what Guardians get <ArrowRight aria-hidden="true" />
            </Button>
          )}
          <Button to="/participate" variant="secondary">
            Shelter, vet or business? Find your role
          </Button>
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
