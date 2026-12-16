import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Database } from "../../supabase/types/database";
import { Badge, Button, Card, Field, PageHeader } from "../design/ui";
import { supabase } from "../lib/supabase";
import { DirectoryListingClaim } from "./DirectoryListingClaim";
import { directoryListingPath } from "./DirectoryListingDetail";
import "./directory-listings.css";

/** One listing. The paged read's match totals describe the page, not the
 * listing, so they are left out. */
export type DirectoryListing = Omit<
  Database["public"]["Functions"]["public_directory_listings"]["Returns"][number],
  "total_count" | "shelter_count" | "rescue_count"
>;

export const directoryListingsPath = "/directory?browse=listings";
const limit = 50;

export function DirectoryListings() {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState({
    q: params.get("name") ?? "",
    city: "",
    postal: "",
    category: "",
  });
  const [result, setResult] = useState<DirectoryListing[] | "error">();
  const [attempt, setAttempt] = useState(0);
  const [userId, setUserId] = useState<string | null>();

  useEffect(() => {
    const auth = supabase?.auth;
    if (!auth) return;
    const {
      data: { subscription },
    } = auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let current = true;
    void (async () => {
      try {
        const { data, error } = await client.rpc("public_directory_listings", {
          p_query: filters.q || undefined,
          p_city: filters.city || undefined,
          p_postal_code: filters.postal || undefined,
          p_category: filters.category || undefined,
          p_limit: limit,
        });
        if (error) throw error;
        if (current) setResult(data ?? []);
      } catch {
        if (current) setResult("error");
      }
    })();
    return () => {
      current = false;
    };
  }, [filters, attempt]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setResult(undefined);
    setFilters({
      q: String(data.get("q")).trim(),
      city: String(data.get("city")).trim(),
      postal: String(data.get("postal")).trim(),
      category: String(data.get("category")).trim(),
    });
    setParams({ browse: "listings" }, { replace: true });
  }

  const requested = params.get("claim");
  const chosen = Array.isArray(result)
    ? result.find((listing) => listing.listing_id === requested)
    : undefined;

  return (
    <section className="section shell dirPage">
      <PageHeader
        title="Directory listings"
        lead="Search public listings for businesses and services. A listing does not imply a partnership or endorsement."
      />
      <p>
        <Link className="dirListingNavigation" to="/directory">
          Browse published partner profiles
        </Link>
      </p>
      <form className="dirListingFilters" onSubmit={search}>
        <Field label="Name">
          <input name="q" type="search" defaultValue={filters.q} />
        </Field>
        <Field label="City">
          <input name="city" autoComplete="address-level2" />
        </Field>
        <Field label="Postal code">
          <input name="postal" autoComplete="postal-code" />
        </Field>
        <Field label="Category">
          <input name="category" />
        </Field>
        <Button type="submit">Search listings</Button>
      </form>
      {!supabase ? (
        <p>Directory listings are currently unavailable.</p>
      ) : result === "error" ? (
        <div>
          <p role="status">Directory listings could not load.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setResult(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </Button>
        </div>
      ) : !result ? (
        <p role="status">Loading directory listings…</p>
      ) : (
        <>
          {requested && !chosen && (
            <p role="status">
              That listing is unavailable in these results. Search by name to
              try again.
            </p>
          )}
          {chosen && (
            <DirectoryListingClaim
              key={`${chosen.listing_id}:${userId}`}
              listing={chosen}
              userId={userId}
            />
          )}
          {result.length === 0 ? (
            <p role="status">No directory listings match your search.</p>
          ) : (
            <>
              <p role="status">
                {result.length} {result.length === 1 ? "listing" : "listings"}
                {result.length === limit
                  ? " shown. Narrow your search for more specific results."
                  : ""}
              </p>
              <ul className="dirListingResults">
                {result.map((listing) => {
                  const place = [
                    listing.city,
                    listing.state_province,
                    listing.postal_code,
                  ]
                    .filter(Boolean)
                    .join(", ");
                  return (
                    <Card as="li" key={listing.listing_id}>
                      <h2>
                        <Link to={directoryListingPath(listing.listing_id)}>
                          {listing.display_name}
                        </Link>
                      </h2>
                      <p>
                        {[listing.category, place].filter(Boolean).join(" · ")}
                      </p>
                      {/^https?:\/\//i.test(listing.website_url ?? "") && (
                        <p>
                          <a href={listing.website_url}>
                            Visit {listing.display_name} website
                          </a>
                        </p>
                      )}
                      {listing.public_phone && <p>{listing.public_phone}</p>}
                      <div className="dirListingActions">
                        {listing.listing_status === "claimed" && (
                          <Badge>Managed listing</Badge>
                        )}
                        {listing.is_participating && (
                          <Badge>Participating business</Badge>
                        )}
                        {listing.listing_status !== "claimed" && (
                          <Button
                            variant="secondary"
                            aria-label={`Claim this listing: ${listing.display_name}`}
                            onClick={() =>
                              setParams({
                                browse: "listings",
                                claim: listing.listing_id,
                                name: listing.display_name,
                              })
                            }
                          >
                            Claim this listing
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
