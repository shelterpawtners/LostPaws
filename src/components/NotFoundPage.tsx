import {
  ArrowRight,
  BookOpen,
  Compass,
  HelpCircle,
  LifeBuoy,
  PawPrint,
  ShoppingBag,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import "./NotFoundPage.css";

type Destination = {
  to: string;
  title: string;
  detail: string;
  Icon: LucideIcon;
};

const destinations: Destination[] = [
  {
    to: "/marketplace",
    title: "Marketplace",
    detail: "Browse offers for shelter pet Guardians.",
    Icon: ShoppingBag,
  },
  {
    to: "/passport",
    title: "Pet Passport",
    detail: "Keep your pet's record in one place.",
    Icon: PawPrint,
  },
  {
    to: "/learn",
    title: "Learn",
    detail: "Guides on adoption and lifelong care.",
    Icon: BookOpen,
  },
  {
    to: "/faq",
    title: "FAQ",
    detail: "Quick answers to common questions.",
    Icon: HelpCircle,
  },
  {
    to: "/support",
    title: "Support",
    detail: "Tell us about a broken link or problem.",
    Icon: LifeBuoy,
  },
];

export function NotFoundPage() {
  return (
    <section className="section shell notFoundPage">
      <span className="notFoundBadge" aria-hidden="true">
        <Compass />
      </span>
      <span className="eyebrow">Page not found</span>
      <h1>That trail does not lead anywhere yet.</h1>
      <p className="lead">
        The link may be old, or the page may have moved. Start from the home
        page or browse the resources that are available now.
      </p>
      <div className="actions">
        <Link className="btn" to="/">
          Go home
        </Link>
        <Link className="btn quiet" to="/learn">
          Explore resources
        </Link>
      </div>

      <nav className="notFoundLinks" aria-labelledby="notFoundLinksTitle">
        <h2 id="notFoundLinksTitle">Popular places to pick up the trail</h2>
        <ul>
          {destinations.map(({ to, title, detail, Icon }) => (
            <li key={to}>
              <Link className="notFoundCard" to={to}>
                <span className="notFoundCardIcon" aria-hidden="true">
                  <Icon />
                </span>
                <span className="notFoundCardText">
                  <strong>{title}</strong>
                  <span>{detail}</span>
                </span>
                <ArrowRight className="notFoundCardArrow" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
