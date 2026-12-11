import { useEffect, useState } from "react";
import {
  groupListingProfile,
  profileItemLabel,
  type ProfileSection,
} from "../lib/directory-listings";
import { supabase } from "../lib/supabase";

const checkedDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** How to adopt, ways to help and where to follow (LP-1, issue 543). Each section
 * shows where its details came from and when they were checked. Nothing
 * renders while loading, on error or when the listing has no profile, so the
 * rest of the page never waits on it. */
export function DirectoryListingProfile({ listingId }: { listingId: string }) {
  const [sections, setSections] = useState<ProfileSection[]>([]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let current = true;
    void (async () => {
      try {
        const { data, error } = await client.rpc(
          "public_directory_listing_profile",
          { p_listing_id: listingId },
        );
        if (error) throw error;
        if (current) setSections(groupListingProfile(data ?? []));
      } catch {
        if (current) setSections([]);
      }
    })();
    return () => {
      current = false;
    };
  }, [listingId]);

  if (sections.length === 0) return null;
  return (
    <div className="dirListingProfile">
      {sections.map((section) => (
        <section
          key={section.code}
          className="dirListingProfile__section"
          aria-labelledby={`listing-profile-${section.code}`}
        >
          <h2 id={`listing-profile-${section.code}`}>{section.heading}</h2>
          {section.code === "follow" ? (
            <ul className="dirListingProfile__links">
              {section.items.map((item) => (
                <li key={`${item.item_kind}-${item.sort_order}`}>
                  <a href={item.url ?? undefined} rel="noopener noreferrer">
                    {profileItemLabel[item.item_kind]}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <dl>
              {section.items.map((item) => (
                <div key={`${item.item_kind}-${item.sort_order}`}>
                  <dt>{profileItemLabel[item.item_kind]}</dt>
                  <dd>
                    {item.text_value}
                    {item.url && (
                      <>
                        {item.text_value && " "}
                        <a href={item.url} rel="noopener noreferrer">
                          {item.text_value
                            ? "Open link"
                            : profileItemLabel[item.item_kind]}
                        </a>
                      </>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p className="dirListingProfile__source">
            {section.sources.map((source, index) => (
              <span key={source.url}>
                {index > 0 && " · "}
                <a href={source.url} rel="noopener noreferrer">
                  {section.sources.length > 1
                    ? `Source ${index + 1}`
                    : "Source"}
                </a>
                {", checked "}
                <time dateTime={source.checkedAt}>
                  {checkedDate.format(new Date(source.checkedAt))}
                </time>
              </span>
            ))}
          </p>
        </section>
      ))}
    </div>
  );
}
