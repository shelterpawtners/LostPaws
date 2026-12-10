import { Button, PageHeader } from "../design/ui";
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
        <PageHeader
          className="participationHero"
          title="Ways to participate"
          lead="Find where you can help support shelter adoption and lifelong pet care."
        />
        <ul className="participationDirectory">
          {participationPages.map(({ slug, audience }) => (
            <li key={slug}>
              <Button variant="secondary" block to={`/participate/${slug}`}>
                <span>{audience}</span>
                <ArrowRight aria-hidden="true" />
              </Button>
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
