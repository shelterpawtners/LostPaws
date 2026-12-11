import {
  ArrowRight,
  BadgePercent,
  BookHeart,
  Building2,
  Check,
  Eye,
  HeartHandshake,
  Home,
  Lock,
  MapPin,
  PawPrint,
  ShieldCheck,
  Store,
  type LucideIcon,
} from "lucide-react";
import { lazy, Suspense, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "../design/ui";
import { personaLandings } from "../lib/persona-landings";
import { HomeHeroMark } from "./HomeHeroMark";
import { PlateHomePath } from "./illustrations";
import { asset, plates } from "./PersonaLanding";
import "./home-value.css";
import "./home-story.css";

// PawsPort story (issue 558, P5): its own chunk, so the entry bundle that
// every visitor downloads stays within budget. Both come from one module.
const HomePawsPortBanner = lazy(() =>
  import("./pawsport/HomeStory").then((m) => ({
    default: m.HomePawsPortBanner,
  })),
);
const HomeNetworkStory = lazy(() =>
  import("./pawsport/HomeStory").then((m) => ({
    default: m.HomeNetworkStory,
  })),
);

/**
 * Public home. The page tells the story in the order a first-time visitor
 * needs it: what this is, why it matters, how it works end to end, who pays
 * what, what each audience gets, and what is still planned. Each section
 * links to the page that carries the detail. RAVE Shelter stays as a short
 * strip near the end. A signed-in Guardian keeps the direct "Add your pet"
 * action.
 *
 * Every statement must stay supportable (PRODUCT.md): no savings totals,
 * ratings, outcomes or partnerships the data does not show.
 */
export function HomePage({ petPath }: { petPath: string }) {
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

      <WhyWeExist />
      <Suspense fallback={<div className="hpBannerHold" aria-hidden="true" />}>
        <HomePawsPortBanner />
      </Suspense>
      <HowItWorks />
      <WhoPaysWhat />
      <AudienceSwitcher />
      <PawsPortPreview />
      <Suspense fallback={<div className="hpNetworkHold" aria-hidden="true" />}>
        <HomeNetworkStory />
      </Suspense>
      <Principles />
      <ComingNext />
      <ClosingCall signedInGuardian={signedInGuardian} petPath={petPath} />
      <RaveStrip />
    </div>
  );
}

/** The story: the problem in plain words and why the reward follows the pet. */
function WhyWeExist() {
  return (
    <section className="hsStory" aria-labelledby="hs-story-title">
      <div className="sp-container hsStoryLayout">
        <h2 id="hs-story-title" className="hsStatement">
          A shelter pet should be the <em>easiest</em> pet to keep.
        </h2>
        <div className="hsStoryBody">
          <p>
            Adoption day is the start. Food, vet visits, grooming and training
            follow for years, and those costs add up for every family that
            adopts.
          </p>
          <p>
            ShelterPawtners asks businesses, not adopters, to reward that
            choice. When a shelter confirms an adoption, the pet’s free PawsPort
            shows it, and participating businesses can offer that pet more.
            Shelters get adopters who are supported after they leave. Businesses
            reach people who chose to adopt.
          </p>
          <p className="hsStoryGoal">
            The goal is simple: more adoptions that last, and fewer avoidable
            deaths in shelters.
          </p>
          <div className="hsLinks">
            <Link className="spTextLink" to="/about">
              Read why we started <ArrowRight aria-hidden="true" />
            </Link>
            <Link className="spTextLink" to="/ecosystem">
              How the pieces fit together <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

type Role = "guardian" | "shelter" | "business";
const roleNames: Record<Role, string> = {
  guardian: "Guardian",
  shelter: "Shelter",
  business: "Business",
};

const steps: {
  role: Role;
  icon: LucideIcon;
  title: string;
  body: string;
  link: { label: string; to: string };
  planned?: boolean;
}[] = [
  {
    role: "guardian",
    icon: Home,
    title: "Adopt from a shelter or rescue",
    body: "Bring a pet home and start its free PawsPort, the record that will carry its adoption.",
    link: { label: "What a Guardian gets", to: "/participate/guardians" },
  },
  {
    role: "shelter",
    icon: ShieldCheck,
    title: "The shelter confirms the adoption",
    body: "Your shelter answers a secure, single-purpose link. The shelter, not the Guardian, confirms the adoption.",
    link: { label: "How confirmation works", to: "/shelters" },
  },
  {
    role: "guardian",
    icon: BookHeart,
    title: "Your pet becomes a Certified Shelter Pet",
    body: "The confirmation is kept in the pet’s PawsPort, so it follows the pet instead of living on a coupon.",
    link: { label: "Inside the PawsPort", to: "/passport" },
  },
  {
    role: "business",
    icon: Store,
    title: "Businesses publish offers",
    body: "Participating businesses write their own terms and can set bigger offers for Certified Shelter Pets.",
    link: { label: "For pet businesses", to: "/participate/pet-businesses" },
  },
  {
    role: "guardian",
    icon: BadgePercent,
    title: "Claim offers and save",
    body: "Find offers in the Marketplace, check who qualifies and when, then use them at the business under its terms.",
    link: { label: "Browse current offers", to: "/marketplace" },
  },
  {
    role: "business",
    icon: HeartHandshake,
    title: "Businesses give back to shelters",
    body: "Participating businesses, not Guardians, are asked to fund shelter support. How pledges and giving work is still being set up.",
    link: { label: "How giving will work", to: "/give" },
    planned: true,
  },
];

/** The end-to-end loop, one step at a time, with who acts at each step. */
function HowItWorks() {
  return (
    <section className="hsHow" aria-labelledby="hs-how-title">
      <div className="sp-container">
        <div className="hsHowHead">
          <h2 id="hs-how-title" className="hvH2">
            How it all works.
          </h2>
          <p className="hvLead">
            Three groups, one pet identity. Each step names who acts, so you can
            see where you fit.
          </p>
          <PlateHomePath className="hsHowPlate" />
        </div>
        <ol className="hsSteps">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="hsStep" data-role={step.role}>
                <span className="hsStepMarker" aria-hidden="true">
                  <Icon />
                </span>
                <div className="hsStepBody">
                  <p className="hsStepMeta">
                    <span className="hsStepNumber">Step {index + 1}</span>
                    <span className="hsRoleChip" data-role={step.role}>
                      {roleNames[step.role]}
                    </span>
                    {step.planned && (
                      <span className="hsPlannedChip">Planned</span>
                    )}
                  </p>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  <Link className="spTextLink" to={step.link.to}>
                    {step.link.label} <ArrowRight aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="hsHowMore">
          <Button to="/how-it-works" variant="secondary">
            See the full walkthrough <ArrowRight aria-hidden="true" />
          </Button>
          <Link className="spTextLink" to="/faq">
            Questions? Read the FAQ <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

const exchange: {
  who: string;
  icon: LucideIcon;
  role: Role;
  does: string;
  gets: string;
  cost: string;
}[] = [
  {
    who: "Pet Guardians",
    icon: PawPrint,
    role: "guardian",
    does: "Adopt, keep a PawsPort and use offers.",
    gets: "Bigger offers for Certified Shelter Pets, and one private record for the pet.",
    cost: "Free. Guardian accounts are free, and always will be.",
  },
  {
    who: "Shelters and rescues",
    icon: ShieldCheck,
    role: "shelter",
    does: "Confirm adoptions through a secure link.",
    gets: "Adopters who are supported after adoption day, and a record that follows the pet.",
    cost: "Free, with no subscription.",
  },
  {
    who: "Pet businesses",
    icon: Building2,
    role: "business",
    does: "Publish offers on their own terms.",
    gets: "A way to reach adopters and show they support adoption.",
    cost: "Free to register and publish offers.",
  },
];

/** Who does what, who gets what, and what it costs, side by side. */
function WhoPaysWhat() {
  return (
    <section className="hsExchange" aria-labelledby="hs-exchange-title">
      <div className="sp-container">
        <h2 id="hs-exchange-title" className="hvH2">
          Free to join. Businesses fund the rewards.
        </h2>
        <p className="hvLead">
          Nobody pays to take part. Rewards come from the businesses that choose
          to offer them.
        </p>
        <table className="hsTable">
          <caption className="sp-visually-hidden">
            What each group does, gets and pays
          </caption>
          <thead>
            <tr>
              <th scope="col">Who</th>
              <th scope="col">What they do</th>
              <th scope="col">What they get</th>
              <th scope="col">Cost</th>
            </tr>
          </thead>
          <tbody>
            {exchange.map((row) => {
              const Icon = row.icon;
              return (
                <tr key={row.who} data-role={row.role}>
                  <th scope="row">
                    <span className="hsWho">
                      <span className="hsWhoIcon" aria-hidden="true">
                        <Icon />
                      </span>
                      {row.who}
                    </span>
                  </th>
                  <td data-label="What they do">{row.does}</td>
                  <td data-label="What they get">{row.gets}</td>
                  <td data-label="Cost" className="hsCost">
                    {row.cost}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="hsFootnote">
          Businesses that register before January 1, 2027 are intended to stay
          free of subscription fees. Final terms are still being confirmed.
        </p>
      </div>
    </section>
  );
}

/** A labelled example of what a PawsPort holds, beside what it is for. */
function PawsPortPreview() {
  return (
    <section className="hsPassport" aria-labelledby="u1-passport-title">
      <div className="sp-container hsPassportLayout">
        <div>
          <h2 id="u1-passport-title" className="hvH2">
            PawsPort: one record that follows your pet.
          </h2>
          <p className="hvLead">
            Start a private record of your pet’s identity and shelter adoption.
            Core features are free for Pet Guardians.
          </p>
          <ul className="hsChecks">
            <li>
              <Check aria-hidden="true" />
              The shelter’s confirmation stays with the pet.
            </li>
            <li>
              <Lock aria-hidden="true" />
              Private by default. You decide who sees what.
            </li>
            <li>
              <Eye aria-hidden="true" />
              Shelters see the confirmation request, not your whole record.
            </li>
          </ul>
          <div className="hsLinks">
            <Link className="spTextLink" to="/passport">
              Learn about the PawsPort <ArrowRight aria-hidden="true" />
            </Link>
            <Link className="spTextLink" to="/sheltercard">
              What ShelterCARD will add <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
        <figure className="hsPassportCard" aria-labelledby="hs-passport-cap">
          <figcaption id="hs-passport-cap" className="hsExampleTag">
            Example PawsPort
          </figcaption>
          <div className="hsPassportTop">
            <span className="hsPassportAvatar" aria-hidden="true">
              <PawPrint />
            </span>
            <div>
              <p className="hsPassportName">Biscuit</p>
              <p className="hsPassportSub">Adopted dog, 2 years old</p>
            </div>
          </div>
          <dl className="hsPassportFields">
            <div>
              <dt>Adopted from</dt>
              <dd>Your shelter or rescue</dd>
            </div>
            <div>
              <dt>Adoption</dt>
              <dd>
                <span className="hsStatus">
                  <ShieldCheck aria-hidden="true" /> Confirmed by the shelter
                </span>
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>Certified Shelter Pet</dd>
            </div>
            <div>
              <dt>Sharing</dt>
              <dd>Private</dd>
            </div>
          </dl>
          <p className="hsPassportNote">
            Illustration only. Names and details are examples.
          </p>
        </figure>
      </div>
    </section>
  );
}

const principles = [
  {
    title: "Registered is not verified.",
    body: "A business or shelter that signs up is shown as registered. We never call it verified unless it is.",
  },
  {
    title: "Your pet’s record is yours.",
    body: "Pet data stays separate from your account and is private unless you share it.",
  },
  {
    title: "No made-up savings.",
    body: "We publish no savings figure we have not researched. Each offer shows its own terms.",
  },
  {
    title: "Live and planned, said plainly.",
    body: "We label planned features as planned, so you know what you can use today.",
  },
];

function Principles() {
  return (
    <section className="hsPrinciples" aria-labelledby="hs-principles-title">
      <div className="sp-container">
        <h2 id="hs-principles-title" className="hvH2">
          Built to be trusted.
        </h2>
        <ul className="hsPrincipleList">
          {principles.map((item) => (
            <li key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
        <div className="hsLinks">
          <Link className="spTextLink" to="/support">
            Help and support <ArrowRight aria-hidden="true" />
          </Link>
          <Link className="spTextLink" to="/accessibility">
            Accessibility <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

const planned = [
  {
    title: "ShelterCARD",
    body: "A pass earned through verified shelter adoption.",
    to: "/sheltercard",
  },
  {
    title: "Digital Shelter Report Card",
    body: "Shelter knowledge that starts the pet’s record.",
    to: "/shelter-report-card",
  },
  {
    title: "Lost and found alerts",
    body: "Report a lost pet straight from its PawsPort.",
    to: "/lost-and-found",
  },
  {
    title: "Care provider network",
    body: "Vets, groomers and trainers with adopter benefits.",
    to: "/care-network",
  },
  {
    title: "Impact reporting",
    body: "Published only once the figures are verified.",
    to: "/impact",
  },
];

function ComingNext() {
  return (
    <section className="hsNext" aria-labelledby="hs-next-title">
      <div className="sp-container">
        <h2 id="hs-next-title" className="hvH2">
          What we’re building next.
        </h2>
        <p className="hvLead">
          None of these are live yet. Each page explains what is planned.
        </p>
        <ul className="hsNextList">
          {planned.map((item) => (
            <li key={item.to}>
              <Link className="hsNextLink" to={item.to}>
                <span className="hsPlannedChip">Planned</span>
                <span className="hsNextTitle">{item.title}</span>
                <span className="hsNextBody">{item.body}</span>
                <ArrowRight className="hsNextArrow" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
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
            Adopted a shelter pet? Start there.
          </h2>
          <p>
            Set up a free PawsPort, ask your shelter to confirm, and see which
            offers your pet qualifies for.
          </p>
        </div>
        <div className="hsCloseActions">
          {signedInGuardian ? (
            <Button to={petPath} data-side="pets">
              Add your pet <PawPrint aria-hidden="true" />
            </Button>
          ) : (
            <Button to="/register?type=guardian" data-side="pets">
              Create a free Guardian account
            </Button>
          )}
          <Button to="/participate" variant="secondary">
            Shelter or business? Find your role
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
