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
  PawPrint,
  ShieldCheck,
  Store,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../design/ui";
import { personaLandings } from "../../lib/persona-landings";
import { PlateHomePath } from "../illustrations";
import { asset, plates } from "../PersonaLanding";
import "../home-value.css";
import "../home-story.css";

/**
 * Sections that lived on the home page until R5.6 (issue 558). The owner
 * asked to keep every one and show it where it fits better, so the home page
 * can tell one story:
 *
 * - /how-it-works: WhyWeExist, HowItWorksLoop, WhoPaysWhat, AudienceSwitcher
 * - /participate/guardians: PawsPortPreview, Principles
 * - /participate: ComingNext
 *
 * Every statement must stay supportable (PRODUCT.md): no savings totals,
 * ratings, outcomes or partnerships the data does not show.
 */

/** The story: the problem in plain words and why the reward follows the pet. */
export function WhyWeExist() {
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
            choice. When a shelter confirms an adoption, the pet’s free pet
            profile shows it, and participating businesses can offer that pet
            more. Shelters get adopters who are supported after they leave.
            Businesses reach people who chose to adopt.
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
    body: "Bring a pet home and start its free pet profile, the record that will carry its adoption.",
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
    body: "The confirmation is kept in the pet’s profile, so it follows the pet instead of living on a coupon.",
    link: { label: "Inside the pet profile", to: "/passport" },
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
export function HowItWorksLoop() {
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
    does: "Adopt, keep a pet profile and use offers.",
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
export function WhoPaysWhat() {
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
          Businesses that register by December 31, 2027 are intended to stay
          free of subscription fees. Final terms are still being confirmed.
        </p>
      </div>
    </section>
  );
}

/** A labelled example of what a pet profile holds, beside what it is for. */
export function PawsPortPreview() {
  return (
    <section className="hsPassport" aria-labelledby="u1-passport-title">
      <div className="sp-container hsPassportLayout">
        <div>
          <h2 id="u1-passport-title" className="hvH2">
            Pet profile: one record that follows your pet.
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
              Health records and contact details stay private.
            </li>
            <li>
              <Eye aria-hidden="true" />
              Shelters see the confirmation request, not your whole record.
            </li>
          </ul>
          <div className="hsLinks">
            <Link className="spTextLink" to="/passport">
              Learn about the pet profile <ArrowRight aria-hidden="true" />
            </Link>
            <Link className="spTextLink" to="/sheltercard">
              About the Certified Adopted Shelter Pet Seal (CASPS){" "}
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
        <figure className="hsPassportCard" aria-labelledby="hs-passport-cap">
          <figcaption id="hs-passport-cap" className="hsExampleTag">
            Example pet profile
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

export function Principles() {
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
    title: "More Certified Shelter Pet benefits",
    body: "More adoption-exclusive benefits earned through verified shelter adoption.",
    to: "/sheltercard",
  },
  {
    title: "Digital Shelter Report Card",
    body: "Shelter knowledge that starts the pet’s record.",
    to: "/shelter-report-card",
  },
  {
    title: "Lost and found alerts",
    body: "Report a lost pet straight from its profile.",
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

export function ComingNext() {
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

/**
 * "Start with who you are": an accessible tab set (WAI-ARIA tabs pattern,
 * automatic activation). Each panel previews one audience's value and links
 * to its landing page; the account form is one step further on.
 */
export function AudienceSwitcher() {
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
            {landing.photo && (
              <img
                src={asset(landing.photo.src)}
                alt={landing.photo.alt}
                width={1600}
                height={1067}
                loading="lazy"
              />
            )}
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
