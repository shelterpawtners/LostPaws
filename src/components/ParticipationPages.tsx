import { Button, PageHeader } from "../design/ui";
import { ArrowRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import {
  findParticipationPage,
  participationPages,
} from "../lib/participation-pages";
import { findPersonaLanding, personaLandings } from "../lib/persona-landings";
import { ComingNext, PawsPortPreview, Principles } from "./home/MovedSections";
import { NotFoundPage } from "./NotFoundPage";
import { MotionLoop, type LoopName } from "./sheltercard-motion";
import { PersonaLanding, plates } from "./PersonaLanding";
import "./participation-pages.css";

/** ShelterCARD loops on the landing pages (issue 610 motion set). */
const cardLoops: Record<
  string,
  { name: LoopName; title: string; body: string }
> = {
  guardians: {
    name: "booklet",
    title: "Your ShelterCARD opens to offers.",
    body: "The card is the cover. Lift it to see offers from participating businesses, and each one you redeem adds a punch, subject to each offer’s terms.",
  },
  "shelters-and-rescues": {
    name: "reveal",
    title: "Adopters you confirm get a ShelterCARD.",
    body: "Once you confirm an adoption, the adopter’s pet gets a ShelterCARD that unlocks offers from participating local businesses.",
  },
  "pet-businesses": {
    name: "punch",
    title: "Every redemption is a punch on the card.",
    body: "When you confirm an offer at the counter, the customer’s ShelterCARD gets a house-shaped punch, with a violet milestone at every fifth.",
  },
};

function CardLoop({ slug }: { slug: string }) {
  const loop = cardLoops[slug];
  if (!loop) return null;
  return (
    <section className="plSection ppCardLoop" aria-labelledby="pp-loop-title">
      <div className="sp-container ppCardLoopGrid">
        <div>
          <h2 id="pp-loop-title">{loop.title}</h2>
          <p>{loop.body}</p>
        </div>
        <MotionLoop name={loop.name} className="ppCardLoopMedia" />
      </div>
    </section>
  );
}

export function ParticipationPages() {
  const { persona } = useParams();
  if (!persona) return <ParticipationDirectory />;

  const landing = findPersonaLanding(persona);
  if (landing)
    return landing.slug === "guardians" ? (
      // Moved from the home page in R5.6 (issue 558).
      <PersonaLanding
        landing={landing}
        afterExample={
          <div className="spHome">
            <PawsPortPreview />
          </div>
        }
        afterSteps={
          <>
            <CardLoop slug={landing.slug} />
            <div className="spHome">
              <Principles />
            </div>
          </>
        }
      />
    ) : (
      <PersonaLanding
        landing={landing}
        afterSteps={<CardLoop slug={landing.slug} />}
      />
    );

  const page = findParticipationPage(persona);
  if (!page) return <NotFoundPage />;

  return (
    <article className="shell participationPage">
      <Link className="participationBack" to="/participate">
        All ways to participate
      </Link>
      <PageHeader
        className="participationHero"
        title={page.heading}
        lead={page.summary}
      />
      <p className="participationAudience">{page.audience}</p>
      <section
        className="participationSteps"
        aria-labelledby="participation-steps"
      >
        <h2 id="participation-steps">How to take part</h2>
        <ul>
          {page.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
        <Button to={page.action.to}>{page.action.label}</Button>
      </section>
    </article>
  );
}

function ParticipationDirectory() {
  const featured = new Set(personaLandings.map((landing) => landing.slug));
  const more = participationPages.filter((page) => !featured.has(page.slug));
  return (
    <div className="participationIndex">
      <div className="sp-container participationIndexHead">
        <h1>Ways to participate</h1>
        <p>
          Pick who you are to see what you get. Every role is free to join, and
          one login can hold more than one role.
        </p>
      </div>
      <ul className="sp-container participationFeatured">
        {personaLandings.map((landing) => {
          const Plate = plates[landing.plate];
          return (
            <li key={landing.slug} data-tone={landing.tone}>
              <Link to={`/participate/${landing.slug}`}>
                <span className="participationFeaturedArt" aria-hidden="true">
                  <Plate />
                </span>
                <span className="participationFeaturedText">
                  <strong>{landing.label}</strong>
                  <span>{landing.teaser.headline}</span>
                  <span className="participationFeaturedCta">
                    See what you get <ArrowRight aria-hidden="true" />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <section
        className="sp-container participationMore"
        aria-labelledby="participation-more"
      >
        <h2 id="participation-more">More ways to help</h2>
        <ul>
          {more.map(({ slug, audience, summary }) => (
            <li key={slug}>
              <Link to={`/participate/${slug}`}>
                <strong>{audience}</strong>
                <span>{summary}</span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {/* Moved from the home page in R5.6 (issue 558). */}
      <div className="spHome">
        <ComingNext />
      </div>
    </div>
  );
}
