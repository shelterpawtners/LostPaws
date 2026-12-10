import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import "./future-outline.css";

export type OutlineSection = {
  heading: string;
  summary?: string;
  items: string[];
  icon?: LucideIcon;
};

export type FutureOutlineProps = {
  eyebrow: string;
  title: string;
  lead: string;
  /** Plain-language status, e.g. "Planned" or "In design". Never "Live". */
  status?: string;
  sections: OutlineSection[];
  primary?: { label: string; to: string };
  secondary?: { label: string; to: string };
  related?: { label: string; to: string }[];
};

/**
 * Shared layout for pages that are outlined but not yet built. It says
 * plainly that the page is planned, so nothing here reads as a live
 * feature, partnership, discount or outcome claim.
 */
export function FutureOutline({
  eyebrow,
  title,
  lead,
  status = "Planned",
  sections,
  primary,
  secondary,
  related,
}: FutureOutlineProps) {
  return (
    <article className="futureOutline">
      <section className="futureOutlineHero">
        <div className="shell">
          <span className="futureOutlineEyebrow">{eyebrow}</span>
          <h1>{title}</h1>
          <p className="futureOutlineLead">{lead}</p>
          <p className="futureOutlineStatus">
            <span className="futureOutlineBadge">{status}</span>
            This page outlines what is planned. It is not live yet.
          </p>
          {(primary || secondary) && (
            <div className="actions">
              {primary && (
                <Link className="btn" to={primary.to}>
                  {primary.label}
                </Link>
              )}
              {secondary && (
                <Link className="btn quiet" to={secondary.to}>
                  {secondary.label}
                </Link>
              )}
            </div>
          )}
        </div>
      </section>
      <div className="shell futureOutlineGrid">
        {sections.map(({ heading, summary, items, icon: Icon }) => (
          <section className="futureOutlineCard" key={heading}>
            <h2>
              {Icon && <Icon aria-hidden="true" />}
              {heading}
            </h2>
            {summary && <p>{summary}</p>}
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {related && related.length > 0 && (
        <nav className="shell futureOutlineRelated" aria-label="Related pages">
          <h2>Related</h2>
          <ul>
            {related.map((link) => (
              <li key={link.to}>
                <Link to={link.to}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </article>
  );
}
