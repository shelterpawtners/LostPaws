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
import { PersonaLanding, plates } from "./PersonaLanding";
import "./participation-pages.css";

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
          <div className="spHome">
            <Principles />
          </div>
        }
      />
    ) : (
      <PersonaLanding landing={landing} />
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
              <Link
                to={`/participate/${landing.slug}`}
                aria-labelledby={`pf-${landing.slug}`}
                aria-describedby={`pf-${landing.slug}-teaser`}
              >
                <span className="participationFeaturedArt" aria-hidden="true">
                  <Plate />
                </span>
                <span className="participationFeaturedText">
                  <strong id={`pf-${landing.slug}`}>{landing.label}</strong>
                  <span id={`pf-${landing.slug}-teaser`}>
                    {landing.teaser.headline}
                  </span>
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
