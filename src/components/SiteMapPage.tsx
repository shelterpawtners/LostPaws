import { Link } from "react-router-dom";
import { Badge, PageHeader } from "../design/ui";
import type { NavLinkItem, SiteMapGroup } from "../lib/site-navigation";
import "./site-map.css";

function SiteMapLink({ link }: { link: NavLinkItem }) {
  if (!link.external) return <Link to={link.to}>{link.label}</Link>;
  const href = link.to.startsWith("/")
    ? `${import.meta.env.BASE_URL}${link.to.slice(1)}`
    : link.to;
  return <a href={href}>{link.label}</a>;
}

/** `/sitemap`: every public page grouped by who it serves (issue 551). The
 * caller passes only the groups this visitor may see. */
export function SiteMapPage({ groups }: { groups: SiteMapGroup[] }) {
  return (
    <section className="section shell siteMap">
      <PageHeader
        title="Site map"
        lead="Every ShelterPawtners page in one place, grouped by who it helps."
      />
      {/* Not <nav>: the global nav rule in styles.css hides and positions
          every nav as the header menu below 900px. */}
      <div className="siteMapGroups" role="navigation" aria-label="Site map">
        {groups.map((group) => {
          const headingId = `site-map-${group.id}`;
          return (
            <section
              key={group.id}
              className="siteMapGroup"
              aria-labelledby={headingId}
              data-planned={group.planned || undefined}
            >
              <h2 id={headingId}>
                {group.heading}
                {group.planned && <Badge tone="warning">Not live yet</Badge>}
              </h2>
              <p>{group.intro}</p>
              <ul>
                {group.links.map((link) => (
                  <li key={link.to}>
                    <SiteMapLink link={link} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
