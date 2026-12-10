import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Compass,
  Store,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, PageHeader, Section } from "../design/ui";
import "./NotFoundPage.css";

type Destination = {
  to: string;
  title: string;
  detail: string;
  Icon: LucideIcon;
};

// Copy mirrors each destination's own page lead, so nothing here claims more
// than the page it links to.
const destinations: Destination[] = [
  {
    to: "/directory",
    title: "Partner directory",
    detail: "Search public listings for local businesses and services.",
    Icon: Store,
  },
  {
    to: "/events",
    title: "Events",
    detail: "Adoption days, festivals and markets in one place.",
    Icon: CalendarDays,
  },
  {
    to: "/learn",
    title: "Learn",
    detail: "How ShelterPawtners works, step by step.",
    Icon: BookOpen,
  },
];

export function NotFoundPage() {
  return (
    <Section className="notFoundPage">
      <PageHeader
        className="notFoundHeader"
        before={
          <>
            <span className="notFoundBadge" aria-hidden="true">
              <Compass />
            </span>
            <p className="notFoundEyebrow">Page not found</p>
          </>
        }
        title="That trail does not lead anywhere yet."
        lead="The link may be old, or the page may have moved. Start from the home page or pick up the trail below."
        actions={
          <>
            <Button to="/">Go home</Button>
            <Button to="/support" variant="secondary">
              Report a broken link
            </Button>
          </>
        }
      />

      <section
        className="notFoundLinks"
        aria-labelledby="not-found-links-title"
      >
        <h2 id="not-found-links-title">Popular places to pick up the trail</h2>
        <ul>
          {destinations.map(({ to, title, detail, Icon }) => (
            <Card as="li" interactive flush key={to} className="notFoundCard">
              <Link to={to} className="notFoundCardLink">
                <span className="notFoundCardIcon" aria-hidden="true">
                  <Icon />
                </span>
                <span className="notFoundCardText">
                  <strong>{title}</strong>
                  <span>{detail}</span>
                </span>
                <ArrowRight className="notFoundCardArrow" aria-hidden="true" />
              </Link>
            </Card>
          ))}
        </ul>
      </section>
    </Section>
  );
}
