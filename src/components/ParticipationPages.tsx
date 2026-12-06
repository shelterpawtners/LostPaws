import { ArrowRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import {
  findParticipationPage,
  participationPages,
} from "../lib/participation-pages";
import { NotFoundPage } from "./NotFoundPage";
import "./participation-pages.css";

export function ParticipationPages() {
  const { persona } = useParams();
  if (!persona) {
    return (
      <div className="shell participationPage">
        <header className="participationHero">
          <h1>Ways to participate</h1>
          <p className="lead">
            Find where you can help support shelter adoption and lifelong pet
            care.
          </p>
        </header>
        <ul className="participationDirectory">
          {participationPages.map(({ slug, audience }) => (
            <li key={slug}>
              <Link to={`/participate/${slug}`}>
                <span>{audience}</span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const page = findParticipationPage(persona);
  if (!page) return <NotFoundPage />;

  return (
    <article className="shell participationPage">
      <Link className="participationBack" to="/participate">
        All ways to participate
      </Link>
      <header className="participationHero">
        <p className="eyebrow">{page.audience}</p>
        <h1>{page.heading}</h1>
        <p className="lead">{page.summary}</p>
      </header>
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
        <Link className="btn" to={page.action.to}>
          {page.action.label}
        </Link>
      </section>
    </article>
  );
}
