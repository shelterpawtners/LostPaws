import type { LucideIcon } from "lucide-react";
import { Badge, Button, Card, PageHeader, Section } from "../../design/ui";
import "./future-outline.css";

export type OutlineSection = {
  heading: string;
  summary?: string;
  items: string[];
  icon?: LucideIcon;
};

export type FutureOutlineProps = {
  /** Topic name, shown in the status line (never as an eyebrow above the h1). */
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
      <div className="sp-container">
        <PageHeader
          title={title}
          lead={lead}
          actions={
            primary || secondary ? (
              <>
                {primary && <Button to={primary.to}>{primary.label}</Button>}
                {secondary && (
                  <Button to={secondary.to} variant="secondary">
                    {secondary.label}
                  </Button>
                )}
              </>
            ) : undefined
          }
        />
        <p className="futureOutlineStatus">
          <Badge tone="info">{status}</Badge>
          <span>
            {eyebrow}: this page outlines what is planned. It is not live yet.
          </span>
        </p>
      </div>
      <Section tone="subtle" aria-label={`${eyebrow} outline`}>
        <div className="futureOutlineGrid">
          {sections.map(({ heading, summary, items, icon: Icon }) => (
            <Card as="section" key={heading}>
              <h2 className="futureOutlineHeading">
                {Icon && <Icon aria-hidden="true" />}
                {heading}
              </h2>
              {summary && <p>{summary}</p>}
              <ul className="futureOutlineList">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </Section>
      {related && related.length > 0 && (
        // A div with the navigation role, not <nav>: legacy global styles
        // target every <nav> as the site menu (hidden below 900px).
        <div
          className="sp-container futureOutlineRelated"
          role="navigation"
          aria-label="Related pages"
        >
          <h2>Related</h2>
          <ul>
            {related.map((link) => (
              <li key={link.to}>
                <Button to={link.to} variant="ghost">
                  {link.label}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
